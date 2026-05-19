import { Body, Controller, Get, Patch, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EmailTemplatesService } from './email-templates.service';
import { UpdateEmailTemplateDto } from './dto/update-email-template.dto';
import { GetEmailTemplateDto } from './dto/get-email-template.dto';
import { RolesGuard } from 'src/common/guard/role.guard';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';

@Controller('email-templates')
export class EmailTemplatesController {
  constructor(private readonly emailTemplatesService: EmailTemplatesService) { }

  @Get('welcome-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async getWelcomeEmailTemplate(): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.getTemplate('welcome-email');
  }

  @Patch('welcome-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async updateWelcomeEmailTemplate(
    @Body() updateDto: UpdateEmailTemplateDto,
  ): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.updateTemplate(
      'welcome-email',
      updateDto,
    );
  }

  @Get('payment-failed-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async getPaymentFailedEmailTemplate(): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.getTemplate('payment-failed-email');
  }

  @Patch('payment-failed-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async updatePaymentFailedEmailTemplate(
    @Body() updateDto: UpdateEmailTemplateDto,
  ): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.updateTemplate(
      'payment-failed-email',
      updateDto,
    );
  }

  @Get('trail-end-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async getTrailEndEmailTemplate(): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.getTemplate('trail-end-email');
  }

  @Patch('trail-end-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async updateTrailEndEmailTemplate(
    @Body() updateDto: UpdateEmailTemplateDto,
  ): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.updateTemplate(
      'trail-end-email',
      updateDto,
    );
  }

  @Get('password-reset-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async getPasswordResetEmailTemplate(): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.getTemplate('password-reset-email');
  }

  @Patch('password-reset-email')
  @UseGuards(AuthGuard('jwt-access'), RolesGuard)
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.OK)
  async updatePasswordResetEmailTemplate(
    @Body() updateDto: UpdateEmailTemplateDto,
  ): Promise<GetEmailTemplateDto> {
    return this.emailTemplatesService.updateTemplate(
      'password-reset-email',
      updateDto,
    );
  }
}
