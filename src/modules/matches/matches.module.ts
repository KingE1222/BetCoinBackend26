import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MatchesController } from './matches.controller';
import { MatchesService } from './matches.service';
import { SportmonksService } from './sportmonks.service';
import { MatchesCron } from './matches.cron';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'coupons' }),
  ],
  controllers: [MatchesController],
  providers: [MatchesService, SportmonksService, MatchesCron],
  exports: [MatchesService],
})
export class MatchesModule {}
