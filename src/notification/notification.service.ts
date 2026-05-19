import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as admin from 'firebase-admin';
import { Notification } from './entity/notification.entity';
import { Users } from 'src/users/entities/users.entity';

@Injectable()
export class NotificationService implements OnModuleInit {

    constructor(
        private readonly configService: ConfigService,
        @InjectRepository(Notification)
        private readonly notificationRepository: Repository<Notification>,
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>,
    ) { }

    onModuleInit() {
        const projectId = this.configService.get('firebase.projectId');
        const clientEmail = this.configService.get('firebase.clientEmail');
        const privateKey = this.configService.get('firebase.privateKey');

        if (projectId && clientEmail && privateKey && !admin.apps.length) {
            try {
                admin.initializeApp({
                    credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
                });
                console.log('✅ Firebase initialized');
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                console.warn('⚠️ Firebase init failed:', message);
            }
        } else {
            console.warn('⚠️ Firebase credentials missing — notifications disabled');
        }
    }

    // ── Save to DB ──────────────────────────────────────────────────────────
    private async saveNotification(params: {
        userId: string;
        title: string;
        body: string;
        type?: string;
        data?: Record<string, string>;
        sentBy?: string;
    }) {
        try {
            const user = await this.usersRepository.findOneBy({ id: params.userId });
            if (!user) return;

            const notification = this.notificationRepository.create({
                user,
                title: params.title,
                body: params.body,
                type: params.type,
                data: params.data,
                sent_by: params.sentBy,
                is_read: false,
            });
            await this.notificationRepository.save(notification);
        } catch (err) {
            console.error('Save notification error:', err);
        }
    }

    // ── Send to single user ──────────────────────────────────────────────────
    async sendToUser(params: {
        userId: string;
        fcmToken: string;
        title: string;
        body: string;
        type?: string;
        data?: Record<string, string>;
        sentBy?: string;
    }) {
        // Save to DB always
        await this.saveNotification({
            userId: params.userId,
            title: params.title,
            body: params.body,
            type: params.type,
            data: params.data,
            sentBy: params.sentBy,
        });

        // Send FCM only if token exists and Firebase initialized
        if (!params.fcmToken || !admin.apps.length) {
            console.log(`[NOTIFICATION MOCK] ${params.title}: ${params.body}`);
            return;
        }

        try {
            await admin.messaging().send({
                token: params.fcmToken,
                notification: { title: params.title, body: params.body },
                data: params.data || {},
                android: {
                    priority: 'high',
                    notification: { sound: 'default', clickAction: 'FLUTTER_NOTIFICATION_CLICK' },
                },
                apns: { payload: { aps: { sound: 'default', badge: 1 } } },
            });
        } catch (error) {
            console.error('FCM send error:', error);
        }
    }

    // ── Send to multiple users ───────────────────────────────────────────────
    async sendToMultiple(params: {
        userIds: string[];
        fcmTokens: string[];
        title: string;
        body: string;
        type?: string;
        data?: Record<string, string>;
        sentBy?: string;
    }) {
        // Save to DB for each user
        await Promise.all(
            params.userIds.map(userId =>
                this.saveNotification({
                    userId,
                    title: params.title,
                    body: params.body,
                    type: params.type,
                    data: params.data,
                    sentBy: params.sentBy,
                })
            )
        );

        const validTokens = params.fcmTokens.filter(Boolean);
        if (!validTokens.length || !admin.apps.length) {
            console.log(`[NOTIFICATION MOCK] Bulk: ${params.title} to ${params.userIds.length} users`);
            return;
        }

        try {
            await admin.messaging().sendEachForMulticast({
                tokens: validTokens,
                notification: { title: params.title, body: params.body },
                data: params.data || {},
                android: {
                    priority: 'high',
                    notification: { sound: 'default', clickAction: 'FLUTTER_NOTIFICATION_CLICK' },
                },
                apns: { payload: { aps: { sound: 'default', badge: 1 } } },
            });
        } catch (error) {
            console.error('FCM multicast error:', error);
        }
    }

