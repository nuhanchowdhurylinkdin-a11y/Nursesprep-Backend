import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Ip, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { CreateAuthDto } from './dto/create-auth.dto';
import { VerityOtpDto } from './dto/verity-otp.dto';
import { LoginDto } from './dto/login.dto';
import { AuthGuard } from '@nestjs/passport';
import { User } from 'src/common/decorator/user.decorator';
import { Token } from 'src/common/decorator/token.decorator';
import { Role } from 'src/common/enums/role.enum';
import { Roles } from 'src/common/decorator/role.decorator';
import { RolesGuard } from 'src/common/guard/role.guard';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ForgotOtpDto } from './dto/forgot-otp.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-passworrd.dto';
import { ChangeEmailDto } from './dto/change-email.dto';
import { GoogleAuthDto } from './dto/google-auth.dto';
import { AppleAuthDto } from './dto/apple-auth.dto';

/**
 * Controller responsible for handling authentication-related endpoints.
 * Each function corresponds to a specific endpoint and its functionality is described below.
 */
@Controller('auth')
export class AuthController {

    constructor(private readonly authService: AuthService,) { }

    /**
     * Handles user signup.
     * Endpoint: POST /auth/signup
     * Critical functionality: Calls the AuthService to create a new user.
     */
    @Post('signup')
    @HttpCode(HttpStatus.CREATED)
    async signup(@Body() createAuthDto: CreateAuthDto) {
        return this.authService.signup(createAuthDto);
    }

    /**
     * Resends OTP to the user's email.
     * Endpoint: POST /auth/resend-otp
     * Critical functionality: Generates and sends a new OTP to the user's email.
     */
    @Post('resend-otp')
    async resendOtp(@Body() resendOtpDto: ResendOtpDto) {
        return this.authService.resendOtp(resendOtpDto.email);
    }

    /**
     * Verifies the OTP sent to the user's email.
     * Endpoint: POST /auth/verify-otp
     * Critical functionality: Validates OTP and associates it with the user's IP address.
     */
    @Post('verify-otp')
    async verifyOtp(
        @Body() verifyOtpDto: VerityOtpDto,
        @Ip() ip: string
    ) {
        return this.authService.verifyOtp(verifyOtpDto.email, verifyOtpDto.otp, ip);
    }

    /**
     * Handles user login.
     * Endpoint: POST /auth/login
     * Critical functionality: Authenticates the user and generates tokens.
     */
    @Post('login')
    async login(
        @Body() loginDto: LoginDto,
        @Ip() ip: string
    ) {
        return this.authService.login(loginDto, ip);
    }

    @Post('google')
    async googleAuth(
        @Body() googleAuthDto: GoogleAuthDto,
        @Ip() ip: string
    ) {
        return this.authService.googleAuth(googleAuthDto.idToken, ip);
    }

    @Post('apple')
    async appleAuth(
        @Body() appleAuthDto: AppleAuthDto,
        @Ip() ip: string
    ) {
        return this.authService.appleAuth(appleAuthDto.idToken, ip);
    }

    /**
     * Logs out the user by invalidating their token.
     * Endpoint: DELETE /auth/logout
     * Critical functionality: Requires JWT authentication and role-based access control.
     */
    @UseGuards(AuthGuard('jwt-refresh'), RolesGuard)
    @Roles(Role.Student, Role.Admin)
    @Delete('logout')
    async logout(@User('sub') id: string, @Token() token: string) {
        return this.authService.logout(id, token);
    }

    /**
     * Refreshes the user's authentication tokens.
     * Endpoint: POST /auth/refresh
     * Critical functionality: Requires JWT authentication and role-based access control.
     */
    @Post('refresh')
    @UseGuards(AuthGuard('jwt-refresh'), RolesGuard)
    @Roles(Role.Student, Role.Admin)
    async refresh(@User('sub') id: string, @Token() token: string) {
        return this.authService.refreshTokens(id, token);
    }

    /**
     * Initiates the forgot password process.
     * Endpoint: POST /auth/forgot-password
     * Critical functionality: Sends a password reset OTP to the user's email.
     */
    @Post('forgot-password')
    async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
        return this.authService.forgotPassword(forgotPasswordDto.email);
    }

    /**
     * Verifies the OTP for the forgot password process.
     * Endpoint: POST /auth/verify-forgot-otp
     * Critical functionality: Validates the OTP for password reset.
     */
    @Post('verify-forgot-otp')
    @HttpCode(HttpStatus.OK)
    async verifyForgotOtp(@Body() forgotOtpDto: ForgotOtpDto) {
        return this.authService.verifyForgotPasswordOtp(forgotOtpDto.email, forgotOtpDto.otp);
    }

    /**
     * Resets the user's password.
     * Endpoint: POST /auth/reset-password
     * Critical functionality: Updates the user's password in the system.
     */
    @Post('reset-password')
    @HttpCode(HttpStatus.OK)
    async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
        return this.authService.resetPassword(resetPasswordDto);
    }

    /**
     * Changes the user's password.
     * Endpoint: POST /auth/change-password
     * Critical functionality: Requires JWT authentication and role-based access control.
     */
    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Student, Role.Admin)
    @Post('change-password')
    async changePassword(
        @User('sub') userId: string,
        @Body() changePasswordDto: ChangePasswordDto
    ) {
        return this.authService.changePassword(userId, changePasswordDto);
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Student, Role.Admin)
    @Post('request-email-change')
    async requestEmailChange(
        @User('sub') userId: string,
        @Body() changeEmailDto: ChangeEmailDto
    ) {
        return this.authService.requestEmailChange(userId, changeEmailDto);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Student, Role.Admin)
    @Post('verify-email-change')
    async verifyEmailChange(
        @User('sub') userId: string,
        @Body('otp') otp: string
    ) {
        return this.authService.verifyEmailChange(userId, otp);
    }
}
