import {
    BadRequestException,
    Body,
    Controller,
    Get,
    Param,
    Patch,
    Post,
    Query,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Roles } from 'src/common/decorator/role.decorator';
import { User } from 'src/common/decorator/user.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { CreateLibraryMaterialDto } from './dto/create-library-material.dto';
import { LibraryCategoryMaterialsQueryDto } from './dto/library-category-materials-query.dto';
import { LibraryQueryDto } from './dto/library-query.dto';
import { LibrarySavedMaterialsQueryDto } from './dto/library-saved-materials-query.dto';
import { LibraryUserSearchQueryDto } from './dto/library-user-search-query.dto';
import { UpdateLibraryMaterialDto } from './dto/update-library-material.dto';
import { UpdateLibraryStatusDto } from './dto/update-library-status.dto';
import { LibraryEventType } from './entity/library-event.entity';
import { LibraryService } from './library.service';

const pdfUploadInterceptor = FileInterceptor('file', {
    storage: memoryStorage(),
    limits: {
        fileSize: 50 * 1024 * 1024,
    },
    fileFilter: (req, file, cb) => {
        const isPdfMime = file.mimetype === 'application/pdf';
        const isPdfExtension = file.originalname.toLowerCase().endsWith('.pdf');

        if (!isPdfMime && !isPdfExtension) {
            return cb(new BadRequestException('Only PDF files are allowed'), false);
        }

        cb(null, true);
    },
});

@Controller('library')
export class LibraryController {
    constructor(private readonly libraryService: LibraryService) { }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Post('upload')
    @UseInterceptors(pdfUploadInterceptor)
    async uploadMaterial(
        @UploadedFile() file: Express.Multer.File,
        @Body() dto: CreateLibraryMaterialDto,
        @User('sub') userId: string,
    ) {
        return this.libraryService.createMaterial(dto, file, userId);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get()
    async getLibrary(@Query() query: LibraryQueryDto) {
        return this.libraryService.listMaterials(query);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('categories-and-topics')
    async getCategoriesAndTopics() {
        return this.libraryService.getCategoriesAndTopics();
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('user/home')
    async getUserHome(@User('sub') userId: string) {
        return this.libraryService.getUserLibraryHome(userId);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('user/categories/:categoryId/materials')
    async getUserCategoryMaterials(
        @User('sub') userId: string,
        @Param('categoryId') categoryId: string,
        @Query() query: LibraryCategoryMaterialsQueryDto,
    ) {
        return this.libraryService.getUserCategoryMaterials(userId, categoryId, query);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('user/materials/:id')
    async getUserMaterialDetail(@User('sub') userId: string, @Param('id') id: string) {
        return this.libraryService.getUserMaterialDetail(userId, id);
    }

    

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('user/saved-materials')
    async getSavedMaterials(
        @User('sub') userId: string,
        @Query() query: LibrarySavedMaterialsQueryDto,
    ) {
        return this.libraryService.getSavedMaterials(userId, query);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Post('user/materials/:id/bookmark')
    async bookmarkMaterial(@User('sub') userId: string, @Param('id') id: string) {
        return this.libraryService.bookmarkMaterial(userId, id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Patch('user/materials/:id/bookmark/remove')
    async removeBookmark(@User('sub') userId: string, @Param('id') id: string) {
        return this.libraryService.removeBookmark(userId, id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Patch('user/materials/:id/complete')
    async markMaterialAsComplete(@User('sub') userId: string, @Param('id') id: string) {
        return this.libraryService.markMaterialAsComplete(userId, id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get('user/search')
    async searchLibrary(
        @User('sub') userId: string,
        @Query() query: LibraryUserSearchQueryDto,
    ) {
        return this.libraryService.searchUserLibrary(userId, query);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Patch('user/search/history/clear')
    async clearSearchHistory(@User('sub') userId: string) {
        return this.libraryService.clearSearchHistory(userId);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Get('analytics/overview')
    async getOverview() {
        return this.libraryService.getAnalyticsOverview();
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get(':id')
    async getMaterialById(@Param('id') id: string) {
        return this.libraryService.getMaterialById(id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Patch(':id')
    async updateMaterial(@Param('id') id: string, @Body() dto: UpdateLibraryMaterialDto) {
        return this.libraryService.updateMaterial(id, dto);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Patch(':id/status')
    async updateStatus(@Param('id') id: string, @Body() dto: UpdateLibraryStatusDto) {
        return this.libraryService.updateMaterialStatus(id, dto);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Post(':id/replace')
    @UseInterceptors(pdfUploadInterceptor)
    async replaceVersion(
        @Param('id') id: string,
        @UploadedFile() file: Express.Multer.File,
        @User('sub') userId: string,
    ) {
        return this.libraryService.replaceMaterialVersion(id, file, userId);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Get(':id/versions')
    async getVersions(@Param('id') id: string) {
        return this.libraryService.getMaterialVersions(id);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin)
    @Post(':id/versions/:versionId/restore')
    async restoreVersion(@Param('id') id: string, @Param('versionId') versionId: string) {
        return this.libraryService.restoreVersion(id, versionId);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Post(':id/view')
    async trackView(@Param('id') id: string, @User('sub') userId: string) {
        return this.libraryService.trackEvent(id, userId, LibraryEventType.VIEW);
    }

    @UseGuards(AuthGuard('jwt-access'), RolesGuard)
    @Roles(Role.Admin, Role.Student)
    @Post(':id/download')
    async trackDownload(@Param('id') id: string, @User('sub') userId: string) {
        return this.libraryService.trackEvent(id, userId, LibraryEventType.DOWNLOAD);
    }
}
