import { Inject, Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { ConfigType } from "@nestjs/config";
import jwtAccessTokenConfig from "src/config/jwt-access-token.config";



@Injectable()
export class JwtAccessTokenStrategy extends PassportStrategy(Strategy, 'jwt-access') {
    constructor(
        @Inject(jwtAccessTokenConfig.KEY) private accessTokenConfig: ConfigType<typeof jwtAccessTokenConfig>
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: accessTokenConfig.secret as string,
        })
    }

    async validate(payload: any) {
        return { sub: payload.sub, email: payload.email, role: payload.role };
    }
}