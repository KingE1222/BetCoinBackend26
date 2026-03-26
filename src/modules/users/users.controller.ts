import {
  Controller,
  Get,
  Put,
  Post,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  async getProfile(@CurrentUser('id') userId: string) {
    return this.usersService.getProfile(userId);
  }

  @Get('me/stats')
  @ApiOperation({ summary: 'Get current user stats' })
  async getStats(@CurrentUser('id') userId: string) {
    return this.usersService.getStats(userId);
  }

  @Put('me')
  @ApiOperation({ summary: 'Update current user profile' })
  async updateProfile(@CurrentUser('id') userId: string, @Body() dto: UpdateUserDto) {
    return this.usersService.updateProfile(userId, dto);
  }

  @Post('me/daily-login')
  @ApiOperation({ summary: 'Claim daily login bonus' })
  async dailyLogin(@CurrentUser('id') userId: string) {
    return this.usersService.dailyLogin(userId);
  }

  @Get('me/favorites')
  @ApiOperation({ summary: 'Get favorite teams and leagues' })
  async getFavorites(@CurrentUser('id') userId: string) {
    return this.usersService.getFavorites(userId);
  }

  @Post('me/favorites/teams/:teamId')
  @ApiOperation({ summary: 'Add team to favorites' })
  async addFavoriteTeam(
    @CurrentUser('id') userId: string,
    @Param('teamId', ParseUUIDPipe) teamId: string,
  ) {
    return this.usersService.addFavoriteTeam(userId, teamId);
  }

  @Delete('me/favorites/teams/:teamId')
  @ApiOperation({ summary: 'Remove team from favorites' })
  async removeFavoriteTeam(
    @CurrentUser('id') userId: string,
    @Param('teamId', ParseUUIDPipe) teamId: string,
  ) {
    return this.usersService.removeFavoriteTeam(userId, teamId);
  }

  @Post('me/favorites/leagues/:leagueId')
  @ApiOperation({ summary: 'Add league to favorites' })
  async addFavoriteLeague(
    @CurrentUser('id') userId: string,
    @Param('leagueId', ParseUUIDPipe) leagueId: string,
  ) {
    return this.usersService.addFavoriteLeague(userId, leagueId);
  }

  @Delete('me/favorites/leagues/:leagueId')
  @ApiOperation({ summary: 'Remove league from favorites' })
  async removeFavoriteLeague(
    @CurrentUser('id') userId: string,
    @Param('leagueId', ParseUUIDPipe) leagueId: string,
  ) {
    return this.usersService.removeFavoriteLeague(userId, leagueId);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search users' })
  @ApiQuery({ name: 'q', required: true })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async searchUsers(
    @Query('q') query: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.usersService.searchUsers(query, page, limit);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get public user profile' })
  async getPublicProfile(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') currentUserId: string,
  ) {
    return this.usersService.getPublicProfile(id, currentUserId);
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Get user stats' })
  async getUserStats(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.getStats(id);
  }

  @Post(':id/follow')
  @ApiOperation({ summary: 'Follow a user' })
  async follow(
    @CurrentUser('id') followerId: string,
    @Param('id', ParseUUIDPipe) followingId: string,
  ) {
    return this.usersService.follow(followerId, followingId);
  }

  @Delete(':id/follow')
  @ApiOperation({ summary: 'Unfollow a user' })
  async unfollow(
    @CurrentUser('id') followerId: string,
    @Param('id', ParseUUIDPipe) followingId: string,
  ) {
    return this.usersService.unfollow(followerId, followingId);
  }

  @Get(':id/followers')
  @ApiOperation({ summary: 'Get user followers' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getFollowers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.usersService.getFollowers(id, page, limit);
  }

  @Get(':id/following')
  @ApiOperation({ summary: 'Get users that user follows' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getFollowing(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.usersService.getFollowing(id, page, limit);
  }

  @Post(':id/block')
  @ApiOperation({ summary: 'Block a user' })
  async blockUser(
    @CurrentUser('id') blockerId: string,
    @Param('id', ParseUUIDPipe) blockedId: string,
  ) {
    return this.usersService.blockUser(blockerId, blockedId);
  }

  @Delete(':id/block')
  @ApiOperation({ summary: 'Unblock a user' })
  async unblockUser(
    @CurrentUser('id') blockerId: string,
    @Param('id', ParseUUIDPipe) blockedId: string,
  ) {
    return this.usersService.unblockUser(blockerId, blockedId);
  }
}
