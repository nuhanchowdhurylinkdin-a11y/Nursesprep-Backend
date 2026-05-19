import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { v2 as cloudinary } from 'cloudinary';
import { PDFParse } from 'pdf-parse';
import * as streamifier from 'streamifier';
import { LicenseType } from 'src/common/enums/license-type.enum';
import { Category } from 'src/questions/entity/category.entity';
import { Topic } from 'src/questions/entity/topic.entity';
import { Users } from 'src/users/entities/users.entity';
import { Repository } from 'typeorm';
import { CreateLibraryMaterialDto } from './dto/create-library-material.dto';
import { LibraryCategoryMaterialsQueryDto } from './dto/library-category-materials-query.dto';
import { LibraryQueryDto } from './dto/library-query.dto';
import { LibrarySavedMaterialsQueryDto } from './dto/library-saved-materials-query.dto';
import { LibraryUserSearchQueryDto } from './dto/library-user-search-query.dto';
import { UpdateLibraryMaterialDto } from './dto/update-library-material.dto';
import { UpdateLibraryStatusDto } from './dto/update-library-status.dto';
import { LibraryBookmark } from './entity/library-bookmark.entity';
import { LibraryEvent, LibraryEventType } from './entity/library-event.entity';
import { LibraryMaterial } from './entity/library-material.entity';
import { LibrarySearchHistory } from './entity/library-search-history.entity';
import { LibraryVersion } from './entity/library-version.entity';

@Injectable()
export class LibraryService {
    constructor(
        @InjectRepository(LibraryMaterial)
        private readonly materialRepository: Repository<LibraryMaterial>,
        @InjectRepository(LibraryVersion)
        private readonly versionRepository: Repository<LibraryVersion>,
        @InjectRepository(LibraryEvent)
        private readonly eventRepository: Repository<LibraryEvent>,
        @InjectRepository(LibraryBookmark)
        private readonly bookmarkRepository: Repository<LibraryBookmark>,
        @InjectRepository(LibrarySearchHistory)
        private readonly searchHistoryRepository: Repository<LibrarySearchHistory>,
        @InjectRepository(Category)
        private readonly categoryRepository: Repository<Category>,
        @InjectRepository(Topic)
        private readonly topicRepository: Repository<Topic>,
        @InjectRepository(Users)
        private readonly usersRepository: Repository<Users>,
    ) { }

    private async uploadPdfToCloudinary(file: Express.Multer.File): Promise<any> {
        return new Promise((resolve, reject) => {
            const upload = cloudinary.uploader.upload_stream(
                {
                    folder: 'study_library',
                    resource_type: 'raw',
                    use_filename: true,
                    unique_filename: true,
                },
                (error, result) => {
                    if (error) return reject(error);
                    resolve(result);
                },
            );

            streamifier.createReadStream(file.buffer).pipe(upload);
        });
    }

    private async getPageCount(file: Express.Multer.File): Promise<number | null> {
        try {
            const parser = new PDFParse({ data: file.buffer });
            const info = await parser.getInfo();
            await parser.destroy();
            return info.total || null;
        } catch {
            return null;
        }
    }

    private async getCategoryAndTopic(categoryId: string, topicId: string) {
        const [category, topic] = await Promise.all([
            this.categoryRepository.findOne({ where: { id: categoryId } }),
            this.topicRepository.findOne({ where: { id: topicId } }),
        ]);

        if (!category) throw new NotFoundException('Category not found');
        if (!topic) throw new NotFoundException('Topic not found');

        return { category, topic };
    }

    private estimateReadMinutes(pageCount?: number | null): number {
        if (!pageCount || pageCount <= 0) return 8;
        return Math.max(5, Math.round(pageCount * 1.5));
    }

    private getUserLicenseType(user: Users): LicenseType | undefined {
        const licenseName = user.license_type?.license_name;
        if (!licenseName) return undefined;

        const normalized = licenseName.trim().toUpperCase();
        return Object.values(LicenseType).includes(normalized as LicenseType)
            ? (normalized as LicenseType)
            : undefined;
    }

