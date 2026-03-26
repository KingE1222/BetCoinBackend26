import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { CreateReportDto } from './dto/report.dto';

@Injectable()
export class SocialService {
  private readonly logger = new Logger(SocialService.name);

  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
  ) {}

  async likeCoupon(userId: string, couponId: string) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id: couponId },
      select: { id: true, isPublic: true, userId: true },
    });
    if (!coupon) throw new NotFoundException('Coupon not found');
    if (!coupon.isPublic) throw new ForbiddenException('Coupon is private');

    try {
      await this.prisma.like.create({
        data: { userId, couponId },
      });

      // Award XP to coupon owner
      if (coupon.userId !== userId) {
        const xpAmount = await this.settings.getNumber('xp_like_received', 2);
        await this.prisma.xPTransaction.create({
          data: {
            userId: coupon.userId,
            amount: xpAmount,
            type: 'LIKE_RECEIVED',
            referenceId: couponId,
          },
        });
        await this.prisma.user.update({
          where: { id: coupon.userId },
          data: { xp: { increment: xpAmount } },
        });
      }

      const likeCount = await this.prisma.like.count({ where: { couponId } });
      return { liked: true, likeCount };
    } catch (error: any) {
      if (error.code === 'P2002') {
        throw new ConflictException('Already liked');
      }
      throw error;
    }
  }

  async unlikeCoupon(userId: string, couponId: string) {
    const like = await this.prisma.like.findUnique({
      where: { userId_couponId: { userId, couponId } },
    });
    if (!like) throw new NotFoundException('Like not found');

    await this.prisma.like.delete({ where: { id: like.id } });

    const likeCount = await this.prisma.like.count({ where: { couponId } });
    return { liked: false, likeCount };
  }

  async addComment(userId: string, couponId: string, dto: CreateCommentDto) {
    const coupon = await this.prisma.coupon.findUnique({
      where: { id: couponId },
      select: { id: true, isPublic: true, userId: true },
    });
    if (!coupon) throw new NotFoundException('Coupon not found');
    if (!coupon.isPublic) throw new ForbiddenException('Coupon is private');

    const comment = await this.prisma.comment.create({
      data: { userId, couponId, content: dto.content },
      include: {
        user: { select: { id: true, username: true, avatar: true, level: true } },
      },
    });

    // Award XP for commenting
    if (coupon.userId !== userId) {
      const xpAmount = await this.settings.getNumber('xp_comment', 3);
      await this.prisma.xPTransaction.create({
        data: { userId, amount: xpAmount, type: 'COMMENT', referenceId: couponId },
      });
      await this.prisma.user.update({
        where: { id: userId },
        data: { xp: { increment: xpAmount } },
      });
    }

    return comment;
  }

  async deleteComment(userId: string, commentId: string) {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    if (comment.userId !== userId) throw new ForbiddenException('Not your comment');

    await this.prisma.comment.update({
      where: { id: commentId },
      data: { deletedAt: new Date() },
    });

    return { message: 'Comment deleted' };
  }

  async getComments(couponId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [comments, total] = await Promise.all([
      this.prisma.comment.findMany({
        where: { couponId, deletedAt: null },
        include: {
          user: { select: { id: true, username: true, avatar: true, level: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.comment.count({ where: { couponId, deletedAt: null } }),
    ]);

    return { data: comments, total, page, totalPages: Math.ceil(total / limit) };
  }

  async getGlobalFeed(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    // Get blocked user IDs
    const blocks = await this.prisma.block.findMany({
      where: {
        OR: [{ blockerId: userId }, { blockedId: userId }],
      },
      select: { blockerId: true, blockedId: true },
    });

    const blockedIds = blocks.map((b) =>
      b.blockerId === userId ? b.blockedId : b.blockerId,
    );

    const where: any = {
      isPublic: true,
      userId: { notIn: blockedIds },
      user: { deletedAt: null, isBanned: false },
    };

    const [coupons, total] = await Promise.all([
      this.prisma.coupon.findMany({
        where,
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
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.coupon.count({ where }),
    ]);

    // Add isLiked flag
    const couponIds = coupons.map((c) => c.id);
    const userLikes = await this.prisma.like.findMany({
      where: { userId, couponId: { in: couponIds } },
      select: { couponId: true },
    });
    const likedSet = new Set(userLikes.map((l) => l.couponId));

    const data = coupons.map((c) => ({ ...c, isLiked: likedSet.has(c.id) }));

    return { data, total, page, totalPages: Math.ceil(total / limit) };
  }

  async getFollowingFeed(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    // Get IDs of users being followed
    const following = await this.prisma.follow.findMany({
      where: { followerId: userId },
      select: { followingId: true },
    });
    const followingIds = following.map((f) => f.followingId);

    if (followingIds.length === 0) {
      return { data: [], total: 0, page, totalPages: 0 };
    }

    const where = {
      isPublic: true,
      userId: { in: followingIds },
    };

    const [coupons, total] = await Promise.all([
      this.prisma.coupon.findMany({
        where,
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
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.coupon.count({ where }),
    ]);

    const couponIds = coupons.map((c) => c.id);
    const userLikes = await this.prisma.like.findMany({
      where: { userId, couponId: { in: couponIds } },
      select: { couponId: true },
    });
    const likedSet = new Set(userLikes.map((l) => l.couponId));

    const data = coupons.map((c) => ({ ...c, isLiked: likedSet.has(c.id) }));

    return { data, total, page, totalPages: Math.ceil(total / limit) };
  }

  async createReport(userId: string, dto: CreateReportDto) {
    if (userId === dto.reportedUserId) {
      throw new BadRequestException('Cannot report yourself');
    }

    await this.prisma.report.create({
      data: {
        reporterId: userId,
        reportedUserId: dto.reportedUserId,
        type: dto.type as any,
        referenceId: dto.referenceId,
        reason: dto.reason,
      },
    });

    return { message: 'Report submitted' };
  }
}
