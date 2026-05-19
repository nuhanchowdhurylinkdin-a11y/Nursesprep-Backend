import {
    Body,
    Controller,
    Get,
    Param,
    Patch,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorator/role.decorator';
import { User } from 'src/common/decorator/user.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { PracticeExamQueryDto } from './dto/practice-exam-query.dto';
import { PracticeHistoryQueryDto } from './dto/practice-history-query.dto';
import { PracticeTrendQueryDto } from './dto/practice-trend-query.dto';
import { PerformanceDetailsQueryDto } from './dto/performance-details-query.dto';
import { SavePracticeAnswerDto } from './dto/save-practice-answer.dto';
import { StartPracticeSessionDto } from './dto/start-practice-session.dto';
import { TopicMasteryQueryDto } from './dto/topic-mastery-query.dto';
import { UpdateDailyGoalDto } from './dto/update-daily-goal.dto';
import { UiPracticeHistoryQueryDto } from './dto/ui-practice-history-query.dto';
import { UiPracticeTrendQueryDto } from './dto/ui-practice-trend-query.dto';
import { PracticeService } from './practice.service';

@Controller('practice')
@UseGuards(AuthGuard('jwt-access'), RolesGuard)
@Roles(Role.Admin, Role.Student)
export class PracticeController {
    constructor(private readonly practiceService: PracticeService) { }

    @Get('dashboard')
    async getDashboard(@User('sub') userId: string) {
        return this.practiceService.getDashboard(userId);
    }

    @Get('todays-focus')
    async getTodaysFocus(@User('sub') userId: string) {
        return this.practiceService.getTodaysFocus(userId);
    }

    @Get('performance-details')
    async getPerformanceDetails(
        @User('sub') userId: string,
        @Query() query: PerformanceDetailsQueryDto,
    ) {
        return this.practiceService.getPerformanceDetails(userId, query);
    }

    @Get('performance-details/topics')
    async getTopicMastery(
        @User('sub') userId: string,
        @Query() query: TopicMasteryQueryDto,
    ) {
        return this.practiceService.getTopicMastery(userId, query);
    }

    @Get('daily-progress')
    async getDailyProgress(@User('sub') userId: string) {
        return this.practiceService.getDailyProgress(userId);
    }

    @Get('resume-session')
    async checkResumeSession(@User('sub') userId: string) {
        return this.practiceService.checkResumeSession(userId);
    }

    @Get('resume-session/:id')
    async getResumeSessionData(@User('sub') userId: string, @Param('id') id: string) {
        return this.practiceService.getResumeSessionData(userId, id);
    }

    @Patch('daily-goal')
    async updateDailyGoal(
        @User('sub') userId: string,
        @Body() dto: UpdateDailyGoalDto,
    ) {
        return this.practiceService.updateDailyGoal(userId, dto);
    }

    @Get('setup')
    async getSetup(@User('sub') userId: string) {
        return this.practiceService.getSetupData(userId);
    }

    @Get('topics')
    async getTopics(
        @User('sub') userId: string,
        @Query('category_id') categoryId?: string,
    ) {
        return this.practiceService.getTopics(userId, categoryId);
    }

    @Get('exams')
    async getAvailableExams(
        @User('sub') userId: string,
        @Query() query: PracticeExamQueryDto,
    ) {
        return this.practiceService.getAvailableExams(userId, query);
    }

    @Post('sessions')
    async startSession(
        @User('sub') userId: string,
        @Body() dto: StartPracticeSessionDto,
    ) {
        return this.practiceService.startSession(userId, dto);
    }

    @Get('sessions/:id')
    async getSession(@User('sub') userId: string, @Param('id') id: string) {
        return this.practiceService.getSession(userId, id);
    }

    @Patch('sessions/:id/questions/:sessionQuestionId')
    async saveAnswer(
        @User('sub') userId: string,
        @Param('id') id: string,
        @Param('sessionQuestionId') sessionQuestionId: string,
        @Body() dto: SavePracticeAnswerDto,
    ) {
        return this.practiceService.saveAnswer(userId, id, sessionQuestionId, dto);
    }

    @Post('sessions/:id/submit')
    async submitSession(@User('sub') userId: string, @Param('id') id: string) {
        return this.practiceService.submitSession(userId, id);
    }

    @Get('sessions/:id/report')
    async getReport(@User('sub') userId: string, @Param('id') id: string) {
        return this.practiceService.getSessionReport(userId, id);
    }

    @Get('ui/comprehensive-report/:id')
    async getUiComprehensiveReport(@User('sub') userId: string, @Param('id') id: string) {
        return this.practiceService.getUiComprehensiveReport(userId, id);
    }

    @Get('sessions/:id/questions/:sessionQuestionId/review')
    async getQuestionReview(
        @User('sub') userId: string,
        @Param('id') id: string,
        @Param('sessionQuestionId') sessionQuestionId: string,
    ) {
        return this.practiceService.getQuestionReview(userId, id, sessionQuestionId);
    }

    @Get('history')
    async getHistory(
        @User('sub') userId: string,
        @Query() query: PracticeHistoryQueryDto,
    ) {
        return this.practiceService.getHistory(userId, query);
    }

    @Get('exam-summary')
    async getExamSummary(@User('sub') userId: string) {
        return this.practiceService.getExamModeSummary(userId);
    }

    

    @Get('ui/exam-history')
    async getUiExamHistory(
        @User('sub') userId: string,
        @Query() query: UiPracticeHistoryQueryDto,
    ) {
        return this.practiceService.getUiExamHistory(userId, query);
    }

    @Get('trends')
    async getTrends(
        @User('sub') userId: string,
        @Query() query: PracticeTrendQueryDto,
    ) {
        return this.practiceService.getTrends(userId, query);
    }

    @Get('trends/exam')
    async getExamTrends(
        @User('sub') userId: string,
        @Query() query: PracticeTrendQueryDto,
    ) {
        return this.practiceService.getExamTrends(userId, query);
    }

    @Get('ui/progress-trends')
    async getUiProgressTrends(
        @User('sub') userId: string,
        @Query() query: UiPracticeTrendQueryDto,
    ) {
        return this.practiceService.getUiProgressTrends(userId, query);
    }
}