    private applyUserMaterialFilter<T extends { andWhere: Function }>(query: T, user: Users) {
        query.andWhere('material.status = :status', { status: true });
        const userLicenseType = this.getUserLicenseType(user);
        if (userLicenseType) {
            query.andWhere('material.license_type = :licenseType', {
                licenseType: userLicenseType,
            });
        }
        return query;
    }

    private async getUserBookmarkSet(userId: string) {
        const rows = await this.bookmarkRepository
            .createQueryBuilder('bookmark')
            .select('bookmark.material_id', 'material_id')
            .where('bookmark.user_id = :userId', { userId })
            .getRawMany();

        return new Set(rows.map((row) => String(row.material_id)));
    }

    private async getUserViewedSet(userId: string) {
        const rows = await this.eventRepository
            .createQueryBuilder('event')
            .select('DISTINCT event.material_id', 'material_id')
            .where('event.user_id = :userId', { userId })
            .andWhere('event.event_type = :eventType', { eventType: LibraryEventType.VIEW })
            .getRawMany();

        return new Set(rows.map((row) => String(row.material_id)));
    }

    private async getUserCompletedSet(userId: string) {
        const rows = await this.eventRepository
            .createQueryBuilder('event')
            .select('DISTINCT event.material_id', 'material_id')
            .where('event.user_id = :userId', { userId })
            .andWhere('event.event_type = :eventType', { eventType: LibraryEventType.COMPLETE })
            .getRawMany();

        return new Set(rows.map((row) => String(row.material_id)));
    }

    private mapMaterialCard(
        material: LibraryMaterial,
        options: { isSaved: boolean; hasViewed: boolean; isCompleted: boolean },
    ) {
        const pageCount = material.current_version?.page_count || null;
        const fileName = material.current_version?.file_name || null;
        const itemType = pageCount && pageCount <= 15 ? 'topic' : 'guide';

        return {
            id: material.id,
            title: material.title,
            description: material.description || '',
            item_type: itemType,
            badge_label: itemType === 'topic' ? 'Topic' : 'Guide',
            category: material.category
                ? {
                    id: material.category.id,
                    name: material.category.category_name,
                }
                : null,
            topic: material.topic
                ? {
                    id: material.topic.id,
                    name: material.topic.topic_name,
                }
                : null,
            file_name: fileName,
            file_url: material.current_version?.file_url || null,
            page_count: pageCount,
            estimated_read_minutes: this.estimateReadMinutes(pageCount),
            is_saved: options.isSaved,
            has_viewed: options.hasViewed,
            is_completed: options.isCompleted,
            user_state: options.isCompleted
                ? 'completed'
                : options.isSaved
                    ? 'saved'
                    : options.hasViewed
                        ? 'in_progress'
                        : 'unread',
            progress_percentage: options.isCompleted ? 100 : null,
            thumbnail_url: null,
            updated_at: material.updated_at,
        };
    }

    private async findUserMaterialOrFail(userId: string, materialId: string) {
        const user = await this.usersRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User not found');

        const material = await this.materialRepository.findOne({
            where: { id: materialId, status: true },
            relations: ['category', 'topic', 'current_version'],
        });

        if (!material) throw new NotFoundException('Library material not found');
        if (user.license_type && material.license_type !== (user.license_type.license_name as unknown as LicenseType)) {
            throw new NotFoundException('Library material not found');
        }

        return { user, material };
    }

    private async saveSearchHistory(userId: string, queryText?: string) {
        const trimmed = queryText?.trim();
        if (!trimmed) return;

        const existing = await this.searchHistoryRepository.findOne({
            where: { user: { id: userId }, query: trimmed },
            relations: ['user'],
        });

        if (existing) {
            await this.searchHistoryRepository.remove(existing);
        }

        await this.searchHistoryRepository.save(
            this.searchHistoryRepository.create({
                user: { id: userId } as Users,
                query: trimmed,
            }),
        );

        const allHistory = await this.searchHistoryRepository.find({
            where: { user: { id: userId } },
            order: { updated_at: 'DESC' },
        });

        if (allHistory.length > 8) {
            await this.searchHistoryRepository.remove(allHistory.slice(8));
        }
    }

