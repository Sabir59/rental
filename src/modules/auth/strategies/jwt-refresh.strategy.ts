import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';

type JwtRefreshPayload = {
  sub: string;
  email: string;
  role: string;
  iat?: number;
  exp?: number;
  jti?: string;
};

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(private configService: ConfigService) {
    const fromCookies = (req: any) => {
      // Optional cookie support (won't affect current flow)
      // Works if cookie-parser is enabled; otherwise safely returns null.
      const c = req?.cookies;
      if (!c) return null;

      return (
        c.refreshToken ||
        c.refresh_token ||
        c['refresh-token'] ||
        null
      );
    };

    const fromHeader = (req: any) => {
      const v = req?.headers?.['x-refresh-token'];
      return typeof v === 'string' && v.trim() ? v.trim() : null;
    };

    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromBodyField('refreshToken'),
        fromHeader,
        fromCookies,
      ]),
      secretOrKey: configService.get('jwt.refreshSecret'),
      ignoreExpiration: false,
      issuer: configService.get<string>('jwt.issuer') || undefined,
      audience: configService.get<string>('jwt.audience') || undefined,
    });
  }

  async validate(payload: JwtRefreshPayload) {
    return {
      userId: payload.sub,
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };
  }
}
