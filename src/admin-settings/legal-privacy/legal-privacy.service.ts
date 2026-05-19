import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UpdateLegalDocumentDto } from './dto/update-legal-document.dto';
import { LegalDocument } from './entity/legal-document.entity';

@Injectable()
export class LegalPrivacyService {
  private previousDbQueryCount: number | null = null;
  private previousDbSampleTime: number | null = null;

  constructor(
    @InjectRepository(LegalDocument)
    private readonly legalDocumentRepository: Repository<LegalDocument>,
  ) {}

  async getTermsOfService() {
    const doc = await this.findOrCreateDocument('terms_of_service');
    return {
      message: 'Terms of Service fetched successfully',
      data: {
        content: doc.content,
        last_published_at: doc.last_published_at,
        updated_at: doc.updated_at,
      },
    };
  }

  async updateTermsOfService(dto: UpdateLegalDocumentDto) {
    const doc = await this.findOrCreateDocument('terms_of_service');
    doc.content = dto.content;
    doc.last_published_at = new Date();
    const updated = await this.legalDocumentRepository.save(doc);

    return {
      message: 'Terms of Service updated successfully',
      data: {
        content: updated.content,
        last_published_at: updated.last_published_at,
      },
    };
  }

  async getPrivacyPolicy() {
    const doc = await this.findOrCreateDocument('privacy_policy');
    return {
      message: 'Privacy Policy fetched successfully',
      data: {
        content: doc.content,
        last_published_at: doc.last_published_at,
        updated_at: doc.updated_at,
      },
    };
  }

  async updatePrivacyPolicy(dto: UpdateLegalDocumentDto) {
    const doc = await this.findOrCreateDocument('privacy_policy');
    doc.content = dto.content;
    doc.last_published_at = new Date();
    const updated = await this.legalDocumentRepository.save(doc);

    return {
      message: 'Privacy Policy updated successfully',
      data: {
        content: updated.content,
        last_published_at: updated.last_published_at,
      },
    };
  }

  async getSystemHealth() {
    const [webApplication, coreApiCluster, mainDatabase] = await Promise.all([
      this.getWebApplicationHealth(),
      this.getCoreApiClusterHealth(),
      this.getMainDatabaseHealth(),
    ]);

    return {
      message: 'System health fetched successfully',
      data: {
        web_application: webApplication,
        core_api_cluster: coreApiCluster,
        main_database: mainDatabase,
        stripe_webhooks: {
          status: 'Active',
          sync_status: 'Live Sync',
          processing_state: 'Processing',
        },
      },
    };
  }

  private async getWebApplicationHealth() {
    const uptimeSeconds = process.uptime();
    const uptimePercent = Math.min((uptimeSeconds / 86400) * 100, 100);

    let status = 'Operational';
    if (uptimePercent < 99) {
      status = 'Degraded';
    }

    return {
      status,
      uptime: Number(uptimePercent.toFixed(2)),
      uptime_unit: '%',
    };
  }

  private async getCoreApiClusterHealth() {
    const startedAt = process.hrtime.bigint();

    try {
      await this.legalDocumentRepository.query('SELECT 1');
      const endedAt = process.hrtime.bigint();
      const latencyMs = Number(endedAt - startedAt) / 1_000_000;

      return {
        status: latencyMs <= 150 ? 'Operational' : 'Degraded',
        latency: Math.round(latencyMs),
        latency_unit: 'ms',
      };
    } catch {
      return {
        status: 'Down',
        latency: 0,
        latency_unit: 'ms',
      };
    }
  }

  private async getMainDatabaseHealth() {
    try {
      const statusRows = (await this.legalDocumentRepository.query(
        "SHOW GLOBAL STATUS WHERE Variable_name IN ('Questions', 'Uptime')",
      )) as Array<Record<string, string>>;

      const totalQueries = this.extractStatusValue(statusRows, 'Questions');
      const dbUptimeSeconds = this.extractStatusValue(statusRows, 'Uptime');

      const now = Date.now();
      let requestsPerSecond = 0;

      if (
        this.previousDbQueryCount !== null &&
        this.previousDbSampleTime !== null &&
        totalQueries >= this.previousDbQueryCount
      ) {
        const deltaQueries = totalQueries - this.previousDbQueryCount;
        const deltaSeconds = (now - this.previousDbSampleTime) / 1000;

        if (deltaSeconds > 0) {
          requestsPerSecond = deltaQueries / deltaSeconds;
        }
      }

      if (requestsPerSecond === 0 && dbUptimeSeconds > 0) {
        requestsPerSecond = totalQueries / dbUptimeSeconds;
      }

      this.previousDbQueryCount = totalQueries;
      this.previousDbSampleTime = now;

      if (requestsPerSecond >= 1000) {
        return {
          status: 'Connected',
          requests_per_sec: Number((requestsPerSecond / 1000).toFixed(2)),
          requests_unit: 'k',
        };
      }

      return {
        status: 'Connected',
        requests_per_sec: Number(requestsPerSecond.toFixed(2)),
        requests_unit: 'req/s',
      };
    } catch {
      return {
        status: 'Disconnected',
        requests_per_sec: 0,
        requests_unit: 'req/s',
      };
    }
  }

  private extractStatusValue(rows: Array<Record<string, string>>, key: string): number {
    const matched = rows.find((row) => {
      const variableName = row.Variable_name ?? row.variable_name;
      return variableName?.toLowerCase() === key.toLowerCase();
    });

    if (!matched) {
      return 0;
    }

    const value = matched.Value ?? matched.value;
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : 0;
  }

  private async findOrCreateDocument(documentType: string): Promise<LegalDocument> {
    const existing = await this.legalDocumentRepository.findOne({
      where: { document_type: documentType },
    });

    if (existing) {
      return existing;
    }

    const defaultContent =
      documentType === 'terms_of_service'
        ? this.getDefaultTermsOfService()
        : this.getDefaultPrivacyPolicy();

    const newDoc = this.legalDocumentRepository.create({
      document_type: documentType,
      content: defaultContent,
    });

    return await this.legalDocumentRepository.save(newDoc);
  }

  private getDefaultTermsOfService(): string {
    return `# Terms of Service for NursePrep Pro

## 1. Acceptance of Terms
By accessing the NursePrep Pro Medical SaaS platform, you agree to be bound by these Terms of Service and all applicable laws and regulations.

## 2. Professional Disclaimer
The content provided on NursePrep Pro is for educational and study preparation purposes only. It does not constitute medical advice or certification to practice. Users must verify all clinical data with official medical textbooks and institutional protocols.

## 3. Account Security
You are responsible for maintaining the confidentiality of your account credentials. Any suspicious activity must be reported to support@nursepreppro.com immediately.

## 4. Subscription and Payments
Access to premium prep materials requires an active subscription. Payments are processed securely via Stripe. All fees are non-refundable once the study materials have been accessed.`;
  }

  private getDefaultPrivacyPolicy(): string {
    return `# Privacy Policy for NursePrep Pro

## 1. Information Collection
We collect personal information necessary to provide our educational services, including name, email, and payment details.

## 2. Data Usage
Your data is used solely to deliver study materials, track progress, and improve our platform. We do not sell personal information to third parties.

## 3. Security Measures
All data is encrypted in transit and at rest. We use industry-standard security practices to protect your information.

## 4. Your Rights
You have the right to access, modify, or delete your personal data at any time by contacting support@nursepreppro.com.`;
  }
}