    private async getRecentSearches(userId: string) {
        const history = await this.searchHistoryRepository.find({
            where: { user: { id: userId } },
            order: { updated_at: 'DESC' },
            take: 8,
        });

        return history.map((item) => ({
            id: item.id,
            query: item.query,
            updated_at: item.updated_at,
        }));
    }

    async getUserLibraryHome(userId: string) {
        console.log(`Fetching library home for user ${userId}`);
        try {
            const user = await this.usersRepository.findOne({ where: { id: userId } });
            if (!user) throw new NotFoundException('User not found');

            const bookmarkSet = await this.getUserBookmarkSet(userId);
            const viewedSet = await this.getUserViewedSet(userId);
            const completedSet = await this.getUserCompletedSet(userId);

            const categoryRows = await this.applyUserMaterialFilter(
                this.materialRepository
                    .createQueryBuilder('material')
                    .leftJoin('material.category', 'category')
                    .select('category.id', 'category_id')
                    .addSelect('category.category_name', 'category_name')
                    .addSelect('COUNT(material.id)', 'total_materials')
                    .groupBy('category.id')
                    .addGroupBy('category.category_name')
                    .orderBy('category.category_name', 'ASC'),
                user,
            ).getRawMany();

            const featuredMaterials = await this.applyUserMaterialFilter(
                this.materialRepository
                    .createQueryBuilder('material')
                    .leftJoinAndSelect('material.category', 'category')
                    .leftJoinAndSelect('material.topic', 'topic')
                    .leftJoinAndSelect('material.current_version', 'currentVersion')
                    .orderBy('material.updated_at', 'DESC')
                    .take(6),
                user,
            ).getMany();

            return {
                saved_topics: {
                    total_bookmarked: bookmarkSet.size,
                },
                medical_categories: categoryRows.map((row) => ({
                    id: row.category_id,
                    name: row.category_name,
                    total_materials: Number(row.total_materials || 0),
                })),
                study_guides: featuredMaterials.map((material) =>
                    this.mapMaterialCard(material, {
                        isSaved: bookmarkSet.has(material.id),
                        hasViewed: viewedSet.has(material.id),
                        isCompleted: completedSet.has(material.id),
                    }),
                ),
            };
        } catch (error) {
            console.error(`Failed to fetch library home for user ${userId}`, error);
            throw error;
        }
    }

    async getUserCategoryMaterials(
        userId: string,
        categoryId: string,
        query: LibraryCategoryMaterialsQueryDto,
    ) {
        const user = await this.usersRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User not found');

        const category = await this.categoryRepository.findOne({ where: { id: categoryId } });
        if (!category) throw new NotFoundException('Category not found');

        const materials = await this.applyUserMaterialFilter(
            this.materialRepository
                .createQueryBuilder('material')
                .leftJoinAndSelect('material.category', 'category')
                .leftJoinAndSelect('material.topic', 'topic')
                .leftJoinAndSelect('material.current_version', 'currentVersion')
                .where('category.id = :categoryId', { categoryId })
                .orderBy('material.updated_at', 'DESC'),
            user,
        ).getMany();

        const bookmarkSet = await this.getUserBookmarkSet(userId);
        const viewedSet = await this.getUserViewedSet(userId);
        const completedSet = await this.getUserCompletedSet(userId);
        const searchText = query.search?.trim().toLowerCase();

        const filtered = materials.filter((material) => {
            const isSaved = bookmarkSet.has(material.id);
            const hasViewed = viewedSet.has(material.id);
            const isCompleted = completedSet.has(material.id);

            const matchesTab = query.tab === 'saved'
                ? isSaved
                : query.tab === 'in_progress'
                    ? hasViewed && !isCompleted
                    : query.tab === 'unread'
                        ? !hasViewed && !isCompleted
                        : true;

            const matchesSearch = searchText
                ? [
                    material.title,
                    material.description || '',
                    material.topic?.topic_name || '',
                ].some((value) => value.toLowerCase().includes(searchText))
                : true;

            return matchesTab && matchesSearch;
        });

        const page = query.page || 1;
        const limit = query.limit || 10;
        const startIndex = (page - 1) * limit;

        return {
            category: {
                id: category.id,
                name: category.category_name,
            },
            tabs: {
                default: query.tab || 'all',
                all: { count: materials.length },
                saved: { count: materials.filter((item) => bookmarkSet.has(item.id)).length },
                in_progress: {
                    count: materials.filter(
                        (item) => viewedSet.has(item.id) && !completedSet.has(item.id),
                    ).length,
                },
                unread: {
                    count: materials.filter(
                        (item) => !viewedSet.has(item.id) && !completedSet.has(item.id),
                    ).length,
                },
            },
            data: filtered.slice(startIndex, startIndex + limit).map((material) =>
                this.mapMaterialCard(material, {
                    isSaved: bookmarkSet.has(material.id),
                    hasViewed: viewedSet.has(material.id),
                    isCompleted: completedSet.has(material.id),
                }),
            ),
            meta: {
                total: filtered.length,
                page,
                limit,
                last_page: Math.ceil(filtered.length / limit),
                has_next_page: page < Math.ceil(filtered.length / limit),
                has_prev_page: page > 1,
            },
        };
    }

