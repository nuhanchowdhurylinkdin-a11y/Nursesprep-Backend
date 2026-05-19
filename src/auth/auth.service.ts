// Import exception and dependency injection from NestJS core
import { BadRequestException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Users } from 'src/users/entities/users.entity';
import { Repository } from 'typeorm';
import { RefreshToken } from './entity/refresh-token.entity';
import { JwtService } from '@nestjs/jwt';
import jwtRefreshTokenConfig from 'src/config/jwt-refresh-token.config';
import type { ConfigType } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import * as cacheManager from 'cache-manager';
import { CreateAuthDto } from './dto/create-auth.dto';
import { MailService } from 'src/mail/mail.service';
import * as bcrypt from 'bcrypt';
import { RoleType } from 'src/common/enums/role-type.enum';
import { SubscriptionType } from 'src/common/enums/subscription-type.enum';
import { promises } from 'dns';
import { LoginDto } from './dto/login.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-passworrd.dto';
import { ChangeEmailDto } from './dto/change-email.dto';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { PlanInterval } from 'src/common/enums/plan-interval.enum';
import { SubscriptionPlan } from 'src/subscription/entity/subscription-plan.entity';
import { AppSettingsService } from 'src/admin-settings/app-settings/app-settings.service';
import { Role } from 'src/common/enums/role.enum';
import { EmailTemplatesService } from 'src/admin-settings/email-templates/email-templates.service';
import { License } from 'src/questions/entity/license.entity';
import * as admin from 'firebase-admin';
import { NotificationService } from 'src/notification/notification.service';

/**
 * Service responsible for handling authentication-related logic.
 * Each function corresponds to a specific feature and its functionality is described below.
 */
@Injectable()
export class AuthService {
    constructor(
        // Inject Users repository for database operations
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>,

        @InjectRepository(Subscription)
        private readonly subscriptionRepository: Repository<Subscription>,

        @InjectRepository(SubscriptionPlan)
        private readonly subscriptionPlanRepository: Repository<SubscriptionPlan>,

        // Inject mail service for sending emails
        private readonly mailService: MailService,

        // Inject RefreshToken repository for database operations
        @InjectRepository(RefreshToken)
        private readonly refreshTokenRepository: Repository<RefreshToken>,
        
        @InjectRepository(License)
        private readonly licenseRepository: Repository<License>,

        // Inject app settings service for feature toggles
        private readonly appSettingsService: AppSettingsService,

        private readonly emailTemplatesService: EmailTemplatesService,

        // Inject JWT service for creating tokens
        private readonly jwtService: JwtService,

        // Inject refresh token configuration
        @Inject(jwtRefreshTokenConfig.KEY)
        private readonly refreshTokenConfig: ConfigType<typeof jwtRefreshTokenConfig>,

        // Inject cache manager for temporary data storage
        @Inject(CACHE_MANAGER) private cacheManager: cacheManager.Cache,

        private readonly notificationService: NotificationService,
    ) { }

    private async generateTokens(user: Users, subscription: Subscription): Promise<{ accessToken: string; refreshToken: string }> {
        const payload = {
            sub: user.id,
            email: user.email,
            role: user.role,
            status: subscription?.status || SubscriptionType.TRIALING,
            plan: subscription?.plan?.plan_type || PlanInterval.FREE
        };


        const [accessToken, refreshToken] = await Promise.all([
            this.jwtService.signAsync(payload),
            this.jwtService.signAsync(payload, this.refreshTokenConfig),
        ]);

        return {
            accessToken,
            refreshToken,
        };
    }


