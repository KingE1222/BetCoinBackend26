import { Controller, Get, Post, Body, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { CouponsService } from './coupons.service';
import { CreateCouponDto, CopyCouponDto } from './dto/create-coupon.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Coupons')
@ApiBearerAuth()
@Controller('coupons')
export class CouponsController {
  constructor(private couponsService: CouponsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new coupon' })
  async create(@CurrentUser('id') userId: string, @Body() dto: CreateCouponDto) {
    return this.couponsService.createCoupon(userId, dto);
  }

  @Post(':id/copy')
  @ApiOperation({ summary: 'Copy another user\'s coupon' })
  async copy(
    @CurrentUser('id') userId: string,
    @Param('id', ParseUUIDPipe) couponId: string,
    @Body() dto: CopyCouponDto,
  ) {
    return this.couponsService.copyCoupon(userId, couponId, dto.bonusId);
  }

  @Get('my')
  @ApiOperation({ summary: 'Get current user coupons' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['OPEN', 'WON', 'LOST', 'PENDING'] })
  async getMyCoupons(
    @CurrentUser('id') userId: string,
    @Query('page') page = 1,
    @Query('limit') limit = 20,
    @Query('status') status?: string,
  ) {
    return this.couponsService.getUserCoupons(userId, page, limit, status);
  }

  @Get('remaining')
  @ApiOperation({ summary: 'Get remaining coupon slots for today' })
  async getRemaining(@CurrentUser('id') userId: string) {
    return this.couponsService.getRemainingCoupons(userId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get coupon details' })
  async getById(
    @Param('id', ParseUUIDPipe) couponId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.couponsService.getCouponById(couponId, userId);
  }
}