    async getUserMaterialDetail(userId: string, materialId: string) {
        const { material } = await this.findUserMaterialOrFail(userId, materialId);
        const [bookmarkSet, viewedSet, completedSet] = await Promise.all([
            this.getUserBookmarkSet(userId),
            this.getUserViewedSet(userId),
            this.getUserCompletedSet(userId),
        ]);
        const isCompleted = completedSet.has(material.id);

        return {
            id: material.id,
            title: material.title,
            description: material.description || '',
            category: material.category
                ? { id: material.category.id, name: material.category.category_name }
                : null,
            topic: material.topic
                ? { id: material.topic.id, name: material.topic.topic_name }
                : null,
            is_saved: bookmarkSet.has(material.id),
            has_viewed: viewedSet.has(material.id),
            is_completed: isCompleted,
            reading_progress: {
                status: isCompleted ? 'completed' : viewedSet.has(material.id) ? 'in_progress' : 'not_started',
                progress_percentage: isCompleted ? 100 : null,
            },
            resource: {
                file_url: material.current_version?.file_url || null,
                file_name: material.current_version?.file_name || null,
                page_count: material.current_version?.page_count || null,
                estimated_read_minutes: this.estimateReadMinutes(material.current_version?.page_count),
            },
            content: {
                body: material.description || '',
                sections: [],
                clinical_pearls: [],
            },
            actions: {
                bookmark_supported: true,
                mark_as_complete_supported: true,
                download_supported: true,
            },
        };
    }

    async markMaterialAsComplete(userId: string, materialId: string) {
        const { user, material } = await this.findUserMaterialOrFail(userId, materialId);

        const existingComplete = await this.eventRepository.findOne({
            where: {
                user: { id: userId },
                material: { id: materialId },
                event_type: LibraryEventType.COMPLETE,
            },
        });

        if (!existingComplete) {
            await this.eventRepository.save(
                this.eventRepository.create({
                    material,
                    user,
                    event_type: LibraryEventType.COMPLETE,
                }),
            );
        }

        return {
            message: 'Material marked as complete',
            data: {
                material_id: material.id,
                reading_progress: {
                    status: 'completed',
                    progress_percentage: 100,
                },
            },
        };
    }

    async bookmarkMaterial(userId: string, materialId: string) {
        const { user, material } = await this.findUserMaterialOrFail(userId, materialId);

        const existing = await this.bookmarkRepository.findOne({
            where: { user: { id: userId }, material: { id: materialId } },
        });

        if (!existing) {
            await this.bookmarkRepository.save(
                this.bookmarkRepository.create({ user, material }),
            );
        }

        return {
            message: 'Material bookmarked successfully',
            data: {
                material_id: material.id,
                is_saved: true,
            },
        };
    }

    async removeBookmark(userId: string, materialId: string) {
        const bookmark = await this.bookmarkRepository.findOne({
            where: { user: { id: userId }, material: { id: materialId } },
        });

        if (bookmark) {
            await this.bookmarkRepository.remove(bookmark);
        }

        return {
            message: 'Bookmark removed successfully',
            data: {
                material_id: materialId,
                is_saved: false,
            },
        };
    }

