import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { CreateExamDto } from './dto/create.exam.dto';
import { ExamService } from './exam.service';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from 'src/common/guard/role.guard';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';


@Controller('exam')
export class ExamController {

    constructor(
        private readonly examService: ExamService
    ) { }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard) // Ensures the user is authenticated and has the correct role.
    @Roles(Role.Admin) // Restricts access to users with the Admin role.
    @Post('create')
    async createExam(@Body() dto: CreateExamDto) {
        return this.examService.createExam(dto);
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('all')
    async getAllExams(
        @Query('page') page: number = 1,
        @Query('limit') limit: number = 10,
        @Query('licenseType') licenseType?: string,
        @Query('category') category?: string, // Category ID
        @Query('topic') topic?: string,       // Topic ID
        @Query('difficulty') difficulty?: string, // Difficulty ID
    ) {
        return await this.examService.findAllExams(
            Number(page),
            Number(limit),
            licenseType,
            category,
            topic,
            difficulty
        );
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get(':id')
    async getExamById(@Param('id') id: string) {
        return this.examService.findExamById(id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Patch(':id/details')
    async updateDetails(@Param('id') id: string, @Body() dto: Partial<CreateExamDto>) {
        return this.examService.updateExamDetails(id, dto);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Post(':id/questions/add')
    async addQuestions(@Param('id') id: string, @Body('questionIds') ids: string[]) {
        return this.examService.addQuestionsToExam(id, ids);
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Delete(':id/questions/remove')
    async removeQuestions(@Param('id') id: string, @Body('questionIds') ids: string[]) {
        return this.examService.removeQuestionsFromExam(id, ids);
    }
}
