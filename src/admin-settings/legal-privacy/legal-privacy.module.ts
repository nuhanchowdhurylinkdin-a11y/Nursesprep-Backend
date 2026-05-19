import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LegalDocument } from './entity/legal-document.entity';
import { LegalPrivacyController } from './legal-privacy.controller';
import { LegalPrivacyService } from './legal-privacy.service';

@Module({
  imports: [TypeOrmModule.forFeature([LegalDocument])],
  controllers: [LegalPrivacyController],
  providers: [LegalPrivacyService],
})
export class LegalPrivacyModule {}
