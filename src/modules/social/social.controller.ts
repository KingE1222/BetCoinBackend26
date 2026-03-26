import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { SocialService } from './social.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { CreateReportDto } from './dto/report.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Social')
@ApiBearerAuth()
@Controller('social')
export class SocialController {
  constructor(private socialService: SocialService) {}

  @Get('feed/global')
  @ApiOperation({ summary: 'Get global feed' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getGlobalFeed(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.socialService.getGlobalFeed(userId, page, limit);
  }

  @Get('feed/following')
  @ApiOperation({ summary: 'Get following feed' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getFollowingFeed(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.socialService.getFollowingFeed(userId, page, limit);
  }

  @Post('coupons/:couponId/like')
  @ApiOperation({ summary: 'Like a coupon' })
  async like(
    @CurrentUser('id') userId: string,
    @Param('couponId', ParseUUIDPipe) couponId: string,
  ) {
    return this.socialService.likeCoupon(userId, couponId);
  }

  @Delete('coupons/:couponId/like')
  @ApiOperation({ summary: 'Unlike a coupon' })
  async unlike(
    @CurrentUser('id') userId: string,
    @Param('couponId', ParseUUIDPipe) couponId: string,
  ) {
    return this.socialService.unlikeCoupon(userId, couponId);
  }

  @Get('coupons/:couponId/comments')
  @ApiOperation({ summary: 'Get comments for a coupon' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getComments(
    @Param('couponId', ParseUUIDPipe) couponId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
  ) {
    return this.socialService.getComments(couponId, page, limit);
  }

  @Post('coupons/:couponId/comments')
  @ApiOperation({ summary: 'Add a comment to a coupon' })
  async addComment(
    @CurrentUser('id') userId: string,
    @Param('couponId', ParseUUIDPipe) couponId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.socialService.addComment(userId, couponId, dto);
  }

  @Delete('comments/:commentId')
  @ApiOperation({ summary: 'Delete a comment' })
  async deleteComment(
    @CurrentUser('id') userId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.socialService.deleteComment(userId, commentId);
  }

  @Post('reports')
  @ApiOperation({ summary: 'Report a user, comment, or chat message' })
  async report(@CurrentUser('id') userId: string, @Body() dto: CreateReportDto) {
    return this.socialService.createReport(userId, dto);
  }
}
