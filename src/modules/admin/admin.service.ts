import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { RedisService } from '../../redis/redis.service';
import { ManageUserDto } from './dto/manage-user.dto';
import { ManageLeagueDto } from './dto/manage-league.dto';

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    private prisma: PrismaService,
    private settingsService: SettingsService,
    private redis: RedisService,
  ) {}

  // ─── SETTINGS ────────────────────────────────
  async getAllSettings() {
    return this.settingsService.getAll();
  }

  async updateSetting(key: string, value: string, description?: string) {
    await this.settingsService.set(key, value, description);
    return { message: `Setting '${key}' updated` };
  }

  // ─── USERS ───────────────────────────────────
  async getUsers(page = 1, limit = 20, search?: string) {
    const skip = (page - 1) * limit;
    const where: any = { deletedAt: null };

    if (search) {
      where.OR = [
        { username: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          username: true,
          avatar: true,
          coins: true,
          xp: true,
          level: true,
          role: true,
          isActive: true,
          isBanned: true,
          createdAt: true,
          lastLoginAt: true,
          _count: { select: { coupons: true, followers: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { data: users, total, page, totalPages: Math.ceil(total / limit) };
  }

  async manageUser(userId: string, dto: ManageUserDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const data: any = {};
    if (dto.isBanned !== undefined) data.isBanned = dto.isBanned;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.role !== undefined) data.role = dto.role;

    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        isActive: true,
        isBanned: true,
      },
    });
  }

  // ─── LEAGUES ─────────────────────────────────
  async getAllLeagues(page = 1, limit = 50) {
    const skip = (page - 1) * limit;

    const [leagues, total] = await Promise.all([
      this.prisma.league.findMany({
        orderBy: [{ isActive: 'desc' }, { priority: 'desc' }, { name: 'asc' }],
        skip,
        take: limit,
      }),
      this.prisma.league.count(),
    ]);

    return { data: leagues, total, page, totalPages: Math.ceil(total / limit) };
  }

  async manageLeague(leagueId: string, dto: ManageLeagueDto) {
    const league = await this.prisma.league.findUnique({ where: { id: leagueId } });
    if (!league) throw new NotFoundException('League not found');

    const data: any = {};
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.priority !== undefined) data.priority = dto.priority;

    const updated = await this.prisma.league.update({
      where: { id: leagueId },
      data,
    });

    await this.redis.del('leagues:active');
    return updated;
  }

  // ─── REPORTS ─────────────────────────────────
  async getReports(page = 1, limit = 20, status?: string) {
    const skip = (page - 1) * limit;
    const where: any = {};
    if (status) where.status = status;

    const [reports, total] = await Promise.all([
      this.prisma.report.findMany({
        where,
        include: {
          reporter: { select: { id: true, username: true } },
          reportedUser: { select: { id: true, username: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.report.count({ where }),
    ]);

    return { data: reports, total, page, totalPages: Math.ceil(total / limit) };
  }

  async updateReportStatus(reportId: string, status: string) {
    const report = await this.prisma.report.findUnique({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found');

    return this.prisma.report.update({
      where: { id: reportId },
      data: { status: status as any },
    });
  }

  // ─── DASHBOARD STATS ────────────────────────
  async getDashboardStats() {
    const [totalUsers, activeUsers, totalCoupons, totalCoins, newUsersToday] = await Promise.all([
      this.prisma.user.count({ where: { deletedAt: null } }),
      this.prisma.user.count({
        where: {
          lastLoginAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
      this.prisma.coupon.count(),
      this.prisma.user.aggregate({ _sum: { coins: true } }),
      this.prisma.user.count({
        where: {
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
    ]);

    return {
      totalUsers,
      activeUsers,
      newUsersToday,
      totalCoupons,
      totalCoinsInCirculation: totalCoins._sum.coins || 0,
    };
  }
}
