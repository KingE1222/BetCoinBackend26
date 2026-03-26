import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { WalletService } from './wallet.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Wallet')
@ApiBearerAuth()
@Controller('wallet')
export class WalletController {
  constructor(private walletService: WalletService) {}

  @Get('balance')
  @ApiOperation({ summary: 'Get coin balance, XP, and level' })
  async getBalance(@CurrentUser('id') userId: string) {
    return this.walletService.getBalance(userId);
  }

  @Get('transactions')
  @ApiOperation({ summary: 'Get coin transaction history' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'type', required: false, enum: ['WIN', 'REFERRAL', 'BONUS', 'DAILY_LOGIN', 'ACHIEVEMENT'] })
  async getTransactions(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('type') type?: string,
  ) {
    return this.walletService.getTransactionHistory(userId, page, limit, type);
  }

  @Get('xp-history')
  @ApiOperation({ summary: 'Get XP transaction history' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getXPHistory(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.walletService.getXPHistory(userId, page, limit);
  }

  @Get('bonuses')
  @ApiOperation({ summary: 'Get active bonuses' })
  async getBonuses(@CurrentUser('id') userId: string) {
    return this.walletService.getBonuses(userId);
  }

  @Get('daily-logins')
  @ApiOperation({ summary: 'Get daily login history' })
  async getDailyLogins(@CurrentUser('id') userId: string) {
    return this.walletService.getDailyLoginHistory(userId);
  }
}
