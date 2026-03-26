import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CouponsService } from './coupons.service';
import { ReferralService } from '../referral/referral.service';

@Processor('coupons')
export class CouponsProcessor extends WorkerHost {
  private readonly logger = new Logger(CouponsProcessor.name);

  constructor(
    private couponsService: CouponsService,
    private referralService: ReferralService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    this.logger.log(`Processing job ${job.name} with data: ${JSON.stringify(job.data)}`);

    switch (job.name) {
      case 'evaluate-match':
        await this.handleEvaluateMatch(job);
        break;
      case 'distribute-referral':
        await this.handleDistributeReferral(job);
        break;
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }

  private async handleEvaluateMatch(job: Job<{ matchId: string }>) {
    const { matchId } = job.data;
    await this.couponsService.evaluateMatchCoupons(matchId);
  }

  private async handleDistributeReferral(job: Job<{ userId: string; amount: number; couponId: string }>) {
    const { userId, amount, couponId } = job.data;
    await this.referralService.distributeReferralRewards(userId, amount, couponId);
  }
}
