import { Controller, Get, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { MatchesService } from './matches.service';
import { QueryMatchesDto } from './dto/query-matches.dto';

@ApiTags('Matches')
@ApiBearerAuth()
@Controller('matches')
export class MatchesController {
  constructor(private matchesService: MatchesService) {}

  @Get('upcoming')
  @ApiOperation({ summary: 'Get upcoming matches' })
  async getUpcoming(@Query() query: QueryMatchesDto) {
    return this.matchesService.getUpcomingMatches(query.page, query.limit, query.leagueId);
  }

  @Get('live')
  @ApiOperation({ summary: 'Get live matches' })
  async getLive() {
    return this.matchesService.getLiveMatches();
  }

  @Get('finished')
  @ApiOperation({ summary: 'Get finished matches' })
  async getFinished(@Query() query: QueryMatchesDto) {
    return this.matchesService.getFinishedMatches(query.page, query.limit, query.leagueId);
  }

  @Get('leagues')
  @ApiOperation({ summary: 'Get active leagues' })
  async getLeagues() {
    return this.matchesService.getActiveLeagues();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get match details' })
  async getMatch(@Param('id', ParseUUIDPipe) id: string) {
    return this.matchesService.getMatchById(id);
  }
}
