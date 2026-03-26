import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MatchesService } from './matches.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

@Injectable()
export class MatchesCron {
  private readonly logger = new Logger(MatchesCron.name);

  constructor(
    private matchesService: MatchesService,
    @InjectQueue('coupons') private couponsQueue: Queue,
  ) {}

  // Sync upcoming matches every 30 minutes
  @Cron(CronExpression.EVERY_30_MINUTES)
  async syncUpcoming() {
    this.logger.log('Cron: Syncing upcoming matches');
    await this.matchesService.syncUpcomingMatches();
  }

  // Sync live matches every minute
  @Cron(CronExpression.EVERY_MINUTE)
  async syncLive() {
    await this.matchesService.syncLiveMatches();
  }

  // Check finished matches every 5 minutes
  @Cron(CronExpression.EVERY_5_MINUTES)
  async syncFinished() {
    const finishedMatchIds = await this.matchesService.syncFinishedMatches();

    // Queue coupon evaluation for finished matches
    if (finishedMatchIds && finishedMatchIds.length > 0) {
      for (const matchId of finishedMatchIds) {
        await this.couponsQueue.add('evaluate-match', { matchId }, {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        });
      }
    }
  }

  // Sync leagues daily
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async syncLeagues() {
    this.logger.log('Cron: Syncing leagues');
    await this.matchesService.syncLeagues();
  }
}
