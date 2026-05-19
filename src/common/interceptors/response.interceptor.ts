import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, any> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<any> {
    return next.handle().pipe(
      map((data: any) => {
        // Handle success response
        return {
          success: true,
          message: data?.message || 'Request successful',
          data: data?.data ?? data,
          meta: data.meta || undefined,
        };
      }),
    );
  }
}