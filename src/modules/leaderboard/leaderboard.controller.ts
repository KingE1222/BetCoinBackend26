import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { LeaderboardService } from './leaderboard.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Leaderboard')
@ApiBearerAuth()
@Controller('leaderboard')
export class LeaderboardController {
  constructor(private leaderboardService: LeaderboardService) {}

  @Get()
  @ApiOperation({ summary: 'Get leaderboard' })
  @ApiQuery({ name: 'type', required: false, enum: ['coins', 'wins', 'winrate'] })
  @ApiQuery({ name: 'period', required: false, enum: ['all', 'weekly', 'monthly'] })
  @ApiQuery({ name: 'limit', required: false })
  async getLeaderboard(
    @Query('type') type: 'coins' | 'wins' | 'winrate' = 'coins',
    @Query('period') period: 'all' | 'weekly' | 'monthly' = 'all',
    @Query('limit') limit = 50,
  ) {
    return this.leaderboardService.getLeaderboard(type, period, limit);
  }

  @Get('my-rank')
  @ApiOperation({ summary: 'Get current user rank' })
  @ApiQuery({ name: 'type', required: false, enum: ['coins', 'wins', 'winrate'] })
  async getMyRank(
    @CurrentUser('id') userId: string,
    @Query('type') type: 'coins' | 'wins' | 'winrate' = 'coins',
  ) {
    return this.leaderboardService.getUserRank(userId, type);
  }
}
