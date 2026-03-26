import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private prisma: PrismaService) {}

  async create(
    userId: string,
    type: string,
    title: string,
    message: string,
    data?: Record<string, any>,
  ) {
    const notification = await this.prisma.notification.create({
      data: {
        userId,
        type: type as any,
        title,
        message,
        data: data || undefined,
      },
    });

    // TODO: Send push notification via Firebase when implemented
    // await this.sendPushNotification(userId, title, message, data);

    return notification;
  }

  async getNotifications(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [notifications, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where: { userId } }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    return {
      data: notifications,
      total,
      unreadCount,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    await this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { isRead: true },
    });
    return { message: 'Notification marked as read' };
  }

  async markAllAsRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { message: 'All notifications marked as read' };
  }

  async getUnreadCount(userId: string) {
    const count = await this.prisma.notification.count({
      where: { userId, isRead: false },
    });
    return { unreadCount: count };
  }

  async deleteNotification(userId: string, notificationId: string) {
    await this.prisma.notification.deleteMany({
      where: { id: notificationId, userId },
    });
    return { message: 'Notification deleted' };
  }

  // Notification helper methods for different events
  async notifyCouponWon(userId: string, couponId: string, winnings: number) {
    return this.create(userId, 'COUPON_WON', 'Coupon Won!', `Your coupon won ${winnings.toFixed(2)} coins!`, { couponId, winnings });
  }

  async notifyCouponLost(userId: string, couponId: string) {
    return this.create(userId, 'COUPON_LOST', 'Coupon Lost', 'Your coupon did not win. Better luck next time!', { couponId });
  }

  async notifyNewFollower(userId: string, followerUsername: string, followerId: string) {
    return this.create(userId, 'NEW_FOLLOWER', 'New Follower', `${followerUsername} started following you`, { followerId });
  }

  async notifyNewLike(userId: string, likerUsername: string, couponId: string) {
    return this.create(userId, 'NEW_LIKE', 'New Like', `${likerUsername} liked your coupon`, { couponId });
  }

  async notifyNewComment(userId: string, commenterUsername: string, couponId: string) {
    return this.create(userId, 'NEW_COMMENT', 'New Comment', `${commenterUsername} commented on your coupon`, { couponId });
  }

  async notifyReferralSignup(userId: string, referredUsername: string) {
    return this.create(userId, 'REFERRAL_SIGNUP', 'New Referral', `${referredUsername} signed up with your referral code!`, {});
  }

  async notifyReferralEarning(userId: string, amount: number, level: number) {
    return this.create(userId, 'REFERRAL_EARNING', 'Referral Earning', `You earned ${amount.toFixed(2)} coins from a level ${level} referral!`, { amount, level });
  }

  async notifyAchievement(userId: string, achievementName: string, achievementId: string) {
    return this.create(userId, 'ACHIEVEMENT_UNLOCKED', 'Achievement Unlocked!', `You unlocked: ${achievementName}`, { achievementId });
  }
}
