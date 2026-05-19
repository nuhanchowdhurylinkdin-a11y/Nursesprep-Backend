import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { QuestionPerformanceService } from './question-performance.service';
import { QuestionPerformanceQueryDto } from './dto/question-performance-query.dto';

@Controller('admin-report/question-performance')
export class QuestionPerformanceController {
	constructor(private readonly questionPerformanceService: QuestionPerformanceService) {}

	@Get('stats')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getStats(@Query() query: QuestionPerformanceQueryDto) {
		return await this.questionPerformanceService.getStats(query);
	}

	@Get('engagement-graph')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getEngagementGraph(@Query() query: QuestionPerformanceQueryDto) {
		return await this.questionPerformanceService.getEngagementGraph(query);
	}

	@Get('hardest')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getHardestQuestions(@Query() query: QuestionPerformanceQueryDto) {
		return await this.questionPerformanceService.getHardestQuestions(query);
	}

	@Get('easiest')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	async getEasiestQuestions(@Query() query: QuestionPerformanceQueryDto) {
		return await this.questionPerformanceService.getEasiestQuestions(query);
	}
}
