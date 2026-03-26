import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { LiveGateway } from './live.gateway';
import { LiveService } from './live.service';

@Module({
  imports: [JwtModule.register({})],
  providers: [LiveGateway, LiveService],
  exports: [LiveGateway, LiveService],
})
export class LiveModule {}
