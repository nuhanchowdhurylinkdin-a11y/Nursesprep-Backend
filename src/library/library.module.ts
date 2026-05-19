import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from 'src/questions/entity/category.entity';
import { Topic } from 'src/questions/entity/topic.entity';
import { Users } from 'src/users/entities/users.entity';
import { LibraryController } from './library.controller';
import { LibraryService } from './library.service';
import { LibraryBookmark } from './entity/library-bookmark.entity';
import { LibraryEvent } from './entity/library-event.entity';
import { LibraryMaterial } from './entity/library-material.entity';
import { LibrarySearchHistory } from './entity/library-search-history.entity';
import { LibraryVersion } from './entity/library-version.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            LibraryMaterial,
            LibraryVersion,
            LibraryEvent,
            LibraryBookmark,
            LibrarySearchHistory,
            Category,
            Topic,
            Users,
        ]),
    ],
    controllers: [LibraryController],
    providers: [LibraryService],
})
export class LibraryModule { }
