import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);
  private readonly CACHE_PREFIX = 'settings:';
  private readonly CACHE_TTL = 300; // 5 minutes

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async get(key: string): Promise<string | null> {
    // Try cache first
    const cached = await this.redis.get(`${this.CACHE_PREFIX}${key}`);
    if (cached !== null) return cached;

    // Fetch from DB
    const setting = await this.prisma.settings.findUnique({ where: { key } });
    if (!setting) return null;

    // Cache the result
    await this.redis.setex(`${this.CACHE_PREFIX}${key}`, this.CACHE_TTL, setting.value);

    return setting.value;
  }

  async getNumber(key: string, defaultValue: number = 0): Promise<number> {
    const value = await this.get(key);
    if (value === null) return defaultValue;
    const parsed = parseFloat(value);
    return isNaN(parsed) ? defaultValue : parsed;
  }

  async set(key: string, value: string, description?: string): Promise<void> {
    await this.prisma.settings.upsert({
      where: { key },
      update: { value, description },
      create: { key, value, description },
    });

    // Invalidate cache
    await this.redis.del(`${this.CACHE_PREFIX}${key}`);
  }

  async getAll() {
    return this.prisma.settings.findMany({
      orderBy: { key: 'asc' },
    });
  }

  async invalidateCache(key?: string) {
    if (key) {
      await this.redis.del(`${this.CACHE_PREFIX}${key}`);
    } else {
      await this.redis.deletePattern(`${this.CACHE_PREFIX}*`);
    }
  }
}
