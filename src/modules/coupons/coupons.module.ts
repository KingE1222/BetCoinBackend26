import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { CouponsController } from './coupons.controller';
import { CouponsService } from './coupons.service';
import { CouponsProcessor } from './coupons.processor';
import { ReferralModule } from '../referral/referral.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: 'coupons' }),
    forwardRef(() => ReferralModule),
  ],
  controllers: [CouponsController],
  providers: [CouponsService, CouponsProcessor],
  exports: [CouponsService],
})
export class CouponsModule {}