    // ========== FUNCTION: signup ==========
    async signup(createAuthDto: CreateAuthDto) {
        const { email, password, reTypePassword } = createAuthDto;

        const isRegistrationEnabled = await this.appSettingsService.isRegistrationEnabled();
        if (!isRegistrationEnabled) {
            throw new BadRequestException('New registrations are currently disabled. Please try again later.');
        }

        // Check OTP cooldown (rate limiting)
        const isCooldown = await this.cacheManager.get(`otp_cooldown:${email}`);
        if (isCooldown) {
            throw new BadRequestException('Please wait 2 minutes before requesting a new OTP.');
        }

        const tempUser = await this.cacheManager.get(`temp_user:${email}`);
        if (tempUser && !isCooldown) {
            const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
            await this.cacheManager.set(`otp:${email}`, newOtp, 120000);
            await this.cacheManager.set(`otp_cooldown:${email}`, true, 120000);

            await this.mailService.sendOtpEmail(email, newOtp);
            return {
                message: 'New OTP sent based on your existing session.',
                data: { email }
            };
        }

        // Check if user already exists
        const finduUser = await this.usersRepository.findOne({
            where: { email }
        })

        if (finduUser) throw new BadRequestException('user with this email already exist!');

        // Validate passwords match
        if (password !== reTypePassword) {
            throw new BadRequestException('Passwords do not match!');
        }

        // Generate random 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        // Hash password with bcrypt
        var hashedPassword = '';
        try {
            hashedPassword = await bcrypt.hashSync(password, 10);
        } catch {
            throw new BadRequestException('Password hashing failed!');
        }

        // Cache user data and OTP
        const userData = { ...createAuthDto, password: hashedPassword };
        await this.cacheManager.set(`temp_user:${email}`, userData, 300000);
        await this.cacheManager.set(`otp:${email}`, otp, 120000);
        await this.cacheManager.set(`otp_cooldown:${email}`, true, 120000);

        console.log(`OTP for ${email} is: ${otp}`);

        try {
            await this.mailService.sendOtpEmail(email, otp);
            console.log(`OTP for ${email} is: ${otp}`);

            return {
                message: 'OTP has been sent to your email. Valid for 2 minutes.',
                data: { email }
            };
        } catch (error) {
            await Promise.all([
                this.cacheManager.del(`temp_user:${email}`),
                this.cacheManager.del(`otp:${email}`),
                this.cacheManager.del(`otp_cooldown:${email}`)
            ]);
            throw new BadRequestException('Failed to send email. Please try again later.');
        }
    }

    async resendOtp(email: string) {
        // Check OTP cooldown (rate limiting)
        const isCooldown = await this.cacheManager.get(`otp_cooldown:${email}`);
        if (isCooldown) {
            throw new BadRequestException('Please wait 2 minutes before requesting a new OTP.');
        }

        // Check if registration session exists
        const tempUserData = await this.cacheManager.get<CreateAuthDto>(`temp_user:${email}`);
        if (!tempUserData) {
            throw new BadRequestException(
                'Registration session expired. Please sign up again with all your details.'
            );
        }

        // Generate new random 6-digit OTP
        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        // Cache new OTP and reset cooldown
        await this.cacheManager.set(`otp:${email}`, otp, 120000);
        await this.cacheManager.set(`otp_cooldown:${email}`, true, 120000);

        try {
            await this.mailService.sendOtpEmail(email, otp);

            return {
                message: 'A new OTP has been sent to your email. Valid for 2 minutes.',
                data: { email }
            };
        } catch (error) {
            await Promise.all([
                this.cacheManager.del(`otp:${email}`),
                this.cacheManager.del(`otp_cooldown:${email}`)
            ]);
            throw new BadRequestException('Failed to send email. Please try again later.');
        }
    }

