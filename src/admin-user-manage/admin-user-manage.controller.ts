import { Controller, Get, Patch, Query, Param, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { AdminUserManageService } from './admin-user-manage.service';
import { UsersFilterDto } from './dto/users-filter.dto';

@Controller('admin-user-manage')
export class AdminUserManageController {
	constructor(private readonly adminUserManageService: AdminUserManageService) { }

	@Get()
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getAllUsers(@Query() filter: UsersFilterDto) {
		return this.adminUserManageService.getAllUsers(filter);
	}

	@Get('deleted-users')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getDeletedUsers(
		@Query('page') page: number = 1,
		@Query('limit') limit: number = 10,
		@Query('search') search?: string,
	) {
		return this.adminUserManageService.getDeletedUsers(Number(page), Number(limit), search);
	}

	@Get('stats/overall-pass-rate')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getOverallPassRate() {
		return this.adminUserManageService.getOverallPassRate();
	}

	@Get(':userId')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getUserProfile(@Param('userId') userId: string) {
		return this.adminUserManageService.getUserProfile(userId);
	}

	@Get(':userId/exam-history')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getUserExamHistory(@Param('userId') userId: string) {
		return this.adminUserManageService.getUserExamHistory(userId);
	}

	@Patch('disable-account/:userId')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	disableUserAccount(@Param('userId') userId: string) {
		return this.adminUserManageService.disableUserAccount(userId);
	}

	@Patch('restore-account/:userId')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	restoreUserAccount(@Param('userId') userId: string) {
		return this.adminUserManageService.restoreUserAccount(userId);
	}
}
