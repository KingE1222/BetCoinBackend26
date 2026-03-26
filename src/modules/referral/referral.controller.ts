import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ReferralService } from './referral.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Referral')
@ApiBearerAuth()
@Controller('referral')
export class ReferralController {
  constructor(private referralService: ReferralService) {}

  @Get('stats')
  @ApiOperation({ summary: 'Get referral statistics' })
  async getStats(@CurrentUser('id') userId: string) {
    return this.referralService.getReferralStats(userId);
  }

  @Get('code')
  @ApiOperation({ summary: 'Get your referral code' })
  async getCode(@CurrentUser('id') userId: string) {
    return this.referralService.getReferralCode(userId);
  }

  @Get('referrals')
  @ApiOperation({ summary: 'Get direct referrals list' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getReferrals(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.referralService.getDirectReferrals(userId, page, limit);
  }

  @Get('earnings')
  @ApiOperation({ summary: 'Get referral earnings history' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getEarnings(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.referralService.getReferralEarnings(userId, page, limit);
  }
}
