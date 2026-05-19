import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { Users } from './entities/users.entity';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { v2 as cloudinary } from 'cloudinary';
import * as streamifier from 'streamifier';
import { Multer } from 'multer';
import { RoleType } from 'src/common/enums/role-type.enum';
import { License } from 'src/questions/entity/license.entity';
import { PracticeSession } from 'src/practice/entity/practice-session.entity';
import { PracticeMode } from 'src/practice/enums/practice-mode.enum';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { RefreshToken } from 'src/auth/entity/refresh-token.entity';
import { SubscriptionType } from 'src/common/enums/subscription-type.enum';
import { NotificationService } from 'src/notification/notification.service';

@Injectable()
export class UsersService {
    constructor(
        /**
         * Injects the Users repository for database operations.
         */
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>,
        @InjectRepository(License)
        private readonly licenseRepository: Repository<License>,
        @InjectRepository(PracticeSession)
        private readonly practiceSessionRepository: Repository<PracticeSession>,
        @InjectRepository(Subscription)
        private readonly subscriptionRepository: Repository<Subscription>,
        @InjectRepository(RefreshToken)
        private readonly refreshTokenRepository: Repository<RefreshToken>,
        private readonly notificationService: NotificationService,
    ) { }

    /**
     * Uploads an image to Cloudinary.
     * @param file - The image file to upload.
     * @returns The result of the upload operation.
     */
    async uploadImage(file: Express.Multer.File): Promise<any> {
        try {
            return new Promise((resolve, reject) => {
                const upload = cloudinary.uploader.upload_stream(
                    {
                        folder: 'user_profiles',
                        transformation: [
                            { width: 500, height: 500, crop: 'fill', gravity: 'face' },
                            { quality: 'auto', fetch_format: 'auto' }
                        ]
                    },
                    (error, result) => {
                        if (error) return reject(error);
                        resolve(result);
                    }
                );

                streamifier.createReadStream(file.buffer).pipe(upload);
            });
        } catch (error) {
            console.error('Cloudinary Upload Error:', error);
            throw new BadRequestException('Image upload failed. Please try again.');
        }
    }

    /**
     * Extracts the public ID from a Cloudinary URL.
     * @param url - The Cloudinary URL.
     * @returns The public ID or null if extraction fails.
     */
    private getPublicIdFromUrl(url: string): string | null {
        try {
            const parts = url.split('/');
            const folder = parts[parts.length - 2];
            const fileNameWithExtension = parts[parts.length - 1];
            const fileName = fileNameWithExtension.split('.')[0];

            return `${folder}/${fileName}`;
        } catch (error) {
            return null;
        }
    }

    /**
     * Deletes an old image from Cloudinary.
     * @param publicId - The public ID of the image to delete.
     * @returns The result of the delete operation.
     */
    async deleteOldImage(publicId: string): Promise<any> {
        return new Promise((resolve, reject) => {
            cloudinary.uploader.destroy(publicId, (error, result) => {
                if (error) return reject(error);
                resolve(result);
            });
        });
    }

    /**
     * Updates the user's profile.
     * @param userId - The ID of the user to update.
     * @param updateDto - The profile update data.
     * @param avatarUrl - The new avatar URL (optional).
     * @returns A success message and updated profile data.
     */
    // async updateMyProfile(userId: string, updateDto: UpdateProfileDto, avatarUrl?: string) {
    //     const user = await this.usersRepository.findOneBy({ id: userId });
    //     if (!user) throw new NotFoundException('User not found');

    //     if (avatarUrl && user.avatar_url) {
    //         const oldPublicId = this.getPublicIdFromUrl(user.avatar_url);
    //         if (oldPublicId) {
    //             try {
    //                 await this.deleteOldImage(oldPublicId);
    //                 console.log('Old image deleted:', oldPublicId);
    //             } catch (err) {
    //                 console.error('Failed to delete old image from Cloudinary:', err);
    //             }
    //         }
    //     }

    //     const updateData: any = { ...updateDto };
    //     if (avatarUrl) {
    //         updateData.avatar_url = avatarUrl;
    //     }

    //     try {
    //         await this.usersRepository.update(userId, updateData);

    //         return {
    //             message: 'Profile updated successfully!',
    //             data: {
    //                 fullName: updateDto.fullName || user.fullName,
    //                 is_2fa_enabled: updateDto.is_2fa_enabled ?? user.is_2fa_enabled,
    //                 avatar_url: avatarUrl || user.avatar_url
    //             }
    //         };
    //     } catch (error) {
    //         console.error('Update Profile Error:', error);
    //         throw new BadRequestException('Update failed. Please try again.');
    //     }
    // }