    async getSavedMaterials(userId: string, query: LibrarySavedMaterialsQueryDto) {
        const user = await this.usersRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User not found');

        const bookmarks = await this.bookmarkRepository.find({
            where: { user: { id: userId } },
            relations: [
                'material',
                'material.category',
                'material.topic',
                'material.current_version',
            ],
            order: { created_at: 'DESC' },
        });

        const searchText = query.search?.trim().toLowerCase();
        const filteredMaterials = bookmarks
            .map((bookmark) => bookmark.material)
            .filter((material) => material.status)
            .filter((material) => !user.license_type || material.license_type === (user.license_type.license_name as unknown as LicenseType))
            .filter((material) => !query.category_id || material.category?.id === query.category_id)
            .filter((material) => {
                if (!searchText) return true;
                return [material.title, material.description || '', material.topic?.topic_name || '']
                    .some((value) => value.toLowerCase().includes(searchText));
            });

        const page = query.page || 1;
        const limit = query.limit || 10;
        const startIndex = (page - 1) * limit;
        const [viewedSet, completedSet] = await Promise.all([
            this.getUserViewedSet(userId),
            this.getUserCompletedSet(userId),
        ]);

        const categories = Array.from(
            new Map(
                filteredMaterials
                    .filter((item) => item.category)
                    .map((item) => [item.category!.id, item.category]),
            ).values(),
        ).map((category) => ({
            id: category.id,
            name: category.category_name,
        }));

        return {
            filters: {
                categories,
            },
            data: filteredMaterials.slice(startIndex, startIndex + limit).map((material) =>
                this.mapMaterialCard(material, {
                    isSaved: true,
                    hasViewed: viewedSet.has(material.id),
                    isCompleted: completedSet.has(material.id),
                }),
            ),
            meta: {
                total: filteredMaterials.length,
                page,
                limit,
                last_page: Math.ceil(filteredMaterials.length / limit),
                has_next_page: page < Math.ceil(filteredMaterials.length / limit),
                has_prev_page: page > 1,
            },
        };
    }

    async searchUserLibrary(userId: string, query: LibraryUserSearchQueryDto) {
        const user = await this.usersRepository.findOne({ where: { id: userId } });
        if (!user) throw new NotFoundException('User not found');

        const searchText = query.query?.trim() || '';
        if (searchText) {
            await this.saveSearchHistory(userId, searchText);
        }

        const bookmarkSet = await this.getUserBookmarkSet(userId);
        const viewedSet = await this.getUserViewedSet(userId);
        const completedSet = await this.getUserCompletedSet(userId);
        const recent_searches = await this.getRecentSearches(userId);

        const trending_topics = await this.materialRepository
            .createQueryBuilder('material')
            .leftJoin('material.topic', 'topic')
            .leftJoin('material.events', 'events', 'events.event_type = :eventType', {
                eventType: LibraryEventType.VIEW,
            })
            .select('topic.id', 'topic_id')
            .addSelect('topic.topic_name', 'topic_name')
            .addSelect('COUNT(events.id)', 'total_views')
            .addSelect('COUNT(material.id)', 'total_materials')
            .where('material.status = :status', { status: true })
            .andWhere(user.license_type ? 'material.license_type = :licenseType' : '1=1', {
                licenseType: user.license_type?.license_name,
            })
            .groupBy('topic.id')
            .addGroupBy('topic.topic_name')
            .orderBy('total_views', 'DESC')
            .addOrderBy('total_materials', 'DESC')
            .limit(5)
            .getRawMany();

        const page = query.page || 1;
        const limit = query.limit || 10;
        const skip = (page - 1) * limit;

        const materialQuery = this.applyUserMaterialFilter(
            this.materialRepository
                .createQueryBuilder('material')
                .leftJoinAndSelect('material.category', 'category')
                .leftJoinAndSelect('material.topic', 'topic')
                .leftJoinAndSelect('material.current_version', 'currentVersion'),
            user,
        );

        if (searchText) {
            materialQuery.andWhere(
                '(material.title LIKE :search OR material.description LIKE :search OR topic.topic_name LIKE :search)',
                { search: `%${searchText}%` },
            );
        }

        const [materials, total] = await materialQuery
            .orderBy('material.updated_at', 'DESC')
            .skip(skip)
            .take(limit)
            .getManyAndCount();

        return {
            data: {
                query: searchText,
                recent_searches,
                trending_topics: trending_topics.map((topic) => ({
                    topic_id: topic.topic_id,
                    title: topic.topic_name,
                    subtitle: `Explore ${Number(topic.total_materials || 0)} study materials`,
                })),
                materials: materials.map((material) =>
                    this.mapMaterialCard(material, {
                        isSaved: bookmarkSet.has(material.id),
                        hasViewed: viewedSet.has(material.id),
                        isCompleted: completedSet.has(material.id),
                    }),
                ),
            },
            meta: {
                total,
                page,
                limit,
                last_page: Math.ceil(total / limit),
                has_next_page: page < Math.ceil(total / limit),
                has_prev_page: page > 1,
            },
        };
    }