    // ========== FUNCTION: verifyOtp ==========
    async verifyOtp(email: string, otp: string, ip: string) {
        // Retrieve stored OTP and user data from cache
        const storedOtp = await this.cacheManager.get(`otp:${email}`);
        const tempUserData = await this.cacheManager.get<CreateAuthDto>(`temp_user:${email}`);

        // Check if registration session exists
        if (!tempUserData) {
            throw new BadRequestException(
                'Registration session expired. Please sign up again with all your details.'
            );
        }

        // Check if OTP exists
        if (!storedOtp) {
            throw new BadRequestException('OTP expired. Please resend a new OTP.');
        }

        // Verify OTP matches
        if (storedOtp !== otp) {
            throw new BadRequestException('Invalid OTP! Please try again.');
        }

        const license = await this.licenseRepository.findOne({
            where: { license_name: tempUserData.license_type } // 'RN' or 'LPN'
        });

        // Create and save new user with verified data
        const newUser = this.usersRepository.create({
            fullName: tempUserData.fullName,
            email: tempUserData.email,
            passwordHash: tempUserData.password,
            role: RoleType.STUDENT,
            license_type: license ?? undefined,
            is_2fa_enabled: false,
            platform: tempUserData.platform,
            isEmailVerified: true,
            lastLoginAt: new Date(),
            lastLoginIp: ip,
        })



        try {

            const freePlan = await this.subscriptionPlanRepository.findOne({
                where: { plan_type: PlanInterval.FREE }
            });

            if (!freePlan) {
                throw new NotFoundException('Default Free Plan not found in database! Please contact admin.');
            }

            const savedUser = await this.usersRepository.save(newUser);

            const expiryDate = new Date();
            expiryDate.setDate(expiryDate.getDate() + freePlan.duration_days);

            const freeSub = this.subscriptionRepository.create({
                user: savedUser,
                plan: freePlan,
                status: SubscriptionType.TRIALING,
                amount: 0,
                start_date: new Date(),
                expiry_date: expiryDate,
                is_active: true,
            });
            const savedSubscription = await this.subscriptionRepository.save(freeSub);

            try {
                const welcomeTemplate = await this.emailTemplatesService.renderTemplate('welcome-email', {
                    user_name: savedUser.fullName || 'User',
                    user_email: savedUser.email,
                });

                await this.mailService.sendEmail({
                    to: savedUser.email,
                    subject: welcomeTemplate.subject,
                    html: welcomeTemplate.html,
                    text: welcomeTemplate.text,
                });
            } catch (error) {
                console.error('Welcome email send failed:', error);
            }

            // Generate JWT tokens
            const { accessToken, refreshToken } = await this.generateTokens(savedUser, savedSubscription);

            // Save refresh token to database
            const refreshTokenEntity = this.refreshTokenRepository.create({
                token: refreshToken,
                user: savedUser,
            })
            await this.refreshTokenRepository.save(refreshTokenEntity);

            this.notificationService.sendToAdmins({
                title: 'New User Registered',
                body: `${savedUser.fullName || savedUser.email} signed up via email`,
                type: 'new_user',
                data: { userId: savedUser.id, email: savedUser.email, provider: 'email' },
            });

            this.notificationService.sendToUser({
                userId: savedUser.id,
                fcmToken: savedUser.fcm_token,
                title: 'Welcome to NursePrep!',
                body: 'Your account is ready. Start practicing to ace your NCLEX exam!',
                type: 'welcome',
                data: { userId: savedUser.id },
            });

            // Clear temporary data from cache
            await this.cacheManager.del(`otp:${email}`);
            await this.cacheManager.del(`temp_user:${email}`);
            await this.cacheManager.del(`otp_cooldown:${email}`);

            return {
                message: 'Account verified and logged in successfully!',
                data: {
                    id: savedUser.id,
                    fullName: savedUser.fullName,
                    email: savedUser.email,
                    access_token: accessToken,
                    refresh_token: refreshToken,
                }
            };
        } catch (error: any) {
            console.log('User Creation Error:', error);
            if (error instanceof NotFoundException || error instanceof BadRequestException || error.status) {
                throw error;
            }
            throw new BadRequestException('Database error: Could not save user.');
        }
    }

