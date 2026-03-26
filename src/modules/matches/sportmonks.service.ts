import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface SportmonksResponse<T> {
  data: T;
  pagination?: {
    count: number;
    per_page: number;
    current_page: number;
    next_page: string | null;
    has_more: boolean;
  };
}

@Injectable()
export class SportmonksService {
  private readonly logger = new Logger(SportmonksService.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(private configService: ConfigService) {
    this.baseUrl = this.configService.get<string>('SPORTMONKS_BASE_URL', 'https://api.sportmonks.com/v3/football');
    this.apiKey = this.configService.get<string>('SPORTMONKS_API_KEY', '');
  }

  private async fetch<T>(endpoint: string, params: Record<string, string> = {}): Promise<SportmonksResponse<T>> {
    const url = new URL(`${this.baseUrl}${endpoint}`);
    url.searchParams.set('api_token', this.apiKey);
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

    try {
      const response = await fetch(url.toString());
      if (!response.ok) {
        throw new Error(`Sportmonks API error: ${response.status} ${response.statusText}`);
      }
      return response.json();
    } catch (error) {
      this.logger.error(`Failed to fetch ${endpoint}:`, error);
      throw error;
    }
  }

  async getLeagues() {
    return this.fetch<any[]>('/leagues', {
      include: 'country',
    });
  }

  async getUpcomingFixtures(leagueIds: number[], dateFrom: string, dateTo: string) {
    return this.fetch<any[]>('/fixtures', {
      'filters[fixtureLeagueIds]': leagueIds.join(','),
      'filters[fixtureStartDateFrom]': dateFrom,
      'filters[fixtureStartDateTo]': dateTo,
      include: 'participants;odds;league',
      per_page: '100',
    });
  }

  async getLiveFixtures(leagueIds: number[]) {
    return this.fetch<any[]>('/livescores/inplay', {
      'filters[fixtureLeagueIds]': leagueIds.join(','),
      include: 'participants;scores;events;statistics;league',
    });
  }

  async getFixtureById(fixtureId: number) {
    return this.fetch<any>(`/fixtures/${fixtureId}`, {
      include: 'participants;odds;scores;events;statistics;league',
    });
  }

  async getFixtureOdds(fixtureId: number) {
    return this.fetch<any[]>(`/fixtures/${fixtureId}/odds`, {
      'filters[oddMarketIds]': '1,12', // 1X2 and Over/Under 2.5
    });
  }

  async getFinishedFixtures(leagueIds: number[], date: string) {
    return this.fetch<any[]>('/fixtures', {
      'filters[fixtureLeagueIds]': leagueIds.join(','),
      'filters[fixtureStartDate]': date,
      'filters[fixtureStatuses]': 'FT,AET,FT_PEN',
      include: 'participants;scores;league',
      per_page: '100',
    });
  }

  async getTeamsByLeague(leagueId: number, seasonId: number) {
    return this.fetch<any[]>(`/teams/seasons/${seasonId}`, {
      include: 'league',
    });
  }

  parseOdds(oddsData: any[]): { home: number; draw: number; away: number; over25: number; under25: number } | null {
    try {
      const result = { home: 0, draw: 0, away: 0, over25: 0, under25: 0 };

      for (const market of oddsData) {
        if (market.market_id === 1) {
          // 1X2 market
          for (const odd of market.odds || []) {
            if (odd.label === '1' || odd.label === 'Home') result.home = parseFloat(odd.value);
            if (odd.label === 'X' || odd.label === 'Draw') result.draw = parseFloat(odd.value);
            if (odd.label === '2' || odd.label === 'Away') result.away = parseFloat(odd.value);
          }
        }
        if (market.market_id === 12) {
          // Over/Under 2.5
          for (const odd of market.odds || []) {
            if (odd.label === 'Over' || odd.label === 'Over 2.5') result.over25 = parseFloat(odd.value);
            if (odd.label === 'Under' || odd.label === 'Under 2.5') result.under25 = parseFloat(odd.value);
          }
        }
      }

      if (result.home === 0 && result.draw === 0 && result.away === 0) return null;
      return result;
    } catch {
      return null;
    }
  }
}
