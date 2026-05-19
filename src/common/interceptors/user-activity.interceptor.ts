import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Users } from 'src/users/entities/users.entity';

@Injectable()
export class UserActivityInterceptor implements NestInterceptor {
  constructor(
    @InjectRepository(Users)
    private readonly usersRepository: Repository<Users>,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const user = request.user; 

    return next.handle().pipe(
      tap(async () => {
        if (user && user.sub) {
          try {
            await this.usersRepository.update(user.sub, {
              lastActive: new Date(),
            });
          } catch (error) {
            console.error('Failed to update lastActive:', error);
          }
        }
      }),
    );
  }
}