    // ========== FUNCTION: login ==========
    async login(loginDto: LoginDto, ip: string): Promise<any> {
        const email = loginDto.email;
        const password = loginDto.password;
        const now = new Date().getTime();

        // Find user by email with password hash
        const user = await this.usersRepository.findOne({
            where: { email },
            select: ['id', 'fullName', 'email', 'passwordHash', 'role', 'deleted_at'],
            relations: ['subscriptions'],
            withDeleted: true,
        });

        if (!user) throw new NotFoundException('Invalid credentials!');

        if (user.deleted_at) {
            throw new UnauthorizedException('Your account has been disabled by the administrator. Please contact support for assistance.');
        }

        const isMaintenanceMode = await this.appSettingsService.isMaintenanceModeEnabled();
        if (isMaintenanceMode && user.role !== Role.Admin) {
            throw new BadRequestException('System is currently under maintenance. Please try again later.');
        }

        if (!user.passwordHash) {
            throw new UnauthorizedException('This account uses Google sign-in. Please log in with Google.');
        }

        // Verify password matches hash
        const isPasswordMatch = await bcrypt.compare(password, user.passwordHash);
        if (!isPasswordMatch) throw new UnauthorizedException('Invalid credentials!');

        const activeSub = user!.subscriptions
            ?.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            .find(sub => {
                const isCurrentlyActive = sub.is_active === true;
                const isNotExpired = new Date(sub.expiry_date).getTime() > now;
                return isCurrentlyActive && isNotExpired;
            });

        if (!activeSub) {
            throw new UnauthorizedException('No active subscription found. Please subscribe to a plan to login.');
        }

        try {
            // Generate JWT tokens
            const { accessToken, refreshToken } = await this.generateTokens(user, activeSub);

            // Save refresh token to database
            const refreshTokenEntity = this.refreshTokenRepository.create({
                token: refreshToken,
                user: user,
            })
            await this.refreshTokenRepository.save(refreshTokenEntity);

            // Update user login timestamp and IP
            await this.usersRepository.update(user.id, {
                lastLoginAt: new Date(),
                lastLoginIp: ip
            });

            return {
                message: 'Login successful!',
                data: {
                    id: user.id,
                    fullName: user.fullName,
                    email: user.email,
                    access_token: accessToken,
                    refresh_token: refreshToken,
                }
            };
        } catch (error) {
            console.error('Login Error:', error);
            throw new BadRequestException('An error occurred during login.');
        }
    }


    async logout(userId: string, refreshToken: string): Promise<any> {
        const refreshTokenEntity = await this.refreshTokenRepository.findOne({
            where: { token: refreshToken, revoked: false, user: { id: userId } },
        });

        if (!refreshTokenEntity) {
            throw new UnauthorizedException('Already logged out or invalid token!');
        }

        refreshTokenEntity.revoked = true;

        try {
            await this.refreshTokenRepository.save(refreshTokenEntity);

            return {
                message: 'Logged out successfully!',
            };
        } catch (error) {
            throw new BadRequestException('Failed to logout. Please try again.');
        }
    }

