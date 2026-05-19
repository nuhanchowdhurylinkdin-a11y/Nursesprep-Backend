import { Body, Controller, Get, Patch, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Roles } from 'src/common/decorator/role.decorator';
import { Role } from 'src/common/enums/role.enum';
import { RolesGuard } from 'src/common/guard/role.guard';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { UpdateCurrencySettingDto } from './dto/update-currency-setting.dto';
import { UpdateFeatureTogglesDto } from './dto/update-feature-toggles.dto';
import { UpdateTrialManagementDto } from './dto/update-trial-management.dto';
import { AppSettingsService } from './app-settings.service';

@Controller('app-settings')
export class AppSettingsController {
	constructor(private readonly appSettingsService: AppSettingsService) { }

	@Get()
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getAppSettings() {
		return this.appSettingsService.getAppSettings();
	}

	@Patch('trial-management')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	updateTrialManagement(@Body() body: UpdateTrialManagementDto) {
		return this.appSettingsService.updateTrialManagement(body);
	}

	@Patch('currency-settings')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	updateCurrencySettings(@Body() body: UpdateCurrencySettingDto) {
		return this.appSettingsService.updateCurrencySettings(body);
	}

	@Patch('feature-toggles')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	updateFeatureToggles(@Body() body: UpdateFeatureTogglesDto) {
		return this.appSettingsService.updateFeatureToggles(body);
	}

	@Get('pricing-plan-snapshot')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getPricingPlanSnapshot(@Query() query: PaginationQueryDto) {
		return this.appSettingsService.getPricingPlanSnapshot(query.page, query.limit);
	}

	@Get('feature-toggles')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getFeatureToggles() {
		return this.appSettingsService.getFeatureToggles();
	}

	@Get('trial-and-currency')
	@UseGuards(AuthGuard('jwt-access'), RolesGuard)
	@Roles(Role.Admin)
	getTrialAndCurrency() {
		return this.appSettingsService.getTrialAndCurrency();
	}
}
