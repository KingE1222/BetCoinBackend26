import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class AchievementsService {
  private readonly logger = new Logger(AchievementsService.name);

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  async checkAndAward(userId: string) {
    const achievements = await this.prisma.achievement.findMany();
    const existing = await this.prisma.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true },
    });

    const existingIds = new Set(existing.map((e) => e.achievementId));
    const newAchievements: any[] = [];

    for (const achievement of achievements) {
      if (existingIds.has(achievement.id)) continue;

      const earned = await this.checkCondition(userId, achievement.conditionType, achievement.conditionValue);
      if (earned) {
        await this.prisma.userAchievement.create({
          data: { userId, achievementId: achievement.id },
        });

        // Award rewards
        if (achievement.coinReward > 0) {
          await this.prisma.$transaction([
            this.prisma.user.update({
              where: { id: userId },
              data: { coins: { increment: achievement.coinReward } },
            }),
            this.prisma.coinTransaction.create({
              data: {
                userId,
                amount: achievement.coinReward,
                type: 'ACHIEVEMENT',
                referenceId: achievement.id,
                referenceType: 'achievement',
                description: `Achievement: ${achievement.name}`,
              },
            }),
          ]);
        }

        if (achievement.xpReward > 0) {
          await this.prisma.xPTransaction.create({
            data: {
              userId,
              amount: achievement.xpReward,
              type: 'ACHIEVEMENT',
              referenceId: achievement.id,
            },
          });
          await this.prisma.user.update({
            where: { id: userId },
            data: { xp: { increment: achievement.xpReward } },
          });
        }

        newAchievements.push(achievement);
        this.logger.log(`User ${userId} earned achievement: ${achievement.name}`);
      }
    }

    return newAchievements;
  }

  private async checkCondition(userId: string, conditionType: string, conditionValue: number): Promise<boolean> {
    switch (conditionType) {
      case 'wins': {
        const count = await this.prisma.coupon.count({
          where: { userId, status: 'WON' },
        });
        return count >= conditionValue;
      }
      case 'win_streak': {
        // Check last N coupons
        const coupons = await this.prisma.coupon.findMany({
          where: { userId, status: { in: ['WON', 'LOST'] } },
          orderBy: { createdAt: 'desc' },
          take: conditionValue,
          select: { status: true },
        });
        return coupons.length >= conditionValue && coupons.every((c) => c.status === 'WON');
      }
      case 'followers': {
        const count = await this.prisma.follow.count({
          where: { followingId: userId },
        });
        return count >= conditionValue;
      }
      case 'max_odds_win': {
        const coupon = await this.prisma.coupon.findFirst({
          where: { userId, status: 'WON', totalOdds: { gte: conditionValue } },
        });
        return !!coupon;
      }
      case 'coupons_created': {
        const count = await this.prisma.coupon.count({
          where: { userId },
        });
        return count >= conditionValue;
      }
      case 'referrals': {
        const count = await this.prisma.user.count({
          where: { referredById: userId },
        });
        return count >= conditionValue;
      }
      case 'login_streak': {
        const user = await this.prisma.user.findUnique({
          where: { id: userId },
          select: { loginStreak: true },
        });
        return (user?.loginStreak || 0) >= conditionValue;
      }
      default:
        return false;
    }
  }

  async getUserAchievements(userId: string) {
    const all = await this.prisma.achievement.findMany({
      orderBy: { name: 'asc' },
    });

    const earned = await this.prisma.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true, unlockedAt: true },
    });

    const earnedMap = new Map(earned.map((e) => [e.achievementId, e.unlockedAt]));

    return all.map((a) => ({
      ...a,
      earned: earnedMap.has(a.id),
      unlockedAt: earnedMap.get(a.id) || null,
    }));
  }

  async getAllAchievements() {
    return this.prisma.achievement.findMany({
      orderBy: { name: 'asc' },
    });
  }
}
