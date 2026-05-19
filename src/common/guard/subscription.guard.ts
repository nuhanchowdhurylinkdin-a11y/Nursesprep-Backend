import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { SubscriptionType } from "../enums/subscription-type.enum";
import { PlanInterval } from "../enums/plan-interval.enum";

@Injectable()
export class SubscriptionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user; 

    if (user.status === SubscriptionType.ACTIVE && user.plan !== PlanInterval.FREE) {
      return true;
    }

    throw new ForbiddenException('Premium subscription required!');
  }
}