    async clearSearchHistory(userId: string) {
        const history = await this.searchHistoryRepository.find({
            where: { user: { id: userId } },
        });

        if (history.length > 0) {
            await this.searchHistoryRepository.remove(history);
        }

        return {
            message: 'Search history cleared successfully',
            data: {
                cleared: true,
            },
        };
    }

    async createMaterial(
        dto: CreateLibraryMaterialDto,
        file: Express.Multer.File,
        userId: string,
    ) {
        if (!file) throw new BadRequestException('PDF file is required');

        const [user, relationData, uploadResult, pageCount] = await Promise.all([
            this.usersRepository.findOne({ where: { id: userId } }),
            this.getCategoryAndTopic(dto.category_id, dto.topic_id),
            this.uploadPdfToCloudinary(file),
            this.getPageCount(file),
        ]);

        const material = await this.materialRepository.save(
            this.materialRepository.create({
                title: dto.title,
                description: dto.description,
                license_type: dto.license_type,
                category: relationData.category,
                topic: relationData.topic,
                status: true,
                created_by: user || undefined,
            }),
        );

        const version = await this.versionRepository.save(
            this.versionRepository.create({
                material,
                version_no: 1,
                file_name: file.originalname,
                file_url: uploadResult.secure_url,
                cloudinary_public_id: uploadResult.public_id,
                file_size_bytes: String(file.size),
                page_count: pageCount || undefined,
                is_active_version: true,
                uploaded_by: user || undefined,
            }),
        );

        material.current_version = version;
        await this.materialRepository.save(material);

        return this.getMaterialById(material.id);
    }

    async listMaterials(query: LibraryQueryDto) {
        const page = query.page || 1;
        const limit = query.limit || 10;
        const skip = (page - 1) * limit;

        const qb = this.materialRepository
            .createQueryBuilder('material')
            .leftJoinAndSelect('material.category', 'category')
            .leftJoinAndSelect('material.topic', 'topic')
            .leftJoinAndSelect('material.current_version', 'currentVersion')
            .leftJoinAndSelect('material.created_by', 'createdBy')
            .addSelect((subQuery) => {
                return subQuery
                    .select('COUNT(event.id)', 'count')
                    .from(LibraryEvent, 'event')
                    .where('event.material_id = material.id')
                    .andWhere('event.event_type = :viewType', {
                        viewType: LibraryEventType.VIEW,
                    });
            }, 'view_count');

        if (query.search) {
            qb.andWhere('material.title LIKE :search', {
                search: `%${query.search}%`,
            });
        }

        if (query.license_type) {
            qb.andWhere('material.license_type = :licenseType', {
                licenseType: query.license_type,
            });
        }

        if (query.category_id) {
            qb.andWhere('category.id = :categoryId', { categoryId: query.category_id });
        }

        if (query.topic_id) {
            qb.andWhere('topic.id = :topicId', { topicId: query.topic_id });
        }

        if (typeof query.status === 'boolean') {
            qb.andWhere('material.status = :status', { status: query.status });
        }

        if (query.sort_by === 'title') {
            qb.orderBy('material.title', query.sort_order || 'DESC');
        } else if (query.sort_by === 'views') {
            qb.orderBy('view_count', query.sort_order || 'DESC');
        } else {
            qb.orderBy('material.created_at', query.sort_order || 'DESC');
        }

        const total = await qb.getCount();
        const { raw, entities } = await qb.skip(skip).take(limit).getRawAndEntities();

        const data = entities.map((item, index) => ({
            ...item,
            total_views: Number(raw[index]?.view_count || 0),
        }));

        return {
            data,
            meta: {
                total,
                page,
                limit,
                last_page: Math.ceil(total / limit),
                has_next_page: page < Math.ceil(total / limit),
                has_prev_page: page > 1,
            },
        };
    }

