import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';

type LeaderboardType = 'coins' | 'wins' | 'winrate';
type LeaderboardPeriod = 'all' | 'weekly' | 'monthly';

@Injectable()
export class LeaderboardService {
  private readonly logger = new Logger(LeaderboardService.name);
  private readonly CACHE_TTL = 300; // 5 minutes

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async getLeaderboard(type: LeaderboardType = 'coins', period: LeaderboardPeriod = 'all', limit = 50) {
    const cacheKey = `leaderboard:${type}:${period}:${limit}`;
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    let result: any[];

    switch (type) {
      case 'coins':
        result = await this.getCoinLeaderboard(period, limit);
        break;
      case 'wins':
        result = await this.getWinsLeaderboard(period, limit);
        break;
      case 'winrate':
        result = await this.getWinRateLeaderboard(period, limit);
        break;
      default:
        result = await this.getCoinLeaderboard(period, limit);
    }

    await this.redis.setJson(cacheKey, result, this.CACHE_TTL);
    return result;
  }

  private async getCoinLeaderboard(period: LeaderboardPeriod, limit: number) {
    if (period === 'all') {
      return this.prisma.user.findMany({
        where: { deletedAt: null, isBanned: false },
        select: {
          id: true,
          username: true,
          avatar: true,
          level: true,
          coins: true,
        },
        orderBy: { coins: 'desc' },
        take: limit,
      });
    }

    // For weekly/monthly, sum up coin transactions in period
    const dateFrom = this.getDateFrom(period);

    const results = await this.prisma.coinTransaction.groupBy({
      by: ['userId'],
      where: {
        createdAt: { gte: dateFrom },
        amount: { gt: 0 },
      },
      _sum: { amount: true },
      orderBy: { _sum: { amount: 'desc' } },
      take: limit,
    });

    const userIds = results.map((r) => r.userId);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null, isBanned: false },
      select: { id: true, username: true, avatar: true, level: true },
    });

    const userMap = new Map(users.map((u) => [u.id, u]));

    return results
      .filter((r) => userMap.has(r.userId))
      .map((r) => ({
        ...userMap.get(r.userId),
        coins: r._sum.amount || 0,
      }));
  }

  private async getWinsLeaderboard(period: LeaderboardPeriod, limit: number) {
    const dateFilter = period !== 'all' ? { gte: this.getDateFrom(period) } : undefined;

    const results = await this.prisma.coupon.groupBy({
      by: ['userId'],
      where: {
        status: 'WON',
        ...(dateFilter && { createdAt: dateFilter }),
      },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: limit,
    });

    const userIds = results.map((r) => r.userId);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null, isBanned: false },
      select: { id: true, username: true, avatar: true, level: true },
    });

    const userMap = new Map(users.map((u) => [u.id, u]));

    return results
      .filter((r) => userMap.has(r.userId))
      .map((r) => ({
        ...userMap.get(r.userId),
        wins: r._count.id,
      }));
  }

  private async getWinRateLeaderboard(period: LeaderboardPeriod, limit: number) {
    const dateFilter = period !== 'all' ? { gte: this.getDateFrom(period) } : undefined;

    const whereBase: any = {
      status: { in: ['WON', 'LOST'] },
      ...(dateFilter && { createdAt: dateFilter }),
    };

    // Get all users with at least 5 resolved coupons
    const allResults = await this.prisma.coupon.groupBy({
      by: ['userId'],
      where: whereBase,
      _count: { id: true },
      having: { id: { _count: { gte: 5 } } },
    });

    const userIds = allResults.map((r) => r.userId);
    if (userIds.length === 0) return [];

    // Get win counts for these users
    const winResults = await this.prisma.coupon.groupBy({
      by: ['userId'],
      where: { ...whereBase, status: 'WON', userId: { in: userIds } },
      _count: { id: true },
    });

    const winMap = new Map(winResults.map((r) => [r.userId, r._count.id]));
    const totalMap = new Map(allResults.map((r) => [r.userId, r._count.id]));

    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, deletedAt: null, isBanned: false },
      select: { id: true, username: true, avatar: true, level: true },
    });

    const userMap = new Map(users.map((u) => [u.id, u]));

    const ranked = userIds
      .filter((id) => userMap.has(id))
      .map((id) => {
        const total = totalMap.get(id) || 0;
        const wins = winMap.get(id) || 0;
        const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
        return {
          ...userMap.get(id),
          wins,
          totalBets: total,
          winRate,
        };
      })
      .sort((a, b) => b.winRate - a.winRate)
      .slice(0, limit);

    return ranked;
  }

  async getUserRank(userId: string, type: LeaderboardType = 'coins') {
    const leaderboard = await this.getLeaderboard(type, 'all', 1000) as any[];
    const index = leaderboard.findIndex((entry: any) => entry.id === userId);
    return { rank: index >= 0 ? index + 1 : null, type };
  }

  private getDateFrom(period: LeaderboardPeriod): Date {
    const now = new Date();
    if (period === 'weekly') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      return d;
    }
    if (period === 'monthly') {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 1);
      return d;
    }
    return new Date(0);
  }
}
