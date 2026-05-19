import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export const Token = createParamDecorator(
    (data: unknown, context: ExecutionContext) => {
        const request = context.switchToHttp().getRequest();
        const token = request.headers['authorization'];

        if (token && typeof token === 'string' && token.startsWith('Bearer ')) {
            return token.split(' ')[1];
        }

        return token || '';
    }
)