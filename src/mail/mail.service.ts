import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export type MailTemplateType =
  | 'welcome-email'
  | 'payment-failed-email'
  | 'trail-end-email'
  | 'password-reset-email';

export interface EmailTemplateDefaultDefinition {
  description: string;
  availableVariables: Record<string, string>;
  defaultHtmlContent: string;
  defaultTextContent: string;
}

export interface PasswordResetSuccessTemplate {
  subject: string;
  html: string;
  text: string;
}

const EMAIL_TEMPLATE_DEFAULTS: Record<MailTemplateType, EmailTemplateDefaultDefinition> = {
  'welcome-email': {
    description: 'Sent to new users immediately after registration to confirm their account creation and welcome them to the platform.',
    availableVariables: {
      '{{user_name}}': 'User\'s full name',
      '{{user_email}}': 'User\'s email address',
    },
    defaultHtmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px;"><h2 style="color: #4CAF50; text-align: center;">Welcome to NursePrep</h2><p>Hello {{user_name}},</p><p>Your account has been created successfully.</p><p>We are excited to have you with us. You can now log in and start your journey.</p><hr style="border: none; border-top: 1px solid #eee;" /><p style="font-size: 12px; color: #888; text-align: center;">NursePrep App Team</p></div>',
    defaultTextContent: 'Welcome to NursePrep\n\nHello {{user_name}},\n\nYour account has been created successfully.\nWe are excited to have you with us. You can now log in and start your journey.\n\nNursePrep App Team',
  },
  'payment-failed-email': {
    description: 'Sent when a payment fails to alert the user and provide next steps for resolution.',
    availableVariables: {
      '{{user_name}}': 'User\'s full name',
      '{{user_email}}': 'User\'s email address',
      '{{subscription_plan}}': 'Name of the subscription plan',
      '{{amount}}': 'Payment amount',
    },
    defaultHtmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px;"><h2 style="color: #d32f2f; text-align: center;">Payment Failed</h2><p>Hello {{user_name}},</p><p>We could not process your payment for the <b>{{subscription_plan}}</b> plan.</p><p style="background: #f9f9f9; padding: 16px; text-align: center; font-size: 20px; font-weight: bold; color: #333;">Amount: {{DOLLAR_SIGN}}{{amount}}</p><p>Please update your payment method and try again.</p><hr style="border: none; border-top: 1px solid #eee;" /><p style="font-size: 12px; color: #888; text-align: center;">NursePrep App Team</p></div>',
    defaultTextContent: 'Payment Failed\n\nHello {{user_name}},\n\nWe could not process your payment for the {{subscription_plan}} plan.\nAmount: {{DOLLAR_SIGN}}{{amount}}\n\nPlease update your payment method and try again.\n\nNursePrep App Team',
  },
  'trail-end-email': {
    description: 'Sent 48 hours before a user\'s subscription/trial period ends as a reminder.',
    availableVariables: {
      '{{user_name}}': 'User\'s full name',
      '{{user_email}}': 'User\'s email address',
      '{{subscription_plan}}': 'Name of the subscription plan',
      '{{end_date}}': 'Date when subscription ends (format: MM/DD/YYYY)',
    },
    defaultHtmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px;"><h2 style="color: #ff9800; text-align: center;">Subscription Ending Soon</h2><p>Hello {{user_name}},</p><p>Your <b>{{subscription_plan}}</b> plan will end on <b>{{end_date}}</b>.</p><p>Please renew your subscription to keep uninterrupted access.</p><hr style="border: none; border-top: 1px solid #eee;" /><p style="font-size: 12px; color: #888; text-align: center;">NursePrep App Team</p></div>',
    defaultTextContent: 'Subscription Ending Soon\n\nHello {{user_name}},\n\nYour {{subscription_plan}} plan will end on {{end_date}}.\nPlease renew your subscription to keep uninterrupted access.\n\nNursePrep App Team',
  },
  'password-reset-email': {
    description: 'Sent when a user requests to reset their account password with an OTP.',
    availableVariables: {
      '{{user_name}}': 'User\'s full name',
      '{{user_email}}': 'User\'s email address',
      '{{reset_link}}': 'Password reset OTP',
      '{{reset_limit}}': 'Time limit for password reset (e.g., "2 minutes")',
    },
    defaultHtmlContent: '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px;"><h2 style="color: #4CAF50; text-align: center;">Password Reset Verification</h2><p>Hello {{user_name}},</p><p>Use the OTP below to reset your account password. This OTP is valid for <b>{{reset_limit}}</b>.</p><div style="background: #f9f9f9; padding: 20px; text-align: center; font-size: 30px; font-weight: bold; letter-spacing: 5px; color: #333;">{{reset_link}}</div><p>If you did not request this, please ignore this email.</p><hr style="border: none; border-top: 1px solid #eee;" /><p style="font-size: 12px; color: #888; text-align: center;">NursePrep App Team</p></div>',
    defaultTextContent: 'Password Reset Verification\n\nHello {{user_name}},\n\nUse this OTP to reset your password: {{reset_link}}\nThis OTP is valid for {{reset_limit}}.\n\nIf you did not request this, please ignore this email.\n\nNursePrep App Team',
  },
};

