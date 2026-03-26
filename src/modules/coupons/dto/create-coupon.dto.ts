import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';

enum PredictionType {
  HOME_WIN = 'HOME_WIN',
  DRAW = 'DRAW',
  AWAY_WIN = 'AWAY_WIN',
  OVER_2_5 = 'OVER_2_5',
  UNDER_2_5 = 'UNDER_2_5',
}

export class CouponItemDto {
  @ApiProperty()
  @IsUUID()
  matchId: string;

  @ApiProperty({ enum: PredictionType })
  @IsEnum(PredictionType)
  prediction: PredictionType;
}

export class CreateCouponDto {
  @ApiProperty({ type: [CouponItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CouponItemDto)
  items: CouponItemDto[];

  @ApiPropertyOptional({ default: true })
  @IsBoolean()
  @IsOptional()
  isPublic?: boolean = true;

  @ApiPropertyOptional({ description: 'Bonus ID to apply multiplier' })
  @IsUUID()
  @IsOptional()
  bonusId?: string;
}

export class CopyCouponDto {
  @ApiPropertyOptional({ description: 'Bonus ID to apply multiplier' })
  @IsUUID()
  @IsOptional()
  bonusId?: string;
}
