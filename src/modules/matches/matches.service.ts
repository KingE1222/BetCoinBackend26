import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { SportmonksService } from './sportmonks.service';

@Injectable()
export class MatchesService {
  private readonly logger = new Logger(MatchesService.name);
  private readonly CACHE_TTL = 60; // 1 minute for matches

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private sportmonks: SportmonksService,
  ) {}

  async getUpcomingMatches(page = 1, limit = 20, leagueId?: string) {
    const cacheKey = `matches:upcoming:${page}:${limit}:${leagueId || 'all'}`;
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const skip = (page - 1) * limit;
    const where: any = {
      status: 'UPCOMING',
      startTime: { gt: new Date() },
      league: { isActive: true },
    };
    if (leagueId) where.leagueId = leagueId;

    const [matches, total] = await Promise.all([
      this.prisma.match.findMany({
        where,
        include: {
          homeTeam: { select: { id: true, name: true, shortName: true, logo: true } },
          awayTeam: { select: { id: true, name: true, shortName: true, logo: true } },
          league: { select: { id: true, name: true, logo: true, country: true } },
          _count: { select: { couponItems: true } },
        },
        orderBy: { startTime: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.match.count({ where }),
    ]);

    // Add prediction statistics for each match
    const matchesWithStats = await Promise.all(
      matches.map(async (match) => {
        const predictionStats = await this.getPredictionStats(match.id);
        return { ...match, predictionStats };
      }),
    );

    const result = {
      data: matchesWithStats,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };

    await this.redis.setJson(cacheKey, result, this.CACHE_TTL);
    return result;
  }

  async getLiveMatches() {
    const cacheKey = 'matches:live';
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const matches = await this.prisma.match.findMany({
      where: {
        status: 'LIVE',
        league: { isActive: true },
      },
      include: {
        homeTeam: { select: { id: true, name: true, shortName: true, logo: true } },
        awayTeam: { select: { id: true, name: true, shortName: true, logo: true } },
        league: { select: { id: true, name: true, logo: true, country: true } },
      },
      orderBy: { startTime: 'asc' },
    });

    await this.redis.setJson(cacheKey, matches, 30); // 30 seconds for live
    return matches;
  }

  async getMatchById(matchId: string) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        homeTeam: true,
        awayTeam: true,
        league: true,
      },
    });

    if (!match) return null;

    const predictionStats = await this.getPredictionStats(matchId);
    return { ...match, predictionStats };
  }

  async getFinishedMatches(page = 1, limit = 20, leagueId?: string) {
    const skip = (page - 1) * limit;
    const where: any = { status: 'FINISHED', league: { isActive: true } };
    if (leagueId) where.leagueId = leagueId;

    const [matches, total] = await Promise.all([
      this.prisma.match.findMany({
        where,
        include: {
          homeTeam: { select: { id: true, name: true, shortName: true, logo: true } },
          awayTeam: { select: { id: true, name: true, shortName: true, logo: true } },
          league: { select: { id: true, name: true, logo: true } },
        },
        orderBy: { startTime: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.match.count({ where }),
    ]);

    return { data: matches, total, page, totalPages: Math.ceil(total / limit) };
  }

  async getActiveLeagues() {
    const cacheKey = 'leagues:active';
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const leagues = await this.prisma.league.findMany({
      where: { isActive: true },
      orderBy: [{ priority: 'desc' }, { name: 'asc' }],
    });

    await this.redis.setJson(cacheKey, leagues, 300);
    return leagues;
  }

  async getPredictionStats(matchId: string) {
    const cacheKey = `match:predictions:${matchId}`;
    const cached = await this.redis.getJson(cacheKey);
    if (cached) return cached;

    const items = await this.prisma.couponItem.groupBy({
      by: ['prediction'],
      where: { matchId },
      _count: { prediction: true },
    });

    const total = items.reduce((sum, item) => sum + item._count.prediction, 0);
    const stats: Record<string, number> = {};

    for (const item of items) {
      stats[item.prediction] = total > 0 ? Math.round((item._count.prediction / total) * 100) : 0;
    }

    await this.redis.setJson(cacheKey, stats, 120);
    return stats;
  }

  async syncUpcomingMatches() {
    this.logger.log('Syncing upcoming matches...');

    const activeLeagues = await this.prisma.league.findMany({
      where: { isActive: true },
      select: { externalId: true },
    });

    if (activeLeagues.length === 0) return;

    const leagueIds = activeLeagues.map((l) => l.externalId);
    const today = new Date();
    const nextWeek = new Date(today);
    nextWeek.setDate(nextWeek.getDate() + 7);

    const dateFrom = today.toISOString().split('T')[0];
    const dateTo = nextWeek.toISOString().split('T')[0];

    try {
      const response = await this.sportmonks.getUpcomingFixtures(leagueIds, dateFrom, dateTo);
      if (!response.data) return;

      for (const fixture of response.data) {
        await this.upsertMatch(fixture);
      }

      // Invalidate cache
      await this.redis.deletePattern('matches:*');
      this.logger.log(`Synced ${response.data.length} upcoming matches`);
    } catch (error) {
      this.logger.error('Failed to sync upcoming matches:', error);
    }
  }

  async syncLiveMatches() {
    const activeLeagues = await this.prisma.league.findMany({
      where: { isActive: true },
      select: { externalId: true },
    });

    if (activeLeagues.length === 0) return;

    const leagueIds = activeLeagues.map((l) => l.externalId);

    try {
      const response = await this.sportmonks.getLiveFixtures(leagueIds);
      if (!response.data) return;

      // Update matches that went live
      const liveExternalIds = response.data.map((f: any) => f.id);

      // Mark matches as live
      if (liveExternalIds.length > 0) {
        await this.prisma.match.updateMany({
          where: {
            externalId: { in: liveExternalIds },
            status: 'UPCOMING',
          },
          data: { status: 'LIVE' },
        });
      }

      for (const fixture of response.data) {
        await this.updateLiveMatch(fixture);
      }

      await this.redis.deletePattern('matches:*');
    } catch (error) {
      this.logger.error('Failed to sync live matches:', error);
    }
  }

  async syncFinishedMatches() {
    this.logger.log('Syncing finished matches...');

    const activeLeagues = await this.prisma.league.findMany({
      where: { isActive: true },
      select: { externalId: true },
    });

    if (activeLeagues.length === 0) return;

    const leagueIds = activeLeagues.map((l) => l.externalId);
    const today = new Date().toISOString().split('T')[0];

    try {
      const response = await this.sportmonks.getFinishedFixtures(leagueIds, today);
      if (!response.data) return;

      const finishedMatchIds: string[] = [];

      for (const fixture of response.data) {
        const match = await this.updateFinishedMatch(fixture);
        if (match) finishedMatchIds.push(match.id);
      }

      await this.redis.deletePattern('matches:*');
      this.logger.log(`Synced ${finishedMatchIds.length} finished matches`);

      return finishedMatchIds;
    } catch (error) {
      this.logger.error('Failed to sync finished matches:', error);
      return [];
    }
  }

  async syncLeagues() {
    this.logger.log('Syncing leagues...');
    try {
      const response = await this.sportmonks.getLeagues();
      if (!response.data) return;

      for (const league of response.data) {
        await this.prisma.league.upsert({
          where: { externalId: league.id },
          update: {
            name: league.name,
            country: league.country?.data?.name || null,
            logo: league.image_path || null,
            season: league.current_season?.data?.name || null,
          },
          create: {
            externalId: league.id,
            name: league.name,
            country: league.country?.data?.name || null,
            logo: league.image_path || null,
            season: league.current_season?.data?.name || null,
            isActive: false,
          },
        });
      }

      await this.redis.del('leagues:active');
      this.logger.log(`Synced ${response.data.length} leagues`);
    } catch (error) {
      this.logger.error('Failed to sync leagues:', error);
    }
  }

  private async upsertMatch(fixture: any) {
    const participants = fixture.participants || [];
    const homeParticipant = participants.find((p: any) => p.meta?.location === 'home');
    const awayParticipant = participants.find((p: any) => p.meta?.location === 'away');

    if (!homeParticipant || !awayParticipant) return;

    // Ensure teams exist
    const homeTeam = await this.prisma.team.upsert({
      where: { externalId: homeParticipant.id },
      update: { name: homeParticipant.name, logo: homeParticipant.image_path },
      create: {
        externalId: homeParticipant.id,
        name: homeParticipant.name,
        shortName: homeParticipant.short_code || null,
        logo: homeParticipant.image_path || null,
      },
    });

    const awayTeam = await this.prisma.team.upsert({
      where: { externalId: awayParticipant.id },
      update: { name: awayParticipant.name, logo: awayParticipant.image_path },
      create: {
        externalId: awayParticipant.id,
        name: awayParticipant.name,
        shortName: awayParticipant.short_code || null,
        logo: awayParticipant.image_path || null,
      },
    });

    // Get league
    const league = await this.prisma.league.findUnique({
      where: { externalId: fixture.league_id },
    });
    if (!league) return;

    // Parse odds
    const odds = fixture.odds ? this.sportmonks.parseOdds(fixture.odds) : null;

    return this.prisma.match.upsert({
      where: { externalId: fixture.id },
      update: {
        startTime: new Date(fixture.starting_at),
        odds: odds || undefined,
        stats: fixture.statistics || undefined,
      },
      create: {
        externalId: fixture.id,
        leagueId: league.id,
        homeTeamId: homeTeam.id,
        awayTeamId: awayTeam.id,
        startTime: new Date(fixture.starting_at),
        status: 'UPCOMING',
        odds: odds || undefined,
      },
    });
  }

  private async updateLiveMatch(fixture: any) {
    const scores = fixture.scores || [];
    let homeScore = 0;
    let awayScore = 0;

    for (const score of scores) {
      if (score.description === 'CURRENT') {
        if (score.score?.participant === 'home') homeScore = score.score.goals;
        if (score.score?.participant === 'away') awayScore = score.score.goals;
      }
    }

    await this.prisma.match.updateMany({
      where: { externalId: fixture.id },
      data: {
        status: 'LIVE',
        homeScore,
        awayScore,
        minute: fixture.time?.minute || null,
        stats: fixture.statistics || undefined,
      },
    });
  }

  private async updateFinishedMatch(fixture: any) {
    const scores = fixture.scores || [];
    let homeScore = 0;
    let awayScore = 0;

    for (const score of scores) {
      if (score.description === 'CURRENT') {
        if (score.score?.participant === 'home') homeScore = score.score.goals;
        if (score.score?.participant === 'away') awayScore = score.score.goals;
      }
    }

    const match = await this.prisma.match.findUnique({
      where: { externalId: fixture.id },
    });

    if (!match || match.status === 'FINISHED') return null;

    return this.prisma.match.update({
      where: { externalId: fixture.id },
      data: {
        status: 'FINISHED',
        homeScore,
        awayScore,
      },
    });
  }
}
