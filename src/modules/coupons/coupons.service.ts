import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { SettingsService } from '../settings/settings.service';
import { CreateCouponDto } from './dto/create-coupon.dto';

@Injectable()
export class CouponsService {
  private readonly logger = new Logger(CouponsService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private settings: SettingsService,
  ) {}

  async createCoupon(userId: string, dto: CreateCouponDto) {
    // Check daily coupon limit
    await this.checkCouponLimit(userId);

    // Validate match count
    const maxMatches = await this.settings.getNumber('max_matches_per_coupon', 10);
    const minMatches = await this.settings.getNumber('min_matches_per_coupon', 1);

    if (dto.items.length < minMatches || dto.items.length > maxMatches) {
      throw new BadRequestException(`Coupon must contain between ${minMatches} and ${maxMatches} matches`);
    }

    // Check for duplicate matches
    const matchIds = dto.items.map((item) => item.matchId);
    if (new Set(matchIds).size !== matchIds.length) {
      throw new BadRequestException('Duplicate matches in coupon');
    }

    // Validate all matches are upcoming and have odds
    const matches = await this.prisma.match.findMany({
      where: { id: { in: matchIds } },
    });

    if (matches.length !== matchIds.length) {
      throw new BadRequestException('One or more matches not found');
    }

    for (const match of matches) {
      if (match.status !== 'UPCOMING') {
        throw new BadRequestException(`Match ${match.id} is not available for betting`);
      }
      if (match.startTime <= new Date()) {
        throw new BadRequestException(`Match ${match.id} has already started`);
      }
      if (!match.odds) {
        throw new BadRequestException(`Match ${match.id} has no odds available`);
      }
    }

    // Calculate odds for each item
    let totalOdds = 1;
    const itemsWithOdds = dto.items.map((item) => {
      const match = matches.find((m) => m.id === item.matchId)!;
      const odds = match.odds as any;
      let itemOdds: number;

      switch (item.prediction) {
        case 'HOME_WIN': itemOdds = odds.home; break;
        case 'DRAW': itemOdds = odds.draw; break;
        case 'AWAY_WIN': itemOdds = odds.away; break;
        case 'OVER_2_5': itemOdds = odds.over25; break;
        case 'UNDER_2_5': itemOdds = odds.under25; break;
        default: throw new BadRequestException('Invalid prediction type');
      }

      if (!itemOdds || itemOdds <= 0) {
        throw new BadRequestException(`No odds available for ${item.prediction} on match ${item.matchId}`);
      }

      totalOdds *= itemOdds;
      return { ...item, odds: itemOdds };
    });

    // Check max total odds
    const maxTotalOdds = await this.settings.getNumber('max_total_odds', 1500);
    if (totalOdds > maxTotalOdds) {
      throw new BadRequestException(`Total odds (${totalOdds.toFixed(2)}) exceeds maximum (${maxTotalOdds})`);
    }

    // Handle bonus multiplier
    let bonusMultiplier = 1.0;
    if (dto.bonusId) {
      const bonus = await this.prisma.userBonus.findFirst({
        where: {
          id: dto.bonusId,
          userId,
          type: 'MULTIPLIER',
          isUsed: false,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      });

      if (!bonus) {
        throw new BadRequestException('Invalid or expired bonus');
      }

      bonusMultiplier = bonus.value;

      // Mark bonus as used
      await this.prisma.userBonus.update({
        where: { id: bonus.id },
        data: { isUsed: true },
      });
    }

    const potentialWinnings = totalOdds * bonusMultiplier;

    // Create coupon with items
    const coupon = await this.prisma.coupon.create({
      data: {
        userId,
        totalOdds: Math.round(totalOdds * 100) / 100,
        bonusMultiplier,
        potentialWinnings: Math.round(potentialWinnings * 100) / 100,
        isPublic: dto.isPublic ?? true,
        items: {
          create: itemsWithOdds.map((item) => ({
            matchId: item.matchId,
            prediction: item.prediction as any,
            odds: item.odds,
          })),
        },
      },
      include: {
        items: {
          include: {
            match: {
              include: {
                homeTeam: { select: { id: true, name: true, logo: true } },
                awayTeam: { select: { id: true, name: true, logo: true } },
              },
            },
          },
        },
      },
    });

    // Award XP for creating coupon
    const xpAmount = await this.settings.getNumber('xp_coupon_created', 10);
    await this.addXP(userId, xpAmount, 'COUPON_CREATED', coupon.id);

    return coupon;
  }

  async copyCoupon(userId: string, couponId: string, bonusId?: string) {
    const original = await this.prisma.coupon.findUnique({
      where: { id: couponId },
      include: { items: true },
    });

    if (!original) throw new NotFoundException('Coupon not found');
    if (!original.isPublic) throw new ForbiddenException('This coupon is private');
    if (original.userId === userId) throw new BadRequestException('Cannot copy your own coupon');

    // Check if all matches are still upcoming
    const matchIds = original.items.map((item) => item.matchId);
    const matches = await this.prisma.match.findMany({
      where: { id: { in: matchIds }, status: 'UPCOMING', startTime: { gt: new Date() } },
    });

    if (matches.length !== matchIds.length) {
      throw new BadRequestException('Some matches in this coupon are no longer available');
    }

    // Check daily limit
    await this.checkCouponLimit(userId);

    // Handle bonus
    let bonusMultiplier = 1.0;
    if (bonusId) {
      const bonus = await this.prisma.userBonus.findFirst({
        where: {
          id: bonusId,
          userId,
          type: 'MULTIPLIER',
          isUsed: false,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      });
      if (bonus) {
        bonusMultiplier = bonus.value;
        await this.prisma.userBonus.update({
          where: { id: bonus.id },
          data: { isUsed: true },
        });
      }
    }

    const potentialWinnings = original.totalOdds * bonusMultiplier;

    const coupon = await this.prisma.coupon.create({
      data: {
        userId,
        totalOdds: original.totalOdds,
        bonusMultiplier,
        potentialWinnings: Math.round(potentialWinnings * 100) / 100,
        copiedFromId: original.id,
        items: {
          create: original.items.map((item) => ({
            matchId: item.matchId,
            prediction: item.prediction,
            odds: item.odds,
          })),
        },
      },
      include: {
        items: {
          include: {
            match: {
              include: {
                homeTeam: { select: { id: true, name: true, logo: true } },
                awayTeam: { select: { id: true, name: true, logo: true } },
              },
            },
          },
        },
      },
    });

    return coupon;
  }

  async getUserCoupons(userId: string, page = 1, limit = 20, status?: string) {
    const skip = (page - 1) * limit;
    const where: any = { userId };
    if (status) where.status = status;

    const [coupons, total] = await Promise.all([
      this.prisma.coupon.findMany({
        where,
        include: {
          items: {
            include: {
              match: {
                include: {
                  homeTeam: { select: { id: true, name: true, logo: true } },
                  awayTeam: { select: { id: true, name: true, logo: true } },
                  league: { select: { id: true, name: true, logo: true } },
                },
              },
            },
          },
          _count: { select: { likes: true, comments: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.coupon.count({ where }),
    ]);

    return { data: coupons, total, page, totalPages: Math.ceil(total / limit) };
  }

  async getCouponById(couponId: string, userId?: string) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id: couponId },
      include: {
        user: { select: { id: true, username: true, avatar: true, level: true } },
        items: {
          include: {
            match: {
              include: {
                homeTeam: { select: { id: true, name: true, logo: true } },
                awayTeam: { select: { id: true, name: true, logo: true } },
                league: { select: { id: true, name: true, logo: true } },
              },
            },
          },
        },
        _count: { select: { likes: true, comments: true, copies: true } },
      },
    });

    if (!coupon) throw new NotFoundException('Coupon not found');
    if (!coupon.isPublic && coupon.userId !== userId) {
      throw new ForbiddenException('This coupon is private');
    }

    let isLiked = false;
    if (userId) {
      const like = await this.prisma.like.findUnique({
        where: { userId_couponId: { userId, couponId } },
      });
      isLiked = !!like;
    }

    return { ...coupon, isLiked };
  }

  async evaluateMatchCoupons(matchId: string) {
    this.logger.log(`Evaluating coupons for match ${matchId}`);

    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
    });

    if (!match || match.status !== 'FINISHED') return;

    // Determine the correct prediction
    const homeScore = match.homeScore ?? 0;
    const awayScore = match.awayScore ?? 0;
    const totalGoals = homeScore + awayScore;

    let correctPrediction: string;
    if (homeScore > awayScore) correctPrediction = 'HOME_WIN';
    else if (homeScore < awayScore) correctPrediction = 'AWAY_WIN';
    else correctPrediction = 'DRAW';

    // Update all coupon items for this match
    const items = await this.prisma.couponItem.findMany({
      where: { matchId, result: 'PENDING' },
    });

    for (const item of items) {
      let won = false;

      if (item.prediction === correctPrediction) {
        won = true;
      } else if (item.prediction === 'OVER_2_5' && totalGoals > 2.5) {
        won = true;
      } else if (item.prediction === 'UNDER_2_5' && totalGoals < 2.5) {
        won = true;
      }

      await this.prisma.couponItem.update({
        where: { id: item.id },
        data: { result: won ? 'WON' : 'LOST' },
      });
    }

    // Now check if any coupons are fully resolved
    const affectedCouponIds = [...new Set(items.map((i) => i.couponId))];

    for (const couponId of affectedCouponIds) {
      await this.evaluateCoupon(couponId);
    }
  }

  async evaluateCoupon(couponId: string) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id: couponId },
      include: { items: true },
    });

    if (!coupon || coupon.status === 'WON' || coupon.status === 'LOST') return;

    const allResolved = coupon.items.every((item) => item.result !== 'PENDING');
    if (!allResolved) {
      // Check if any item lost (coupon is lost)
      const anyLost = coupon.items.some((item) => item.result === 'LOST');
      if (anyLost) {
        await this.prisma.coupon.update({
          where: { id: couponId },
          data: { status: 'LOST' },
        });
        return;
      }
      // Still pending items, mark as PENDING
      await this.prisma.coupon.update({
        where: { id: couponId },
        data: { status: 'PENDING' },
      });
      return;
    }

    const allWon = coupon.items.every((item) => item.result === 'WON');

    if (allWon) {
      // Coupon WON!
      await this.prisma.coupon.update({
        where: { id: couponId },
        data: { status: 'WON' },
      });

      // Award coins to user
      const winnings = coupon.potentialWinnings;
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: coupon.userId },
          data: { coins: { increment: winnings } },
        }),
        this.prisma.coinTransaction.create({
          data: {
            userId: coupon.userId,
            amount: winnings,
            type: 'WIN',
            referenceId: couponId,
            referenceType: 'coupon',
            description: `Won coupon with odds ${coupon.totalOdds}`,
          },
        }),
      ]);

      // If this coupon was copied, award XP to original creator
      if (coupon.copiedFromId) {
        const original = await this.prisma.coupon.findUnique({
          where: { id: coupon.copiedFromId },
          select: { userId: true },
        });
        if (original) {
          const xpAmount = await this.settings.getNumber('xp_coupon_copied_win', 25);
          await this.addXP(original.userId, xpAmount, 'COUPON_COPIED_WIN', couponId);
        }
      }

      this.logger.log(`Coupon ${couponId} WON. User ${coupon.userId} earned ${winnings} coins`);

      return { couponId, userId: coupon.userId, winnings };
    } else {
      await this.prisma.coupon.update({
        where: { id: couponId },
        data: { status: 'LOST' },
      });
    }
  }

  async getRemainingCoupons(userId: string) {
    const maxPerDay = await this.settings.getNumber('max_coupons_per_day', 3);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayCount = await this.prisma.coupon.count({
      where: {
        userId,
        createdAt: { gte: today, lt: tomorrow },
      },
    });

    // Check for bonus coupon slots
    const bonusSlots = await this.prisma.userBonus.count({
      where: {
        userId,
        type: 'EXTRA_COUPON',
        isUsed: false,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    });

    const totalAllowed = maxPerDay + bonusSlots;
    const remaining = Math.max(0, totalAllowed - todayCount);

    return { remaining, used: todayCount, total: totalAllowed };
  }

  private async checkCouponLimit(userId: string) {
    const { remaining } = await this.getRemainingCoupons(userId);

    if (remaining <= 0) {
      throw new BadRequestException('Daily coupon limit reached');
    }

    // If using bonus slot, mark one as used
    const maxPerDay = await this.settings.getNumber('max_coupons_per_day', 3);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const todayCount = await this.prisma.coupon.count({
      where: {
        userId,
        createdAt: { gte: today, lt: tomorrow },
      },
    });

    if (todayCount >= maxPerDay) {
      // Need to use a bonus slot
      const bonus = await this.prisma.userBonus.findFirst({
        where: {
          userId,
          type: 'EXTRA_COUPON',
          isUsed: false,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: 'asc' },
      });

      if (bonus) {
        await this.prisma.userBonus.update({
          where: { id: bonus.id },
          data: { isUsed: true },
        });
      }
    }
  }

  private async addXP(userId: string, amount: number, type: string, referenceId?: string) {
    const xpPerLevel = await this.settings.getNumber('xp_per_level', 100);

    await this.prisma.xPTransaction.create({
      data: {
        userId,
        amount,
        type: type as any,
        referenceId,
      },
    });

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { xp: { increment: amount } },
    });

    const newLevel = Math.floor(user.xp / xpPerLevel) + 1;
    if (newLevel > user.level) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { level: newLevel },
      });
    }
  }
}