    async updateMyProfile(userId: string, updateDto: UpdateProfileDto, avatarUrl?: string) {
        const user = await this.usersRepository.findOneBy({ id: userId });
        if (!user) throw new NotFoundException('User not found');

        // delete old image if new one is uploaded
        if (avatarUrl && user.avatar_url) {
            const oldPublicId = this.getPublicIdFromUrl(user.avatar_url);
            if (oldPublicId) {
                try {
                    await this.deleteOldImage(oldPublicId);
                } catch (err) {
                    console.error('Failed to delete old image:', err);
                }
            }
        }

        // License update
        if (updateDto.licenseId) {
            const license = await this.licenseRepository.findOneBy({ id: updateDto.licenseId });
            if (!license) throw new NotFoundException('License not found');
            user.license_type = license;
        }

        // Scalar fields update
        if (updateDto.fullName !== undefined) user.fullName = updateDto.fullName;
        if (updateDto.is_2fa_enabled !== undefined) user.is_2fa_enabled = updateDto.is_2fa_enabled;
        if (avatarUrl) user.avatar_url = avatarUrl;

        try {
            const updatedUser = await this.usersRepository.save(user);

            return {
                message: 'Profile updated successfully!',
                data: {
                    fullName: updatedUser.fullName,
                    is_2fa_enabled: updatedUser.is_2fa_enabled,
                    avatar_url: updatedUser.avatar_url,
                    license: updatedUser.license_type ? {
                        id: updatedUser.license_type.id,
                        name: updatedUser.license_type.license_name,
                    } : null,
                }
            };
        } catch (error) {
            console.error('Update Profile Error:', error);
            throw new BadRequestException('Update failed. Please try again.');
        }
    }

    /**
     * Retrieves the total number of users in the database.
     * @returns The total count of users.
     */
    async getTotalUsersCount(): Promise<any> {
        try {
            const totalUsers = await this.usersRepository.count();
            return {
                "message": "Total users count retrieved successfully",
                "totalUsers": totalUsers
            };
        } catch (error) {
            console.error('Error fetching user count:', error);
            throw new BadRequestException('Could not retrieve user count.');
        }
    }

    async getNewUserGrowthStats() {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();

        const weeks = [
            { label: 'W1', start: new Date(year, month, 1), end: new Date(year, month, 7, 23, 59, 59) },
            { label: 'W2', start: new Date(year, month, 8), end: new Date(year, month, 14, 23, 59, 59) },
            { label: 'W3', start: new Date(year, month, 15), end: new Date(year, month, 21, 23, 59, 59) },
            { label: 'W4', start: new Date(year, month, 22), end: new Date(year, month + 1, 0, 23, 59, 59) },
        ];

        const stats = await Promise.all(
            weeks.map(async (week) => {
                const count = await this.usersRepository.count({
                    where: {
                        created_at: Between(week.start, week.end),
                        role: 'student',
                    },
                });
                return {
                    label: week.label,
                    count: count,
                };
            }),
        );

        return stats;
    }


    async getExamUsageStats() {
        const now = new Date();
        const year = now.getFullYear();
        const month = now.getMonth();

        const weeks = [
            { label: 'W1', start: new Date(year, month, 1), end: new Date(year, month, 7, 23, 59, 59) },
            { label: 'W2', start: new Date(year, month, 8), end: new Date(year, month, 14, 23, 59, 59) },
            { label: 'W3', start: new Date(year, month, 15), end: new Date(year, month, 21, 23, 59, 59) },
            { label: 'W4', start: new Date(year, month, 22), end: new Date(year, month + 1, 0, 23, 59, 59) },
        ];

        const stats = await Promise.all(
            weeks.map(async (week) => {
                const count = await this.practiceSessionRepository.count({
                    where: {
                        mode: PracticeMode.EXAM,
                        created_at: Between(week.start, week.end),
                    },
                });
                return {
                    label: week.label,
                    count,
                };
            }),
        );

        return stats;
    }


    async getRecentActiveUsers(limit: number = 5) {
        try {
            const users = await this.usersRepository.find({
                where: {
                    role: RoleType.STUDENT,
                },
                relations: ['subscriptions', 'subscriptions.plan'], //
                order: {
                    lastActive: 'DESC',
                },
                take: limit,
            });

            return users.map(user => {
                const latestSub = user.subscriptions?.sort((a, b) =>
                    new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
                )[0];

                return {
                    id: user.id,
                    fullName: user.fullName,
                    email: user.email,
                    avatar_url: user.avatar_url,
                    status: latestSub?.status || 'No Plan',
                    lastActive: user.lastActive,
                };
            });
        } catch (error) {
            console.error('Error fetching recent active users:', error);
            throw new BadRequestException('Could not retrieve recent active users.');
        }
    }


    async saveFcmToken(userId: string, fcmToken: string): Promise<void> {
        const user = await this.usersRepository.findOneBy({ id: userId });
        if (!user) throw new NotFoundException('User not found');

        await this.usersRepository.update({ id: userId }, { fcm_token: fcmToken });
    }

    async getUser(userId: string): Promise<Users> {
        const user = await this.usersRepository.findOne({
            where: { id: userId },
            relations: ['license_type', 'subscriptions', 'subscriptions.plan'],
        });
        if (!user) throw new NotFoundException('User not found');
        return user;
    }

    async deleteMyAccount(userId: string) {
        const user = await this.usersRepository.findOne({
            where: { id: userId },
        });
        if (!user) throw new NotFoundException('User not found');

        if (user.role === 'super_admin') {
            throw new BadRequestException('Admin accounts cannot be deleted');
        }

        // Deactivate all subscriptions
        await this.subscriptionRepository.update(
            { user: { id: userId }, is_active: true },
            { is_active: false, status: SubscriptionType.DISABLED },
        );

        // Revoke all refresh tokens
        await this.refreshTokenRepository.delete({ user: { id: userId } });

        // Soft-delete the user
        await this.usersRepository.softDelete({ id: userId });

        this.notificationService.sendToAdmins({
            title: 'User Account Deleted',
            body: `${user.fullName || user.email} deleted their account`,
            type: 'user_deleted',
            data: { userId: user.id, email: user.email },
        });

        return { message: 'Your account has been deleted successfully' };
    }
}