import { Body, Controller, Delete, FileTypeValidator, Get, MaxFileSizeValidator, NotFoundException, ParseFilePipe, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { User } from 'src/common/decorator/user.decorator';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';
import { RolesGuard } from 'src/common/guard/role.guard';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';

// This controller handles user-related operations, such as updating user profiles.
@Controller('users')
export class UsersController {

    constructor(private readonly usersService: UsersService) { }

    // Updates the profile of an authenticated user, including optional avatar upload.
    @Patch('update-profile')
    @UseGuards(AuthGuard('jwt-access')) // Ensures the user is authenticated using JWT.
    @UseInterceptors(FileInterceptor('avatar')) // Handles file upload for the 'avatar' field.
    async updateProfile(
        @User('sub') userId: string, // Extracts the user ID from the JWT payload.
        @Body() updateDto: UpdateProfileDto, // Contains the profile update data.
        @UploadedFile(
            new ParseFilePipe({
                validators: [
                    new MaxFileSizeValidator({ maxSize: 1024 * 1024 * 5 }), // Validates file size (max 5MB).
                    new FileTypeValidator({ fileType: '.(png|jpeg|jpg)' }), // Validates file type (PNG, JPEG, JPG).
                ],
                fileIsRequired: false, // Allows the file to be optional.
            }),
        ) file?: Express.Multer.File,
    ) {
        let uploadedImageUrl: string | undefined;

        if (file) {
            const result = await this.usersService.uploadImage(file); // Uploads the avatar image.
            uploadedImageUrl = result.secure_url; // Retrieves the secure URL of the uploaded image.
        }

        return this.usersService.updateMyProfile(userId, updateDto, uploadedImageUrl); // Updates the user's profile.
    }


    @Get('total-users')
    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    async getTotalUsersCount() {
        return this.usersService.getTotalUsersCount();
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('user-growth')
    async getWeeklySignups() {
        return this.usersService.getNewUserGrowthStats();
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('exam-usage')
    async getExamUsage() {
        return this.usersService.getExamUsageStats();
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('active-users')
    async getActiveUsers() {
        return await this.usersService.getRecentActiveUsers(7);
    }

    @UseGuards(AuthGuard('jwt-access'))
    @Post('fcm-token')
    async saveFcmToken(
        @User('sub') userId: string,
        @Body('fcmToken') fcmToken: string
    ) {
        await this.usersService.saveFcmToken(userId, fcmToken);
        return { message: 'FCM token saved' };
    }

    @UseGuards(AuthGuard('jwt-access'))
    @Delete('me')
    async deleteMyAccount(@User('sub') userId: string) {
        return this.usersService.deleteMyAccount(userId);
    }

    @UseGuards(AuthGuard('jwt-access'))
    @Get('me')
    async getMyProfile(@User('sub') userId: string) {
        return new Promise(async (resolve, reject) => {
            try {
                const user = await this.usersService.getUser(userId);
                resolve({
                    message: 'User profile retrieved successfully',
                    data: user
                });
            } catch (error) {
                console.error('Get Profile Error:', error);
                reject(new NotFoundException('User not found'));
            }
        });
    }
}
