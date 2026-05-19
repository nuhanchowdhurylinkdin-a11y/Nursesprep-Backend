import { BadRequestException, Controller, Get, Post, UploadedFile, UseInterceptors, Query, UseGuards, Patch, Param, Body } from '@nestjs/common';
import { QuestionsService } from './questions.service';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path/win32';
import { RolesGuard } from 'src/common/guard/role.guard';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';
import { QuestionsQueryDto } from './dto/question-query.dto';
import { User } from 'src/common/decorator/user.decorator';
import { UpdateQuestionDto } from './dto/update-question.dto';

@Controller('questions') // Defines the base route for this controller
export class QuestionsController {
    constructor(private readonly questionService: QuestionsService) { }


    // Endpoint to upload a CSV file containing questions
    @UseGuards(AuthGuard('jwt-access'), RolesGuard) // Ensures the user is authenticated and has the correct role.
    @Roles(Role.Admin) // Restricts access to users with the Admin role.
    @Post('upload')
    @UseInterceptors(FileInterceptor('file', {
        storage: diskStorage({
            destination: './uploads', // Specifies the directory where uploaded files will be stored
            filename: (req, file, cb) => {
                // Generates a random filename for the uploaded file
                const randomName = Array(32).fill(null).map(() => (Math.round(Math.random() * 16)).toString(16)).join('');
                cb(null, `${randomName}${extname(file.originalname)}`);
            },
        }),
        fileFilter: (req, file, cb) => {
            // Validates that the uploaded file is a CSV file
            if (!file.originalname.match(/\.(csv)$/)) {
                return cb(new BadRequestException('Only CSV files are allowed!'), false);
            }
            cb(null, true);
        },
    }))
    async uploadFile(@UploadedFile() file: Express.Multer.File, @User('sub') id: string) {
        if (!file) throw new BadRequestException('File is required');
        return await this.questionService.addCsvJobToQueue(file.path, id);
    }




    // Endpoint to retrieve all questions with pagination
    @UseGuards(AuthGuard('jwt-access'), RolesGuard) // Ensures the user is authenticated and has the correct role.
    @Roles(Role.Admin) // Restricts access to users with the Admin role.
    @Get('all')
    async getAllQuestions(
        @Query('page') page: number = 1,
        @Query('limit') limit: number = 10,
        @Query('license') license?: string,
        @Query('category') category?: string,
        @Query('topic') topic?: string,
        @Query('difficulty') difficulty?: string,
    ) {
        return await this.questionService.findAllSorted(
            Number(page),
            Number(limit),
            license,
            category,
            topic,
            difficulty
        );
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard) // Ensures the user is authenticated and has the correct role.
    @Roles(Role.Admin, Role.Student) // Allows access to users with either Admin or Student roles.
    @Get('categories-and-topics')
    async getAllCategoriesAndTopics() {
        return await this.questionService.getAllCategoriesAndTopics();
    }


    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get(':id')
    async getQuestionById(@Param('id') id: string) {
        return await this.questionService.findQuestionById(id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Patch(':id')
    async updateQuestion(
        @Param('id') id: string,
        @Body() updateDto: UpdateQuestionDto,
    ) {
        const data = await this.questionService.updateQuestion(id, updateDto);
        return { message: 'Question updated successfully', data };
    }
}