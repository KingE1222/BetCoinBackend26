import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsString, IsOptional, MaxLength, IsUUID } from 'class-validator';

enum ReportType {
  USER = 'USER',
  COMMENT = 'COMMENT',
  CHAT_MESSAGE = 'CHAT_MESSAGE',
}

export class CreateReportDto {
  @ApiProperty({ enum: ReportType })
  @IsEnum(ReportType)
  type: ReportType;

  @ApiProperty()
  @IsUUID()
  reportedUserId: string;

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  referenceId?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  reason: string;
}
