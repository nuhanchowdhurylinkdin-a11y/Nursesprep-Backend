import { Inject, Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { ConfigType } from "@nestjs/config";
import jwtRefreshTokenConfig from "src/config/jwt-refresh-token.config";


@Injectable()
export class JwtRefreshTokenStrategy extends PassportStrategy(Strategy, 'jwt-refresh') {
    constructor(
        @Inject(jwtRefreshTokenConfig.KEY) private refreshTokenConfig: ConfigType<typeof jwtRefreshTokenConfig>
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: refreshTokenConfig.secret as string,
        })
    }

    async validate(payload: any) {
        return { sub: payload.sub, email: payload.email, role: payload.role };
    }
}