    async getMaterialById(id: string) {
        const material = await this.materialRepository.findOne({
            where: { id },
            relations: [
                'category',
                'topic',
                'current_version',
                'versions',
                'versions.uploaded_by',
                'created_by',
            ],
        });

        if (!material) throw new NotFoundException('Library material not found');

        const versions = [...(material.versions || [])].sort(
            (a, b) => b.version_no - a.version_no,
        );

        const [totalDownloads, totalViews, topInterestedUsers] = await Promise.all([
            this.eventRepository.count({
                where: {
                    material: { id },
                    event_type: LibraryEventType.DOWNLOAD,
                },
            }),
            this.eventRepository.count({
                where: {
                    material: { id },
                    event_type: LibraryEventType.VIEW,
                },
            }),
            this.eventRepository
                .createQueryBuilder('event')
                .leftJoin('event.user', 'user')
                .select('user.id', 'user_id')
                .addSelect('user.fullName', 'full_name')
                .addSelect('COUNT(event.id)', 'downloads')
                .where('event.material_id = :id', { id })
                .andWhere('event.event_type = :eventType', {
                    eventType: LibraryEventType.DOWNLOAD,
                })
                .groupBy('user.id')
                .addGroupBy('user.fullName')
                .orderBy('downloads', 'DESC')
                .limit(5)
                .getRawMany(),
        ]);

        return {
            ...material,
            versions,
            engagement: {
                total_downloads: totalDownloads,
                total_views: totalViews,
                top_interested_users: topInterestedUsers,
            },
        };
    }

    async updateMaterial(id: string, dto: UpdateLibraryMaterialDto) {
        const material = await this.materialRepository.findOne({
            where: { id },
            relations: ['category', 'topic'],
        });

        if (!material) throw new NotFoundException('Library material not found');

        if (dto.category_id || dto.topic_id) {
            const { category, topic } = await this.getCategoryAndTopic(
                dto.category_id || material.category.id,
                dto.topic_id || material.topic.id,
            );
            material.category = category;
            material.topic = topic;
        }

        if (dto.title !== undefined) material.title = dto.title;
        if (dto.description !== undefined) material.description = dto.description;
        if (dto.license_type !== undefined) material.license_type = dto.license_type;

        await this.materialRepository.save(material);
        return this.getMaterialById(id);
    }

    async updateMaterialStatus(id: string, dto: UpdateLibraryStatusDto) {
        const material = await this.materialRepository.findOne({ where: { id } });
        if (!material) throw new NotFoundException('Library material not found');

        material.status = dto.is_active;
        await this.materialRepository.save(material);

        return {
            message: `Material ${dto.is_active ? 'enabled' : 'disabled'} successfully`,
            data: material,
        };
    }

    async replaceMaterialVersion(id: string, file: Express.Multer.File, userId: string) {
        if (!file) throw new BadRequestException('PDF file is required');

        const material = await this.materialRepository.findOne({
            where: { id },
            relations: ['versions', 'current_version'],
        });

        if (!material) throw new NotFoundException('Library material not found');

        const user = await this.usersRepository.findOne({ where: { id: userId } });
        const uploadResult = await this.uploadPdfToCloudinary(file);
        const pageCount = await this.getPageCount(file);

        await this.versionRepository.update(
            { material: { id }, is_active_version: true },
            { is_active_version: false, archived_at: new Date() },
        );

        const nextVersionNo =
            Math.max(...(material.versions || []).map((v) => v.version_no), 0) + 1;

        const newVersion = await this.versionRepository.save(
            this.versionRepository.create({
                material,
                version_no: nextVersionNo,
                file_name: file.originalname,
                file_url: uploadResult.secure_url,
                cloudinary_public_id: uploadResult.public_id,
                file_size_bytes: String(file.size),
                page_count: pageCount || undefined,
                is_active_version: true,
                uploaded_by: user || undefined,
            }),
        );

        material.current_version = newVersion;
        await this.materialRepository.save(material);

        return this.getMaterialById(id);
    }

