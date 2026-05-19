import { Module } from '@nestjs/common';
import { AppSettingsModule } from './app-settings/app-settings.module';
import { LegalPrivacyModule } from './legal-privacy/legal-privacy.module';
import { EmailTemplatesModule } from './email-templates/email-templates.module';

@Module({
  imports: [AppSettingsModule, LegalPrivacyModule, EmailTemplatesModule]
})
export class AdminSettingsModule {}
