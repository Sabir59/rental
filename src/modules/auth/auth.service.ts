import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHmac, randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { UserEntity } from './entities/user.entity';

type AuthRequestContext = {
  ip?: string;
  userAgent?: string;
};

@Injectable()
export class AuthService {
  private readonly userSelect = {
    id: true,
    email: true,
    emailLower: true,
    name: true,
    phone: true,
    avatar: true,
    role: true,
    status: true,
    isEmailVerified: true,
    lastLoginAt: true,
    lastLoginIp: true,
    passwordUpdatedAt: true,
    createdAt: true,
    updatedAt: true,
  } as const;

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async register(registerDto: RegisterDto, context?: AuthRequestContext) {
    const { email, password, name, phone } = registerDto;

    const normalizedEmail = this.normalizeEmail(email);
    const emailLower = normalizedEmail.toLowerCase();

    // Check if user exists (case-insensitive safe path via emailLower when available)
    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [{ emailLower }, { email: normalizedEmail }],
      },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const hashedPassword = await this.hashPassword(password);

    // Create user
    const user = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        emailLower,
        password: hashedPassword,
        name,
        phone,
      },
      select: this.userSelect,
    });

    // Generate tokens
    const tokens = await this.getTokens(user.id, user.email, user.role);

    await this.updateRefreshToken(user.id, tokens.refreshToken, context);

    return {
      user: new UserEntity(user),
      ...tokens,
    };
  }

  async login(loginDto: LoginDto, context?: AuthRequestContext) {
    const { email, password } = loginDto;

    const normalizedEmail = this.normalizeEmail(email);
    const emailLower = normalizedEmail.toLowerCase();

    // Prefer emailLower when present; fallback paths keep legacy users working.
    let user = await this.prisma.user.findUnique({
      where: { emailLower },
      select: { ...this.userSelect, password: true },
    });

    if (!user) {
      // Legacy fallback: some existing records might not have emailLower yet
      user = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { ...this.userSelect, password: true },
      });
    }

    if (!user) {
      // Final fallback: case-insensitive scan (legacy support)
      user = await this.prisma.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
        select: { ...this.userSelect, password: true },
      });
    }

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Enforce user status without breaking existing DB (default is ACTIVE)
    if (user.status && user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await this.verifyPassword(password, user.password);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Backfill emailLower for legacy users (safe, future-flexible)
    if (!user.emailLower) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailLower: user.email.toLowerCase() },
      });
    }

    // Update last login metadata (non-breaking, helps security analytics)
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: context?.ip,
      },
    });

    const tokens = await this.getTokens(user.id, user.email, user.role);
    await this.updateRefreshToken(user.id, tokens.refreshToken, context);

    const { password: _, ...safeUser } = user;

    return {
      user: new UserEntity(safeUser),
      ...tokens,
    };
  }

  async logout(userId: string) {
    await this.prisma.refreshToken.deleteMany({
      where: { userId },
    });
    return { message: 'Logged out successfully' };
  }

  async refreshTokens(refreshToken: string, context?: AuthRequestContext) {
    // Verify the token first (signature + exp)
    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get('jwt.refreshSecret'),
      });
    } catch (error) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = this.hashRefreshToken(refreshToken);

    // Find the refresh token in database
    // Supports BOTH:
    // 1) New mode: DB stores hashed token (token = hash)
    // 2) Legacy mode: DB stores plaintext JWT (token = jwt)
    const tokenData = await this.prisma.refreshToken.findFirst({
      where: {
        OR: [{ token: tokenHash }, { token: refreshToken }],
      },
      select: { id: true, token: true, previousTokenHash: true, userId: true },
    });

    if (!tokenData) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Refresh token reuse detection:
    // If a previously rotated token is used again, treat it as compromised.
    if (tokenData.previousTokenHash && tokenData.previousTokenHash === tokenHash) {
      await this.prisma.refreshToken.deleteMany({
        where: { userId: tokenData.userId },
      });
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Extra defense: ensure the token belongs to the same subject
    if (payload?.sub && payload.sub !== tokenData.userId) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Generate new tokens
    const tokens = await this.getTokens(
      payload.sub,
      payload.email,
      payload.role,
    );

    const newTokenHash = this.hashRefreshToken(tokens.refreshToken);
    const newRefreshExpiresAt = this.getJwtExpiresAt(tokens.refreshToken);

    // Rotate refresh token in database (single-session behavior preserved)
    await this.prisma.refreshToken.update({
      where: { id: tokenData.id },
      data: {
        previousTokenHash: tokenHash,
        token: newTokenHash,
        rotatedAt: new Date(),
        expiresAt: newRefreshExpiresAt ?? undefined,
        updatedByIp: context?.ip,
        updatedByUserAgent: context?.userAgent,
      },
    });

    return tokens;
  }

  async validateUser(email: string, password: string) {
    const normalizedEmail = this.normalizeEmail(email);
    const emailLower = normalizedEmail.toLowerCase();

    let user = await this.prisma.user.findUnique({
      where: { emailLower },
      select: { ...this.userSelect, password: true },
    });

    if (!user) {
      user = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { ...this.userSelect, password: true },
      });
    }

    if (user && (await this.verifyPassword(password, user.password))) {
      const { password, ...result } = user;
      return result;
    }
    return null;
  }

  async getUserById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: this.userSelect,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return new UserEntity(user);
  }

  private async getTokens(userId: string, email: string, role: string) {
    const jti = randomUUID();

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: userId,
          email,
          role,
          jti,
        },
        {
          secret: this.configService.get('jwt.secret'),
          expiresIn: this.configService.get('jwt.expiration'),
        },
      ),
      this.jwtService.signAsync(
        {
          sub: userId,
          email,
          role,
          jti,
        },
        {
          secret: this.configService.get('jwt.refreshSecret'),
          expiresIn: this.configService.get('jwt.refreshExpiration'),
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  private async updateRefreshToken(
    userId: string,
    refreshToken: string,
    context?: AuthRequestContext,
  ) {
    const refreshTokenHash = this.hashRefreshToken(refreshToken);
    const refreshExpiresAt = this.getJwtExpiresAt(refreshToken);

    // Delete old refresh tokens for this user (preserves current single-session behavior)
    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({
        where: { userId },
      }),
      this.prisma.refreshToken.create({
        data: {
          token: refreshTokenHash,
          userId,
          expiresAt: refreshExpiresAt ?? undefined,
          createdByIp: context?.ip,
          createdByUserAgent: context?.userAgent,
        },
      }),
    ]);
  }

  private normalizeEmail(email: string) {
    return (email ?? '').trim();
  }

  private getJwtExpiresAt(token: string) {
    const decoded = this.jwtService.decode(token) as { exp?: number } | null;
    if (!decoded?.exp) return null;
    return new Date(decoded.exp * 1000);
  }

  private hashRefreshToken(refreshToken: string) {
    const secret =
      this.configService.get('jwt.refreshSecret') ??
      this.configService.get('jwt.secret') ??
      'change-me';

    // HMAC prevents rainbow-table attacks if DB leaks
    return createHmac('sha256', secret).update(refreshToken).digest('hex');
  }

  private async hashPassword(password: string) {
    const rounds = Number(this.configService.get('auth.bcryptRounds') ?? 10);
    const pepper = this.configService.get('auth.passwordPepper');

    if (pepper) {
      return bcrypt.hash(`${password}${pepper}`, rounds);
    }

    return bcrypt.hash(password, rounds);
  }

  private async verifyPassword(password: string, hashedPassword: string) {
    const pepper = this.configService.get('auth.passwordPepper');

    if (pepper) {
      // Try peppered first
      const peppered = await bcrypt.compare(`${password}${pepper}`, hashedPassword);
      if (peppered) return true;

      // Backward compatibility: allow legacy non-peppered hashes
      const legacy = await bcrypt.compare(password, hashedPassword);
      return legacy;
    }

    return bcrypt.compare(password, hashedPassword);
  }
}