    async getMaterialVersions(id: string) {
        const material = await this.materialRepository.findOne({ where: { id } });
        if (!material) throw new NotFoundException('Library material not found');

        const versions = await this.versionRepository.find({
            where: { material: { id } },
            relations: ['uploaded_by'],
            order: { version_no: 'DESC' },
        });

        return {
            material_id: id,
            versions,
        };
    }

    async restoreVersion(id: string, versionId: string) {
        const material = await this.materialRepository.findOne({ where: { id } });
        if (!material) throw new NotFoundException('Library material not found');

        const targetVersion = await this.versionRepository.findOne({
            where: { id: versionId, material: { id } },
        });

        if (!targetVersion) throw new NotFoundException('Version not found');

        await this.versionRepository.update(
            { material: { id }, is_active_version: true },
            { is_active_version: false, archived_at: new Date() },
        );

        targetVersion.is_active_version = true;
        targetVersion.archived_at = undefined;
        await this.versionRepository.save(targetVersion);

        material.current_version = targetVersion;
        await this.materialRepository.save(material);

        return this.getMaterialById(id);
    }

    async trackEvent(id: string, userId: string, eventType: LibraryEventType) {
        const material = await this.materialRepository.findOne({ where: { id }, relations: ['current_version'] });
        if (!material) throw new NotFoundException('Library material not found');
        if (!material.status) throw new BadRequestException('This material is currently disabled');

        const user = await this.usersRepository.findOne({ where: { id: userId } });

        await this.eventRepository.save(
            this.eventRepository.create({
                material,
                user: user || undefined,
                event_type: eventType,
            }),
        );

        if (eventType === LibraryEventType.DOWNLOAD) {
            return {
                message: 'Download tracked successfully',
                download_url: material.current_version?.file_url,
            };
        }

        return { message: 'View tracked successfully' };
    }

    async getAnalyticsOverview() {
        const [
            totalPdfs,
            rnMaterials,
            lpnMaterials,
            totalViews,
            totalDownloads,
            pdfsPerCategory,
            mostViewedTopics,
        ] = await Promise.all([
            this.materialRepository.count(),
            this.materialRepository.count({ where: { license_type: LicenseType.RN } }),
            this.materialRepository.count({ where: { license_type: LicenseType.LPN } }),
            this.eventRepository.count({ where: { event_type: LibraryEventType.VIEW } }),
            this.eventRepository.count({ where: { event_type: LibraryEventType.DOWNLOAD } }),
            this.materialRepository
                .createQueryBuilder('material')
                .leftJoin('material.category', 'category')
                .select('category.id', 'category_id')
                .addSelect('category.category_name', 'category_name')
                .addSelect('COUNT(material.id)', 'total')
                .groupBy('category.id')
                .addGroupBy('category.category_name')
                .orderBy('total', 'DESC')
                .getRawMany(),
            this.eventRepository
                .createQueryBuilder('event')
                .leftJoin('event.material', 'material')
                .leftJoin('material.topic', 'topic')
                .select('topic.id', 'topic_id')
                .addSelect('topic.topic_name', 'topic_name')
                .addSelect('COUNT(event.id)', 'views')
                .where('event.event_type = :eventType', {
                    eventType: LibraryEventType.VIEW,
                })
                .groupBy('topic.id')
                .addGroupBy('topic.topic_name')
                .orderBy('views', 'DESC')
                .limit(10)
                .getRawMany(),
        ]);

        return {
            cards: {
                total_pdfs: totalPdfs,
                rn_materials: rnMaterials,
                lpn_materials: lpnMaterials,
                total_views: totalViews,
                total_downloads: totalDownloads,
            },
            pdfs_per_category: pdfsPerCategory,
            most_viewed_topics: mostViewedTopics,
        };
    }

    async getCategoriesAndTopics() {
        const [categories, topics] = await Promise.all([
            this.categoryRepository.find({ order: { category_name: 'ASC' } }),
            this.topicRepository.find({ order: { topic_name: 'ASC' } }),
        ]);

        return { categories, topics };
    }
}
