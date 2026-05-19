import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { StudentPerformanceService } from './student-performance.service';

@Controller('admin-report/student-performance')
export class StudentPerformanceController {
	constructor(private readonly studentPerformanceService: StudentPerformanceService) {}

	@Get('stats')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getStats(@Query('timeRange') timeRange: string = 'all') {
		return await this.studentPerformanceService.getStats(timeRange);
	}

	@Get('success-overview')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getSuccessOverview(@Query('timeRange') timeRange: string = 'all') {
		return await this.studentPerformanceService.getSuccessOverview(timeRange);
	}

	@Get('category-weakness')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getCategoryWeakness(@Query('timeRange') timeRange: string = 'all') {
		return await this.studentPerformanceService.getCategoryWeakness(timeRange);
	}

	@Get('recent')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getRecentStudentPerformance(@Query('timeRange') timeRange: string = 'all') {
		return await this.studentPerformanceService.getRecentStudentPerformance(timeRange);
	}
}
