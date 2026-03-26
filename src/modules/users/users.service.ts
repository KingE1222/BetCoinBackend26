import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { SettingsService } from '../settings/settings.service';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private settings: SettingsService,
  ) {}

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        username: true,
        avatar: true,
        bio: true,
        coins: true,
        xp: true,
        level: true,
        referralCode: true,
        loginStreak: true,
        createdAt: true,
        _count: {
          select: {
            followers: true,
            following: true,
            coupons: true,
          },
        },
      },
    });

    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async getPublicProfile(userId: string, currentUserId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        username: true,
        avatar: true,
        bio: true,
        coins: true,
        xp: true,
        level: true,
        createdAt: true,
        _count: {
          select: {
            followers: true,
            following: true,
            coupons: true,
          },
        },
      },
    });

    if (!user) throw new NotFoundException('User not found');

    let isFollowing = false;
    if (currentUserId) {
      const follow = await this.prisma.follow.findUnique({
        where: {
          followerId_followingId: {
            followerId: currentUserId,
            followingId: userId,
          },
        },
      });
      isFollowing = !!follow;
    }

    return { ...user, isFollowing };
  }

  async getStats(userId: string) {
    const [totalBets, wonBets, totalCoins] = await Promise.all([
      this.prisma.coupon.count({ where: { userId } }),
      this.prisma.coupon.count({ where: { userId, status: 'WON' } }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { coins: true, xp: true, level: true },
      }),
    ]);

    const winRate = totalBets > 0 ? Math.round((wonBets / totalBets) * 100) : 0;

    return {
      totalBets,
      wonBets,
      lostBets: totalBets - wonBets,
      winRate,
      coins: totalCoins?.coins || 0,
      xp: totalCoins?.xp || 0,
      level: totalCoins?.level || 1,
    };
  }

  async updateProfile(userId: string, dto: UpdateUserDto) {
    if (dto.username) {
      const existing = await this.prisma.user.findFirst({
        where: {
          username: dto.username.toLowerCase(),
          id: { not: userId },
          deletedAt: null,
        },
      });
      if (existing) throw new ConflictException('Username already taken');
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.username && { username: dto.username.toLowerCase() }),
        ...(dto.bio !== undefined && { bio: dto.bio }),
        ...(dto.avatar !== undefined && { avatar: dto.avatar }),
        ...(dto.fcmToken !== undefined && { fcmToken: dto.fcmToken }),
      },
      select: {
        id: true,
        email: true,
        username: true,
        avatar: true,
        bio: true,
      },
    });
  }

  async follow(followerId: string, followingId: string) {
    if (followerId === followingId) {
      throw new BadRequestException('Cannot follow yourself');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: followingId, deletedAt: null },
    });
    if (!target) throw new NotFoundException('User not found');

    // Check if blocked
    const isBlocked = await this.prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: followingId, blockedId: followerId },
          { blockerId: followerId, blockedId: followingId },
        ],
      },
    });
    if (isBlocked) throw new BadRequestException('Cannot follow this user');

    try {
      await this.prisma.follow.create({
        data: { followerId, followingId },
      });

      // Award XP to the followed user
      const xpAmount = await this.settings.getNumber('xp_follow', 5);
      await this.addXP(followingId, xpAmount, 'FOLLOW', followerId);

      return { message: 'Successfully followed user' };
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictException('Already following this user');
      }
      throw error;
    }
  }

  async unfollow(followerId: string, followingId: string) {
    const follow = await this.prisma.follow.findUnique({
      where: {
        followerId_followingId: { followerId, followingId },
      },
    });

    if (!follow) throw new NotFoundException('Not following this user');

    await this.prisma.follow.delete({
      where: { id: follow.id },
    });

    return { message: 'Successfully unfollowed user' };
  }

  async getFollowers(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [followers, total] = await Promise.all([
      this.prisma.follow.findMany({
        where: { followingId: userId },
        include: {
          follower: {
            select: { id: true, username: true, avatar: true, level: true },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.follow.count({ where: { followingId: userId } }),
    ]);

    return {
      data: followers.map((f) => f.follower),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getFollowing(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [following, total] = await Promise.all([
      this.prisma.follow.findMany({
        where: { followerId: userId },
        include: {
          following: {
            select: { id: true, username: true, avatar: true, level: true },
          },
        },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.follow.count({ where: { followerId: userId } }),
    ]);

    return {
      data: following.map((f) => f.following),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async blockUser(blockerId: string, blockedId: string) {
    if (blockerId === blockedId) {
      throw new BadRequestException('Cannot block yourself');
    }

    // Remove any existing follow relationships
    await this.prisma.follow.deleteMany({
      where: {
        OR: [
          { followerId: blockerId, followingId: blockedId },
          { followerId: blockedId, followingId: blockerId },
        ],
      },
    });

    try {
      await this.prisma.block.create({
        data: { blockerId, blockedId },
      });
      return { message: 'User blocked' };
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictException('User already blocked');
      }
      throw error;
    }
  }

  async unblockUser(blockerId: string, blockedId: string) {
    const block = await this.prisma.block.findUnique({
      where: {
        blockerId_blockedId: { blockerId, blockedId },
      },
    });

    if (!block) throw new NotFoundException('User not blocked');

    await this.prisma.block.delete({ where: { id: block.id } });
    return { message: 'User unblocked' };
  }

  async dailyLogin(userId: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Check if already logged in today
    const existing = await this.prisma.dailyLogin.findUnique({
      where: {
        userId_date: { userId, date: today },
      },
    });

    if (existing) {
      return { alreadyClaimed: true, ...existing };
    }

    // Check yesterday's login for streak
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const yesterdayLogin = await this.prisma.dailyLogin.findUnique({
      where: {
        userId_date: { userId, date: yesterday },
      },
    });

    const streakCount = yesterdayLogin ? yesterdayLogin.streakCount + 1 : 1;

    // Calculate rewards
    const baseCoins = await this.settings.getNumber('daily_login_base_coins', 5);
    const streakBonusPerDay = await this.settings.getNumber('streak_bonus_coins_per_day', 1);
    const maxStreakBonus = await this.settings.getNumber('max_streak_bonus', 10);
    const xpLogin = await this.settings.getNumber('xp_login', 5);

    const streakBonus = Math.min((streakCount - 1) * streakBonusPerDay, maxStreakBonus);
    const totalCoins = baseCoins + streakBonus;

    // Create daily login record and update user in a transaction
    const [dailyLogin] = await this.prisma.$transaction([
      this.prisma.dailyLogin.create({
        data: {
          userId,
          date: today,
          streakCount,
          coinsEarned: totalCoins,
          xpEarned: xpLogin,
        },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          coins: { increment: totalCoins },
          loginStreak: streakCount,
          lastLoginAt: new Date(),
        },
      }),
      this.prisma.coinTransaction.create({
        data: {
          userId,
          amount: totalCoins,
          type: 'DAILY_LOGIN',
          description: `Daily login bonus (streak: ${streakCount})`,
        },
      }),
    ]);

    // Add XP
    await this.addXP(userId, xpLogin, 'LOGIN');

    return {
      alreadyClaimed: false,
      streakCount,
      coinsEarned: totalCoins,
      xpEarned: xpLogin,
    };
  }

  async addXP(userId: string, amount: number, type: string, referenceId?: string) {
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

    // Check for level up
    const newLevel = Math.floor(user.xp / xpPerLevel) + 1;
    if (newLevel > user.level) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { level: newLevel },
      });
    }
  }

  async searchUsers(query: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          OR: [
            { username: { contains: query.toLowerCase(), mode: 'insensitive' } },
          ],
          deletedAt: null,
          isBanned: false,
        },
        select: {
          id: true,
          username: true,
          avatar: true,
          level: true,
        },
        skip,
        take: limit,
      }),
      this.prisma.user.count({
        where: {
          OR: [
            { username: { contains: query.toLowerCase(), mode: 'insensitive' } },
          ],
          deletedAt: null,
          isBanned: false,
        },
      }),
    ]);

    return { data: users, total, page, totalPages: Math.ceil(total / limit) };
  }

  async addFavoriteTeam(userId: string, teamId: string) {
    try {
      await this.prisma.favoriteTeam.create({
        data: { userId, teamId },
      });
      return { message: 'Team added to favorites' };
    } catch (error: any) {
      if (error.code === 'P2002') throw new ConflictException('Team already in favorites');
      throw error;
    }
  }

  async removeFavoriteTeam(userId: string, teamId: string) {
    await this.prisma.favoriteTeam.deleteMany({
      where: { userId, teamId },
    });
    return { message: 'Team removed from favorites' };
  }

  async addFavoriteLeague(userId: string, leagueId: string) {
    try {
      await this.prisma.favoriteLeague.create({
        data: { userId, leagueId },
      });
      return { message: 'League added to favorites' };
    } catch (error: any) {
      if (error.code === 'P2002') throw new ConflictException('League already in favorites');
      throw error;
    }
  }

  async removeFavoriteLeague(userId: string, leagueId: string) {
    await this.prisma.favoriteLeague.deleteMany({
      where: { userId, leagueId },
    });
    return { message: 'League removed from favorites' };
  }

  async getFavorites(userId: string) {
    const [teams, leagues] = await Promise.all([
      this.prisma.favoriteTeam.findMany({
        where: { userId },
        include: { team: { select: { id: true, name: true, logo: true } } },
      }),
      this.prisma.favoriteLeague.findMany({
        where: { userId },
        include: { league: { select: { id: true, name: true, logo: true, country: true } } },
      }),
    ]);

    return {
      teams: teams.map((f) => f.team),
      leagues: leagues.map((f) => f.league),
    };
  }
}