    // ── Send to all admins ─────────────────────────────────────────────────
    async sendToAdmins(params: {
        title: string;
        body: string;
        type?: string;
        data?: Record<string, string>;
    }) {
        try {
            const admins = await this.usersRepository.find({
                where: { role: 'super_admin' },
                select: ['id', 'fullName', 'email', 'fcm_token'],
            });

            if (!admins.length) return;

            await this.sendToMultiple({
                userIds: admins.map(a => a.id),
                fcmTokens: admins.filter(a => a.fcm_token).map(a => a.fcm_token),
                title: params.title,
                body: params.body,
                type: params.type,
                data: params.data,
            });
        } catch (err) {
            console.error('Admin notification error:', err);
        }
    }

    // ── Get user notifications ───────────────────────────────────────────────
    async getUserNotifications(userId: string) {
        return this.notificationRepository.find({
            where: { user: { id: userId } },
            order: { created_at: 'DESC' },
        });
    }

    async getUnreadCount(userId: string): Promise<{ count: number }> {
        const count = await this.notificationRepository.count({
            where: { user: { id: userId }, is_read: false },
        });
        return { count };
    }

    async markAsRead(notificationId: string, userId: string) {
        const notification = await this.notificationRepository.findOne({
            where: { id: notificationId, user: { id: userId } },
        });
        if (!notification) throw new NotFoundException('Notification not found');
        notification.is_read = true;
        return this.notificationRepository.save(notification);
    }

    async markAllAsRead(userId: string) {
        await this.notificationRepository.update(
            { user: { id: userId }, is_read: false },
            { is_read: true }
        );
        return { message: 'All notifications marked as read' };
    }

    async deleteNotification(notificationId: string, userId: string) {
        const notification = await this.notificationRepository.findOne({
            where: { id: notificationId, user: { id: userId } },
        });
        if (!notification) throw new NotFoundException('Notification not found');
        await this.notificationRepository.remove(notification);
        return { message: 'Notification deleted' };
    }

    async deleteAllNotifications(userId: string) {
        await this.notificationRepository.delete({ user: { id: userId } });
        return { message: 'All notifications deleted' };
    }

    // ── Admin — get all notifications ────────────────────────────────────────
    async getAllNotifications() {
        return this.notificationRepository.find({
            relations: ['user'],
            order: { created_at: 'DESC' },
        });
    }
}
// Example usage:
// if (user.fcm_token) {
//     await this.notificationService.sendToUser({
//         fcmToken: user.fcm_token,
//         title: '🎉 Payment Successful!',
//         body: `Your ${newPlan.name} subscription is now active.`,
//         data: {
//             type: 'payment_success',
//             subscriptionId: savedSub.id,
//             planName: newPlan.name,
//         }
//     });
// }

// if (user?.fcm_token) {
//     await this.notificationService.sendToUser({
//         fcmToken: user.fcm_token,
//         title: '❌ Payment Failed',
//         body: `Your payment of $${charge.amount / 100} failed. Please update your payment method.`,
//         data: { type: 'payment_failed' }
//     });
// }


// if (refund.user.fcm_token) {
//     await this.notificationService.sendToUser({
//         fcmToken: refund.user.fcm_token,
//         title: '💰 Refund Processed',
//         body: `Your refund of $${refund.amount} has been processed. It will appear in 5-10 business days.`,
//         data: {
//             type: 'refund_processed',
//             refundId: refund.id,
//             amount: String(refund.amount),
//         }
//     });
// }

// await this.notificationService.sendToUser({
//     fcmToken: subscription.user.fcm_token,
//     title: '⏰ Trial Ending Soon',
//     body: `Your ${subscription.plan.name} trial ends on ${endDate}. Upgrade to continue.`,
//     data: { type: 'trial_ending' }
// });