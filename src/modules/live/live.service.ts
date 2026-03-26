import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Socket } from 'socket.io';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class LiveService {
  private readonly logger = new Logger(LiveService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async authenticateSocket(client: Socket): Promise<string | null> {
    try {
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.replace('Bearer ', '');

      if (!token) return null;

      const payload = this.jwtService.verify(token, {
        secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, isBanned: true, isActive: true },
      });

      if (!user || user.isBanned || !user.isActive) return null;

      return user.id;
    } catch {
      return null;
    }
  }

  async saveMessage(userId: string, matchId: string, message: string) {
    if (!message || message.trim().length === 0 || message.length > 500) return null;

    // Check if user is blocked or banned
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, avatar: true, level: true, isBanned: true },
    });

    if (!user || user.isBanned) return null;

    // Check if match exists and is live
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { status: true },
    });

    if (!match || match.status !== 'LIVE') return null;

    const chatMessage = await this.prisma.chatMessage.create({
      data: {
        userId,
        matchId,
        message: message.trim(),
      },
    });

    return {
      id: chatMessage.id,
      message: chatMessage.message,
      createdAt: chatMessage.createdAt,
      user: {
        id: user.id,
        username: user.username,
        avatar: user.avatar,
        level: user.level,
      },
    };
  }

  async getRecentMessages(matchId: string, limit = 50) {
    const messages = await this.prisma.chatMessage.findMany({
      where: { matchId, deletedAt: null },
      include: {
        user: { select: { id: true, username: true, avatar: true, level: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return messages.reverse();
  }
}
