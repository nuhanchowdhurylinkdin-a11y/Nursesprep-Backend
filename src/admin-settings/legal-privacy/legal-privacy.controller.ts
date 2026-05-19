import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { UpdateLegalDocumentDto } from './dto/update-legal-document.dto';
import { LegalPrivacyService } from './legal-privacy.service';

@Controller('legal-privacy')
export class LegalPrivacyController {
  constructor(private readonly legalPrivacyService: LegalPrivacyService) { }

  @Get('terms-of-service')
  getTermsOfService() {
    return this.legalPrivacyService.getTermsOfService();
  }

  @Patch('terms-of-service')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  updateTermsOfService(@Body() body: UpdateLegalDocumentDto) {
    return this.legalPrivacyService.updateTermsOfService(body);
  }

  @Get('privacy-policy')
  getPrivacyPolicy() {
    return this.legalPrivacyService.getPrivacyPolicy();
  }

  @Patch('privacy-policy')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  updatePrivacyPolicy(@Body() body: UpdateLegalDocumentDto) {
    return this.legalPrivacyService.updatePrivacyPolicy(body);
  }

  @Get('system-health')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  getSystemHealth() {
    return this.legalPrivacyService.getSystemHealth();
  }
}
