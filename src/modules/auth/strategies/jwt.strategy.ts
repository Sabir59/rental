import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';

type JwtPayload = {
  sub: string;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
  aud?: string | string[];
  iss?: string;
  jti?: string;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    const getKidFromJwt = (token: string) => {
      try {
        const [headerB64] = token.split('.');
        if (!headerB64) return null;

        const b64 = headerB64.replace(/-/g, '+').replace(/_/g, '/');
        const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
        const header = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));

        return typeof header?.kid === 'string' ? header.kid : null;
      } catch (e) {
        return null;
      }
    };

    const secretOrKeyProvider = (
      req: any,
      rawJwtToken: string,
      done: (err: any, secret?: string) => void,
    ) => {
      const kid = getKidFromJwt(rawJwtToken);

      // Optional: support KID-based key rotation without changing current behavior
      const rotatedSecret =
        kid ? this.configService.get<string>(`jwt.secretsByKid.${kid}`) : null;

      const secret =
        rotatedSecret ||
        this.configService.get<string>('jwt.secret');

      if (!secret) {
        return done(new UnauthorizedException());
      }

      return done(null, secret);
    };

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKeyProvider,
      issuer: configService.get<string>('jwt.issuer') || undefined,
      audience: configService.get<string>('jwt.audience') || undefined,
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload?.sub) {
      throw new UnauthorizedException();
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException();
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
    };
  }
}