@Injectable()
export class MailService {
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {

    this.transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: this.configService.get<string>('MAIL_USER'),
        pass: this.configService.get<string>('MAIL_PASS'),
      },
    });
  }


  async sendOtpEmail(to: string, otp: string): Promise<void> {
    const mailOptions = {
      from: this.configService.get<string>('MAIL_FROM'),
      to,
      subject: 'Verification Code - NursePrep',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px;">
          <h2 style="color: #4CAF50; text-align: center;">NursePrep Verification</h2>
          <p>Hello,</p>
          <p>Thank you for registering. Please use the following OTP to verify your account. This code is valid for <b>2 minutes</b>.</p>
          <div style="background: #f9f9f9; padding: 20px; text-align: center; font-size: 30px; font-weight: bold; letter-spacing: 5px; color: #333;">
            ${otp}
          </div>
          <p>If you did not request this code, please ignore this email.</p>
          <hr style="border: none; border-top: 1px solid #eee;" />
          <p style="font-size: 12px; color: #888; text-align: center;">NursePrep App Team</p>
        </div>
      `,
    };

    try {
      await this.transporter.sendMail(mailOptions);
    } catch (error) {
      console.error('Mail Send Error:', error);
      throw new InternalServerErrorException('Failed to send verification email');
    }
  }

  async sendEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }): Promise<void> {
    const mailOptions = {
      from: this.configService.get<string>('MAIL_FROM'),
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    };

    try {
      await this.transporter.sendMail(mailOptions);
    } catch (error) {
      console.error('Mail Send Error:', error);
      throw new InternalServerErrorException('Failed to send email');
    }
  }

  getSupportedTemplateTypes(): string[] {
    return Object.keys(EMAIL_TEMPLATE_DEFAULTS);
  }

  getEmailTemplateDefault(
    templateType: string,
  ): EmailTemplateDefaultDefinition | undefined {
    return (EMAIL_TEMPLATE_DEFAULTS as Record<string, EmailTemplateDefaultDefinition>)[
      templateType
    ];
  }

  getPasswordResetSuccessTemplate(userName: string): PasswordResetSuccessTemplate {
    return {
      subject: 'Password Reset Successful - NursePrep',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; border: 1px solid #eee; padding: 20px;">
          <h2 style="color: #4CAF50; text-align: center;">Password Reset Successful</h2>
          <p>Hello ${userName},</p>
          <p>Your password has been reset successfully.</p>
          <p>If you did not perform this action, please secure your account immediately.</p>
          <hr style="border: none; border-top: 1px solid #eee;" />
          <p style="font-size: 12px; color: #888; text-align: center;">NursePrep App Team</p>
        </div>
      `,
      text: `Password Reset Successful\n\nHello ${userName},\n\nYour password has been reset successfully.\nIf you did not perform this action, please secure your account immediately.\n\nNursePrep App Team`,
    };
  }
}