    async forgotPassword(email: string) {
        const user = await this.usersRepository.findOne({ where: { email } });
        if (!user) {
            throw new NotFoundException('No user found with this email.');
        }

        const isCooldown = await this.cacheManager.get(`otp_cooldown:${email}`);
        if (isCooldown) {
            throw new BadRequestException('Please wait 2 minutes before requesting a new OTP.');
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        await this.cacheManager.set(`forgot_password_otp:${email}`, otp, 120000);
        await this.cacheManager.set(`otp_cooldown:${email}`, true, 120000);

        try {
            const passwordResetTemplate = await this.emailTemplatesService.renderTemplate('password-reset-email', {
                user_name: user.fullName || 'User',
                user_email: user.email,
                reset_link: otp,
                reset_limit: '2 minutes',
            });

            await this.mailService.sendEmail({
                to: email,
                subject: passwordResetTemplate.subject,
                html: passwordResetTemplate.html,
                text: passwordResetTemplate.text,
            });

            return {
                message: 'A password reset OTP has been sent to your email.',
                data: { email }
            };
        } catch (error) {
            await Promise.all([
                this.cacheManager.del(`forgot_password_otp:${email}`),
                this.cacheManager.del(`otp_cooldown:${email}`)
            ]);
            throw new BadRequestException('Failed to send email.');
        }
    }

    async verifyForgotPasswordOtp(email: string, otp: string) {
        const storedOtp = await this.cacheManager.get(`forgot_password_otp:${email}`);

        if (!storedOtp || storedOtp !== otp) {
            throw new BadRequestException('Invalid or expired OTP.');
        }

        await this.cacheManager.set(`reset_allowed:${email}`, true, 300000);
        await this.cacheManager.del(`forgot_password_otp:${email}`);

        return {
            message: 'OTP verified. You can now reset your password.',
            data: { email }
        };
    }

    async resetPassword(resetPasswordDto: ResetPasswordDto) {
        const { email, newPassword, confirmPassword } = resetPasswordDto;


        if (newPassword !== confirmPassword) {
            throw new BadRequestException('Passwords do not match.');
        }


        const isAllowed = await this.cacheManager.get(`reset_allowed:${email}`);
        if (!isAllowed) {
            throw new UnauthorizedException('Session expired. Please verify OTP again.');
        }


        const user = await this.usersRepository.findOne({ where: { email } });
        if (!user) throw new NotFoundException('User not found.');


        const hashedPassword = await bcrypt.hash(newPassword, 10);

        try {
            await this.usersRepository.update(user.id, {
                passwordHash: hashedPassword
            });

            try {
                const passwordResetSuccessTemplate = this.mailService.getPasswordResetSuccessTemplate(
                    user.fullName || 'User',
                );

                await this.mailService.sendEmail({
                    to: user.email,
                    subject: passwordResetSuccessTemplate.subject,
                    html: passwordResetSuccessTemplate.html,
                    text: passwordResetSuccessTemplate.text,
                });
            } catch (error) {
                console.error('Password reset success email send failed:', error);
            }


            await this.cacheManager.del(`reset_allowed:${email}`);

            this.notificationService.sendToUser({
                userId: user.id,
                fcmToken: user.fcm_token || '',
                title: 'Password Reset',
                body: 'Your password has been reset successfully. You can now log in with your new password.',
                type: 'password_reset',
                data: { userId: user.id },
            });

            return {
                message: 'Password reset successful. You can now login with your new password.'
            };
        } catch (error) {
            throw new BadRequestException('Could not update password.');
        }
    }


    async changePassword(userId: string, changePasswordDto: ChangePasswordDto) {
        const { oldPassword, newPassword, confirmPassword } = changePasswordDto;

        if (newPassword !== confirmPassword) {
            throw new BadRequestException('New password and confirm password do not match.');
        }

        const user = await this.usersRepository.findOne({
            where: { id: userId },
            select: ['id', 'passwordHash']
        });

        if (!user) throw new NotFoundException('User not found.');

        if (!user.passwordHash) {
            throw new BadRequestException('This account uses Google sign-in and has no password to change.');
        }

        const isMatch = await bcrypt.compare(oldPassword, user.passwordHash);
        if (!isMatch) {
            throw new BadRequestException('Current password (old password) is incorrect.');
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        try {
            await this.usersRepository.update(user.id, {
                passwordHash: hashedPassword
            });

            this.notificationService.sendToUser({
                userId: user.id,
                fcmToken: '',
                title: 'Password Changed',
                body: 'Your password was changed successfully. If you did not do this, please contact support immediately.',
                type: 'password_changed',
                data: { userId: user.id },
            });

            return {
                message: 'Password changed successfully!'
            };
        } catch (error) {
            throw new BadRequestException('Could not update password.');
        }
    }

    async refreshTokens(userId: string, refreshToken: string): Promise<any> {
        const refreshTokenEntity = await this.refreshTokenRepository.findOne({
            where: { token: refreshToken, revoked: false, user: { id: userId } },
            relations: ['user', 'user.subscriptions']
        })

        if (!refreshTokenEntity) throw new UnauthorizedException('login again');

        if (refreshTokenEntity.revoked) throw new UnauthorizedException('login again');

        const userEntity = refreshTokenEntity.user;
        const now = new Date().getTime();

        const activeSub = userEntity.subscriptions
            ?.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
            .find(sub => {
                return sub.is_active === true && new Date(sub.expiry_date).getTime() > now;
            });

        if (!userEntity) throw new NotFoundException('user not found');

        try {

            const { accessToken: newAccessToken, refreshToken: newRefreshToken } = await this.generateTokens(userEntity, activeSub!);

            refreshTokenEntity.revoked = true;
            await this.refreshTokenRepository.save(refreshTokenEntity);

            const newRefreshTokenEntity = this.refreshTokenRepository.create({
                token: newRefreshToken,
                user: userEntity,
            })
            await this.refreshTokenRepository.save(newRefreshTokenEntity);

            return {
                message: 'Tokens refreshed successfully!',
                data: {
                    access_token: newAccessToken,
                    refresh_token: newRefreshToken,
                }
            };
        } catch (error) {
            throw new BadRequestException('Failed to refresh tokens.');
        }
    }


    // ========== STEP 1: Request Email Change (Verify Password & Send OTP) ==========
    async requestEmailChange(userId: string, changeEmailDto: ChangeEmailDto) {
        const { newEmail, password } = changeEmailDto;

        const user = await this.usersRepository.findOne({
            where: { id: userId },
            select: ['id', 'email', 'passwordHash']
        });
        if (!user) throw new NotFoundException('User not found.');

        if (!user.passwordHash) {
            throw new BadRequestException('This account uses Google sign-in. Email change via password is not supported.');
        }

        const isPasswordMatch = await bcrypt.compare(password, user.passwordHash);
        if (!isPasswordMatch) throw new UnauthorizedException('Invalid password.');

        const emailExists = await this.usersRepository.findOne({ where: { email: newEmail } });
        if (emailExists) throw new BadRequestException('Email already in use by another account.');

        const otp = Math.floor(100000 + Math.random() * 900000).toString();

        await this.cacheManager.set(`change_email_data:${userId}`, { newEmail, otp }, 300000);

        try {
            await this.mailService.sendOtpEmail(newEmail, otp);
            return {
                message: 'OTP has been sent to your new email address.',
                data: { newEmail }
            };
        } catch (error) {
            await this.cacheManager.del(`change_email_data:${userId}`);
            throw new BadRequestException('Failed to send email.');
        }
    }

    // ========== FUNCTION: googleAuth ==========
    async googleAuth(idToken: string, ip: string) {
        if (!admin.apps.length) {
            throw new BadRequestException('Google sign-in is not configured. Please contact support.');
        }

        let decoded: admin.auth.DecodedIdToken;
        try {
            decoded = await admin.auth().verifyIdToken(idToken);
        } catch (err) {
            throw new UnauthorizedException('Invalid or expired Google token.');
        }

        if (!decoded.email) {
            throw new BadRequestException('Google account has no email address.');
        }
        if (!decoded.email_verified) {
            throw new BadRequestException('Google email is not verified.');
        }

        const email = decoded.email.toLowerCase();
        const now = new Date().getTime();

        let user = await this.usersRepository.findOne({
            where: { email },
            relations: ['subscriptions'],
            withDeleted: true,
        });

        if (user?.deleted_at) {
            throw new UnauthorizedException('Your account has been disabled by the administrator. Please contact support for assistance.');
        }

        const isMaintenanceMode = await this.appSettingsService.isMaintenanceModeEnabled();
        if (isMaintenanceMode && user?.role !== Role.Admin) {
            throw new BadRequestException('System is currently under maintenance. Please try again later.');
        }

        let subscription: Subscription | undefined;

        if (!user) {
            const isRegistrationEnabled = await this.appSettingsService.isRegistrationEnabled();
            if (!isRegistrationEnabled) {
                throw new BadRequestException('New registrations are currently disabled. Please try again later.');
            }

            const freePlan = await this.subscriptionPlanRepository.findOne({
                where: { plan_type: PlanInterval.FREE },
            });
            if (!freePlan) {
                throw new NotFoundException('Default Free Plan not found in database! Please contact admin.');
            }

            const newUser = this.usersRepository.create({
                fullName: decoded.name || email.split('@')[0],
                email,
                role: RoleType.STUDENT,
                isEmailVerified: true,
                avatar_url: decoded.picture,
                firebase_uid: decoded.uid,
                auth_provider: 'google',
                lastLoginAt: new Date(),
                lastLoginIp: ip,
            });
            user = await this.usersRepository.save(newUser);

            const expiryDate = new Date();
            expiryDate.setDate(expiryDate.getDate() + freePlan.duration_days);

            const freeSub = this.subscriptionRepository.create({
                user,
                plan: freePlan,
                status: SubscriptionType.TRIALING,
                amount: 0,
                start_date: new Date(),
                expiry_date: expiryDate,
                is_active: true,
            });
            subscription = await this.subscriptionRepository.save(freeSub);

            try {
                const welcomeTemplate = await this.emailTemplatesService.renderTemplate('welcome-email', {
                    user_name: user.fullName || 'User',
                    user_email: user.email,
                });
                await this.mailService.sendEmail({
                    to: user.email,
                    subject: welcomeTemplate.subject,
                    html: welcomeTemplate.html,
                    text: welcomeTemplate.text,
                });
            } catch (err) {
                console.error('Welcome email send failed:', err);
            }

            this.notificationService.sendToAdmins({
                title: 'New User Registered',
                body: `${user.fullName || user.email} signed up via Google`,
                type: 'new_user',
                data: { userId: user.id, email, provider: 'google' },
            });

            this.notificationService.sendToUser({
                userId: user.id,
                fcmToken: user.fcm_token,
                title: 'Welcome to NursePrep!',
                body: 'Your account is ready. Start practicing to ace your NCLEX exam!',
                type: 'welcome',
                data: { userId: user.id },
            });
        } else {
            const updates: Partial<Users> = {
                lastLoginAt: new Date(),
                lastLoginIp: ip,
            };
            if (!user.firebase_uid) {
                updates.firebase_uid = decoded.uid;
            }
            if (!user.avatar_url && decoded.picture) {
                updates.avatar_url = decoded.picture;
            }
            await this.usersRepository.update(user.id, updates);

            subscription = user.subscriptions
                ?.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                .find(sub => sub.is_active === true && new Date(sub.expiry_date).getTime() > now);

            if (!subscription) {
                throw new UnauthorizedException('No active subscription found. Please subscribe to a plan to login.');
            }
        }

        const { accessToken, refreshToken } = await this.generateTokens(user, subscription!);

        const refreshTokenEntity = this.refreshTokenRepository.create({
            token: refreshToken,
            user,
        });
        await this.refreshTokenRepository.save(refreshTokenEntity);

        return {
            message: 'Login successful!',
            data: {
                id: user.id,
                fullName: user.fullName,
                email: user.email,
                avatar_url: user.avatar_url,
                requires_profile_completion: !user.license_type,
                access_token: accessToken,
                refresh_token: refreshToken,
            },
        };
    }

    // ========== FUNCTION: appleAuth ==========
    async appleAuth(idToken: string, ip: string) {
        if (!admin.apps.length) {
            throw new BadRequestException('Apple sign-in is not configured. Please contact support.');
        }

        let decoded: admin.auth.DecodedIdToken;
        try {
            decoded = await admin.auth().verifyIdToken(idToken);
        } catch (err) {
            throw new UnauthorizedException('Invalid or expired Apple token.');
        }

        const now = new Date().getTime();

        // Apple hides email after first sign-in — look up by firebase_uid first
        let user = await this.usersRepository.findOne({
            where: { firebase_uid: decoded.uid },
            relations: ['subscriptions'],
            withDeleted: true,
        });

        if (!user && decoded.email) {
            user = await this.usersRepository.findOne({
                where: { email: decoded.email.toLowerCase() },
                relations: ['subscriptions'],
                withDeleted: true,
            });
        }

        if (user?.deleted_at) {
            throw new UnauthorizedException('Your account has been disabled by the administrator. Please contact support for assistance.');
        }

        const isMaintenanceMode = await this.appSettingsService.isMaintenanceModeEnabled();
        if (isMaintenanceMode && user?.role !== Role.Admin) {
            throw new BadRequestException('System is currently under maintenance. Please try again later.');
        }

        let subscription: Subscription | undefined;

        if (!user) {
            if (!decoded.email) {
                throw new BadRequestException('Unable to retrieve email from Apple. Please try again.');
            }

            const isRegistrationEnabled = await this.appSettingsService.isRegistrationEnabled();
            if (!isRegistrationEnabled) {
                throw new BadRequestException('New registrations are currently disabled. Please try again later.');
            }

            const freePlan = await this.subscriptionPlanRepository.findOne({
                where: { plan_type: PlanInterval.FREE },
            });
            if (!freePlan) {
                throw new NotFoundException('Default Free Plan not found in database! Please contact admin.');
            }

            const email = decoded.email.toLowerCase();
            const newUser = this.usersRepository.create({
                fullName: decoded.name || email.split('@')[0],
                email,
                role: RoleType.STUDENT,
                isEmailVerified: true,
                firebase_uid: decoded.uid,
                auth_provider: 'apple',
                lastLoginAt: new Date(),
                lastLoginIp: ip,
            });
            user = await this.usersRepository.save(newUser);

            const expiryDate = new Date();
            expiryDate.setDate(expiryDate.getDate() + freePlan.duration_days);

            const freeSub = this.subscriptionRepository.create({
                user,
                plan: freePlan,
                status: SubscriptionType.TRIALING,
                amount: 0,
                start_date: new Date(),
                expiry_date: expiryDate,
                is_active: true,
            });
            subscription = await this.subscriptionRepository.save(freeSub);

            try {
                const welcomeTemplate = await this.emailTemplatesService.renderTemplate('welcome-email', {
                    user_name: user.fullName || 'User',
                    user_email: user.email,
                });
                await this.mailService.sendEmail({
                    to: user.email,
                    subject: welcomeTemplate.subject,
                    html: welcomeTemplate.html,
                    text: welcomeTemplate.text,
                });
            } catch (err) {
                console.error('Welcome email send failed:', err);
            }

            this.notificationService.sendToAdmins({
                title: 'New User Registered',
                body: `${user.fullName || user.email} signed up via Apple`,
                type: 'new_user',
                data: { userId: user.id, email: user.email, provider: 'apple' },
            });

            this.notificationService.sendToUser({
                userId: user.id,
                fcmToken: user.fcm_token,
                title: 'Welcome to NursePrep!',
                body: 'Your account is ready. Start practicing to ace your NCLEX exam!',
                type: 'welcome',
                data: { userId: user.id },
            });
        } else {
            const updates: Partial<Users> = {
                lastLoginAt: new Date(),
                lastLoginIp: ip,
            };
            if (!user.firebase_uid) {
                updates.firebase_uid = decoded.uid;
            }
            await this.usersRepository.update(user.id, updates);

            subscription = user.subscriptions
                ?.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                .find(sub => sub.is_active === true && new Date(sub.expiry_date).getTime() > now);

            if (!subscription) {
                throw new UnauthorizedException('No active subscription found. Please subscribe to a plan to login.');
            }
        }

        const { accessToken, refreshToken } = await this.generateTokens(user, subscription!);

        const refreshTokenEntity = this.refreshTokenRepository.create({
            token: refreshToken,
            user,
        });
        await this.refreshTokenRepository.save(refreshTokenEntity);

        return {
            message: 'Login successful!',
            data: {
                id: user.id,
                fullName: user.fullName,
                email: user.email,
                avatar_url: user.avatar_url,
                requires_profile_completion: !user.license_type,
                access_token: accessToken,
                refresh_token: refreshToken,
            },
        };
    }

    // ========== STEP 2: Verify OTP & Update Email ==========
    async verifyEmailChange(userId: string, otp: string) {
        const cachedData = await this.cacheManager.get<{ newEmail: string, otp: string }>(`change_email_data:${userId}`);

        if (!cachedData || cachedData.otp !== otp) {
            throw new BadRequestException('Invalid or expired OTP.');
        }

        try {
            await this.usersRepository.update(userId, {
                email: cachedData.newEmail
            });

            await this.refreshTokenRepository.delete({ user: { id: userId } });

            await this.cacheManager.del(`change_email_data:${userId}`);

            this.notificationService.sendToUser({
                userId,
                fcmToken: '',
                title: 'Email Updated',
                body: `Your email has been changed to ${cachedData.newEmail}. If you did not do this, please contact support.`,
                type: 'email_changed',
                data: { userId, newEmail: cachedData.newEmail },
            });

            return {
                message: 'Email updated successfully! Please use your new email for future logins.'
            };
        } catch (error) {
            console.log('Email Change Error:', error);
            throw new BadRequestException('Could not update email.');
        }
    }

}