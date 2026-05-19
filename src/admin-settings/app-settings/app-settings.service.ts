import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { SubscriptionType } from 'src/common/enums/subscription-type.enum';
import { Subscription } from 'src/subscription/entity/subscription.entity';
import { SubscriptionPlan } from 'src/subscription/entity/subscription-plan.entity';
import { Repository } from 'typeorm';
import { UpdateCurrencySettingDto } from './dto/update-currency-setting.dto';
import { UpdateFeatureTogglesDto } from './dto/update-feature-toggles.dto';
import { UpdateTrialManagementDto } from './dto/update-trial-management.dto';
import { AppSetting } from './entity/app-setting.entity';

@Injectable()
export class AppSettingsService {
	constructor(
		@InjectRepository(AppSetting)
		private readonly appSettingsRepository: Repository<AppSetting>,
		@InjectRepository(SubscriptionPlan)
		private readonly subscriptionPlanRepository: Repository<SubscriptionPlan>,
		@InjectRepository(Subscription)
		private readonly subscriptionRepository: Repository<Subscription>,
	) {}

	async getAppSettings() {
		const settings = await this.getOrCreateSettings();
		const { data: pricingPlanSnapshot } = await this.getPricingPlanSnapshotData();

		return {
			message: 'App settings fetched successfully',
			data: {
				trial_management: {
					trial_length_days: settings.trial_length_days,
				},
				currency_settings: {
					default_currency: settings.default_currency,
				},
				feature_toggles: {
					maintenance_mode: settings.maintenance_mode,
					enable_new_registrations: settings.enable_new_registrations,
					global_discount_banner: settings.global_discount_banner,
				},
				pricing_plan_snapshot: pricingPlanSnapshot,
			},
		};
	}

	async updateTrialManagement(dto: UpdateTrialManagementDto) {
		const settings = await this.getOrCreateSettings();
		settings.trial_length_days = dto.trial_length_days;
		const updated = await this.appSettingsRepository.save(settings);

		return {
			message: 'Trial management updated successfully',
			data: {
				trial_length_days: updated.trial_length_days,
			},
		};
	}

	async updateCurrencySettings(dto: UpdateCurrencySettingDto) {
		const settings = await this.getOrCreateSettings();
		settings.default_currency = dto.default_currency;
		const updated = await this.appSettingsRepository.save(settings);

		return {
			message: 'Currency settings updated successfully',
			data: {
				default_currency: updated.default_currency,
			},
		};
	}

	async updateFeatureToggles(dto: UpdateFeatureTogglesDto) {
		const settings = await this.getOrCreateSettings();

		if (dto.maintenance_mode !== undefined) {
			settings.maintenance_mode = dto.maintenance_mode;
		}

		if (dto.enable_new_registrations !== undefined) {
			settings.enable_new_registrations = dto.enable_new_registrations;
		}

		if (dto.global_discount_banner !== undefined) {
			settings.global_discount_banner = dto.global_discount_banner;
		}

		const updated = await this.appSettingsRepository.save(settings);

		return {
			message: 'Feature toggles updated successfully',
			data: {
				maintenance_mode: updated.maintenance_mode,
				enable_new_registrations: updated.enable_new_registrations,
				global_discount_banner: updated.global_discount_banner,
			},
		};
	}

	async getPricingPlanSnapshot(page: number = 1, limit: number = 10) {
		const { data, total } = await this.getPricingPlanSnapshotData(page, limit);

		const totalPages = Math.ceil(total / limit);

		return {
			message: 'Pricing plan snapshot fetched successfully',
			data,
			meta: {
				current_page: page,
				per_page: limit,
				total_items: total,
				total_pages: totalPages,
				has_next_page: page < totalPages,
				has_prev_page: page > 1,
			},
		};
	}

	private async getOrCreateSettings(): Promise<AppSetting> {
		const existing = await this.appSettingsRepository.find({
			order: { created_at: 'ASC' },
			take: 1,
		});

		if (existing.length) {
			return existing[0];
		}

		const defaultSettings = this.appSettingsRepository.create({
			trial_length_days: 14,
			default_currency: 'USD - United State Dollar ($)',
			maintenance_mode: false,
			enable_new_registrations: true,
			global_discount_banner: true,
		});

		return await this.appSettingsRepository.save(defaultSettings);
	}

	private async getPricingPlanSnapshotData(page: number = 1, limit: number = 10) {
		const skip = (page - 1) * limit;

		const [plans, total] = await this.subscriptionPlanRepository.findAndCount({
			order: { created_at: 'DESC' },
			skip,
			take: limit,
		});

		if (!plans.length) {
			return { data: [], total: 0 };
		}

		const activeSubscriptionCounts = await this.subscriptionRepository
			.createQueryBuilder('subscription')
			.select('subscription.planId', 'planId')
			.addSelect('COUNT(DISTINCT subscription.userId)', 'activeUsers')
			.where('subscription.is_active = :isActive', { isActive: true })
			.andWhere('subscription.expiry_date > NOW()')
			.groupBy('subscription.planId')
			.getRawMany<{ planId: string; activeUsers: string }>();

		const activeUsersByPlanId = new Map<string, number>();
		for (const row of activeSubscriptionCounts) {
			activeUsersByPlanId.set(row.planId, Number(row.activeUsers));
		}

		const data = plans.map((plan) => ({
			id: plan.id,
			plan_name: plan.name,
			price: Number(plan.price),
			billing_cycle: plan.plan_type,
			active_users: activeUsersByPlanId.get(plan.id) ?? 0,
			status: plan.is_active ? 'active' : 'inactive',
		}));

		return { data, total };
	}

	async isMaintenanceModeEnabled(): Promise<boolean> {
		const settings = await this.getOrCreateSettings();
		return settings.maintenance_mode;
	}

	async isRegistrationEnabled(): Promise<boolean> {
		const settings = await this.getOrCreateSettings();
		return settings.enable_new_registrations;
	}

	async getFeatureToggles() {
		const settings = await this.getOrCreateSettings();

		return {
			message: 'Feature toggles fetched successfully',
			data: {
				maintenance_mode: settings.maintenance_mode,
				enable_new_registrations: settings.enable_new_registrations,
				global_discount_banner: settings.global_discount_banner,
			},
		};
	}

	async getTrialAndCurrency() {
		const settings = await this.getOrCreateSettings();

		return {
			message: 'Trial and currency settings fetched successfully',
			data: {
				trial_management: {
					trial_length_days: settings.trial_length_days,
				},
				currency_settings: {
					default_currency: settings.default_currency,
				},
			},
		};
	}
}
