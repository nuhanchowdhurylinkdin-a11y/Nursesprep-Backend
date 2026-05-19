export class GetEmailTemplateDto {
  templateType: string;

  subject: string;

  htmlContent: string;

  textContent: string;

  description: string;

  availableVariables: Record<string, string>;

  isActive: boolean;

  createdAt: Date;

  updatedAt: Date;
}
