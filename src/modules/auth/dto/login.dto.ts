import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsString()
  emailOrUsername: string;

  @ApiProperty({ example: 'StrongPass123!' })
  @IsString()
  password: string;
}
