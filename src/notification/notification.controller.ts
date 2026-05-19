import {
    Body, Controller, Delete, Get,
    Param, Patch, Post, UseGuards
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from 'src/common/guard/role.guard';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';
import { NotificationService } from './notification.service';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Users } from 'src/users/entities/users.entity';
import { User } from 'src/common/decorator/user.decorator';

@Controller('notifications')
@UseGuards(AuthGuard('jwt-access'), RolesGuard)
export class NotificationController {

    constructor(
        private readonly notificationService: NotificationService,
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>,
    ) { }

    // ── User endpoints ────────────────────────────────────────────────────────

    /** GET /notifications/my — Get all notifications for the user */
    @Roles(Role.Admin, Role.Student)
    @Get('my')
    async getMyNotifications(@User('sub') userId: string) {
        const data = await this.notificationService.getUserNotifications(userId);
        return { message: 'Notifications fetched', data };
    }

    /** GET /notifications/my/unread-count */
    @Roles(Role.Admin, Role.Student)
    @Get('my/unread-count')
    async getUnreadCount(@User('sub') userId: string) {
        const data = await this.notificationService.getUnreadCount(userId);
        return { message: 'Unread count fetched', data };
    }

    /** PATCH /notifications/:id/read — Mark a single notification as read */
    @Roles(Role.Admin, Role.Student)
    @Patch(':id/read')
    async markAsRead(@Param('id') id: string, @User('sub') userId: string) {
        const data = await this.notificationService.markAsRead(id, userId);
        return { message: 'Notification marked as read', data };
    }

    /** PATCH /notifications/my/read-all — Mark all notifications as read */
    @Roles(Role.Admin, Role.Student)
    @Patch('my/read-all')
    async markAllAsRead(@User('sub') userId: string) {
        return this.notificationService.markAllAsRead(userId);
    }

    /** DELETE /notifications/:id — Delete a single notification */
    @Roles(Role.Admin, Role.Student)
    @Delete(':id')
    async deleteOne(@Param('id') id: string, @User('sub') userId: string) {
        return this.notificationService.deleteNotification(id, userId);
    }

    /** DELETE /notifications/my/all — Delete all notifications */
    @Roles(Role.Admin, Role.Student)
    @Delete('my/all')
    async deleteAll(@User('sub') userId: string) {
        return this.notificationService.deleteAllNotifications(userId);
    }

    // ── Admin endpoints ───────────────────────────────────────────────────────

    /** GET /notifications/admin/all — Get all notifications for all users */
    @Roles(Role.Admin)
    @Get('admin/all')
    async getAllNotifications() {
        const data = await this.notificationService.getAllNotifications();
        return { message: 'All notifications fetched', data };
    }

    /** POST /notifications/send-to-user */
    @Roles(Role.Admin)
    @Post('send-to-user')
    async sendToUser(
        @User('sub') adminId: string,
        @Body('userId') userId: string,
        @Body('title') title: string,
        @Body('body') body: string,
        @Body('type') type?: string,
        @Body('data') data?: Record<string, string>,
    ) {
        if (!userId || !title || !body)
            return { message: 'userId, title and body are required' };

        const user = await this.usersRepository.findOneBy({ id: userId });
        if (!user) return { message: 'User not found' };

        await this.notificationService.sendToUser({
            userId,
            fcmToken: user.fcm_token,
            title,
            body,
            type,
            data,
            sentBy: adminId,
        });

        return { message: `Notification sent to ${user.fullName || user.email}` };
    }

    /** POST /notifications/send-bulk */
    @Roles(Role.Admin)
    @Post('send-bulk')
    async sendBulk(
        @User('sub') adminId: string,
        @Body('userIds') userIds: string[] | undefined,
        @Body('title') title: string,
        @Body('body') body: string,
        @Body('type') type?: string,
        @Body('data') data?: Record<string, string>,
    ) {
        if (!title || !body)
            return { message: 'title and body are required' };

        const users = await this.usersRepository.find({
            where: userIds?.length ? { id: In(userIds) } : {},
            select: ['id', 'fullName', 'email', 'fcm_token'],
        });

        const withTokens = users.filter(u => u.fcm_token);

        await this.notificationService.sendToMultiple({
            userIds: users.map(u => u.id),
            fcmTokens: withTokens.map(u => u.fcm_token),
            title, body, type, data,
            sentBy: adminId,
        });

        return {
            message: `Notification sent to ${users.length} user(s)`,
            totalUsers: users.length,
            notified: withTokens.length,
            skipped: users.length - withTokens.length,
        };
    }
}