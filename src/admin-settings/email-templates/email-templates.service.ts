import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EmailTemplate } from './entity/email-template.entity';
import { UpdateEmailTemplateDto } from './dto/update-email-template.dto';
import { GetEmailTemplateDto } from './dto/get-email-template.dto';
import { MailService, MailTemplateType } from 'src/mail/mail.service';

export type TemplateType = MailTemplateType;

export interface RenderedTemplate {
  subject: string;
  html: string;
  text: string;
}

@Injectable()
export class EmailTemplatesService {
  constructor(
    @InjectRepository(EmailTemplate)
    private readonly emailTemplateRepository: Repository<EmailTemplate>,
    private readonly mailService: MailService,
  ) {}

  async getTemplate(templateType: string): Promise<GetEmailTemplateDto> {
    const validTemplates = this.mailService.getSupportedTemplateTypes();
    if (!validTemplates.includes(templateType)) {
      throw new BadRequestException(
        `Invalid template type. Valid types are: ${validTemplates.join(', ')}`,
      );
    }

    let template = await this.emailTemplateRepository.findOneBy({
      templateType,
    });

    if (!template) {
      template = await this.createDefaultTemplate(templateType);
    }

    return this.mapToGetDto(template);
  }

  async updateTemplate(
    templateType: string,
    updateDto: UpdateEmailTemplateDto,
  ): Promise<GetEmailTemplateDto> {
    const validTemplates = this.mailService.getSupportedTemplateTypes();
    if (!validTemplates.includes(templateType)) {
      throw new BadRequestException(
        `Invalid template type. Valid types are: ${validTemplates.join(', ')}`,
      );
    }

    let template = await this.emailTemplateRepository.findOneBy({
      templateType,
    });

    if (!template) {
      template = await this.createDefaultTemplate(templateType);
    }

    template.subject = updateDto.subject;
    template.htmlContent = updateDto.htmlContent;
    template.textContent = updateDto.textContent;

    if (updateDto.description !== undefined) {
      template.description = updateDto.description;
    }

    if (updateDto.isActive !== undefined) {
      template.isActive = updateDto.isActive;
    }

    const updatedTemplate = await this.emailTemplateRepository.save(template);

    return this.mapToGetDto(updatedTemplate);
  }

  private async createDefaultTemplate(
    templateType: string,
  ): Promise<EmailTemplate> {
    const defaults = this.mailService.getEmailTemplateDefault(templateType);

    if (!defaults) {
      throw new BadRequestException(`Unknown template type: ${templateType}`);
    }

    const template = this.emailTemplateRepository.create({
      templateType,
      subject: `NursePrep Pro - ${templateType.replace(/-/g, ' ')}`,
      htmlContent: defaults.defaultHtmlContent,
      textContent: defaults.defaultTextContent,
      description: defaults.description,
      availableVariables: defaults.availableVariables,
      isActive: true,
    });

    return this.emailTemplateRepository.save(template);
  }

  private mapToGetDto(template: EmailTemplate): GetEmailTemplateDto {
    return {
      templateType: template.templateType,
      subject: template.subject,
      htmlContent: template.htmlContent,
      textContent: template.textContent,
      description: template.description,
      availableVariables: template.availableVariables,
      isActive: template.isActive,
      createdAt: template.createdAt,
      updatedAt: template.updatedAt,
    };
  }

  async renderTemplate(
    templateType: TemplateType,
    variables: Record<string, string>,
  ): Promise<RenderedTemplate> {
    const template = await this.getTemplate(templateType);

    const normalizedVariables: Record<string, string> = {
      ...variables,
      DOLLAR_SIGN: '$',
    };

    return {
      subject: this.replaceVariables(template.subject, normalizedVariables),
      html: this.replaceVariables(template.htmlContent, normalizedVariables),
      text: this.replaceVariables(template.textContent, normalizedVariables),
    };
  }

  private replaceVariables(
    content: string,
    variables: Record<string, string>,
  ): string {
    return Object.entries(variables).reduce((acc, [key, value]) => {
      const normalizedKey = key.startsWith('{{') ? key : `{{${key}}}`;
      return acc.split(normalizedKey).join(value ?? '');
    }, content);
  }
}
