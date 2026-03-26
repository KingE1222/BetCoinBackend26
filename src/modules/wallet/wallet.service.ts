import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  async getBalance(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { coins: true, xp: true, level: true },
    });

    return {
      coins: user?.coins || 0,
      xp: user?.xp || 0,
      level: user?.level || 1,
    };
  }

  async getTransactionHistory(
    userId: string,
    page = 1,
    limit = 20,
    type?: string,
  ) {
    const skip = (page - 1) * limit;
    const where: any = { userId };
    if (type) where.type = type;

    const [transactions, total] = await Promise.all([
      this.prisma.coinTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.coinTransaction.count({ where }),
    ]);

    return {
      data: transactions,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getXPHistory(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [transactions, total] = await Promise.all([
      this.prisma.xPTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.xPTransaction.count({ where: { userId } }),
    ]);

    return {
      data: transactions,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async addCoins(
    userId: string,
    amount: number,
    type: 'WIN' | 'REFERRAL' | 'BONUS' | 'DAILY_LOGIN' | 'ACHIEVEMENT',
    description?: string,
    referenceId?: string,
    referenceType?: string,
  ) {
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { coins: { increment: amount } },
      }),
      this.prisma.coinTransaction.create({
        data: {
          userId,
          amount,
          type,
          description,
          referenceId,
          referenceType,
        },
      }),
    ]);
  }

  async getBonuses(userId: string) {
    return this.prisma.userBonus.findMany({
      where: {
        userId,
        isUsed: false,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getDailyLoginHistory(userId: string, limit = 30) {
    return this.prisma.dailyLogin.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      take: limit,
    });
  }
}
