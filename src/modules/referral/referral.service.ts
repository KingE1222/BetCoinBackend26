import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class ReferralService {
  private readonly logger = new Logger(ReferralService.name);

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  async distributeReferralRewards(userId: string, winAmount: number, couponId: string) {
    this.logger.log(`Distributing referral rewards for user ${userId}, amount: ${winAmount}`);

    // Get referral percentages from settings
    const level1Percent = await this.settings.getNumber('referral_level_1_percent', 10);
    const level2Percent = await this.settings.getNumber('referral_level_2_percent', 7);
    const level3Percent = await this.settings.getNumber('referral_level_3_percent', 5);

    // Level 1: Direct referrer
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referredById: true },
    });

    if (!user?.referredById) return;

    // Pay Level 1
    const level1Amount = (winAmount * level1Percent) / 100;
    await this.payReferrer(user.referredById, level1Amount, couponId, 1);

    // Level 2: Referrer's referrer
    const level1User = await this.prisma.user.findUnique({
      where: { id: user.referredById },
      select: { referredById: true },
    });

    if (!level1User?.referredById) return;

    const level2Amount = (winAmount * level2Percent) / 100;
    await this.payReferrer(level1User.referredById, level2Amount, couponId, 2);

    // Level 3: Referrer's referrer's referrer
    const level2User = await this.prisma.user.findUnique({
      where: { id: level1User.referredById },
      select: { referredById: true },
    });

    if (!level2User?.referredById) return;

    const level3Amount = (winAmount * level3Percent) / 100;
    await this.payReferrer(level2User.referredById, level3Amount, couponId, 3);
  }

  private async payReferrer(referrerId: string, amount: number, couponId: string, level: number) {
    if (amount <= 0) return;

    const roundedAmount = Math.round(amount * 100) / 100;

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: referrerId },
        data: { coins: { increment: roundedAmount } },
      }),
      this.prisma.coinTransaction.create({
        data: {
          userId: referrerId,
          amount: roundedAmount,
          type: 'REFERRAL',
          referenceId: couponId,
          referenceType: 'coupon',
          description: `Referral reward (Level ${level})`,
        },
      }),
    ]);

    this.logger.log(`Paid ${roundedAmount} coins to referrer ${referrerId} (Level ${level})`);
  }

  async getReferralStats(userId: string) {
    // Count direct referrals (Level 1)
    const directReferrals = await this.prisma.user.count({
      where: { referredById: userId },
    });

    // Count Level 2 referrals
    const level1Users = await this.prisma.user.findMany({
      where: { referredById: userId },
      select: { id: true },
    });
    const level1Ids = level1Users.map((u) => u.id);

    let level2Referrals = 0;
    let level3Referrals = 0;

    if (level1Ids.length > 0) {
      level2Referrals = await this.prisma.user.count({
        where: { referredById: { in: level1Ids } },
      });

      // Count Level 3 referrals
      const level2Users = await this.prisma.user.findMany({
        where: { referredById: { in: level1Ids } },
        select: { id: true },
      });
      const level2Ids = level2Users.map((u) => u.id);

      if (level2Ids.length > 0) {
        level3Referrals = await this.prisma.user.count({
          where: { referredById: { in: level2Ids } },
        });
      }
    }

    // Total referral earnings
    const totalEarnings = await this.prisma.coinTransaction.aggregate({
      where: { userId, type: 'REFERRAL' },
      _sum: { amount: true },
    });

    return {
      directReferrals,
      level2Referrals,
      level3Referrals,
      totalReferrals: directReferrals + level2Referrals + level3Referrals,
      totalEarnings: totalEarnings._sum.amount || 0,
    };
  }

  async getReferralCode(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { referralCode: true },
    });
    return { referralCode: user?.referralCode };
  }

  async getDirectReferrals(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [referrals, total] = await Promise.all([
      this.prisma.user.findMany({
        where: { referredById: userId },
        select: {
          id: true,
          username: true,
          avatar: true,
          level: true,
          createdAt: true,
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({ where: { referredById: userId } }),
    ]);

    return { data: referrals, total, page, totalPages: Math.ceil(total / limit) };
  }

  async getReferralEarnings(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [transactions, total] = await Promise.all([
      this.prisma.coinTransaction.findMany({
        where: { userId, type: 'REFERRAL' },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.coinTransaction.count({
        where: { userId, type: 'REFERRAL' },
      }),
    ]);

    return { data: transactions, total, page, totalPages: Math.ceil(total / limit) };
  }
}
