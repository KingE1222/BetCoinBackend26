import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger, UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { LiveService } from './live.service';

@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/live',
})
export class LiveGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(LiveGateway.name);

  constructor(private liveService: LiveService) {}

  async handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    try {
      const userId = await this.liveService.authenticateSocket(client);
      if (!userId) {
        client.disconnect();
        return;
      }
      client.data.userId = userId;
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join-match')
  async handleJoinMatch(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { matchId: string },
  ) {
    const room = `match:${data.matchId}`;
    client.join(room);
    this.logger.log(`Client ${client.id} joined ${room}`);

    // Send recent chat messages
    const recentMessages = await this.liveService.getRecentMessages(data.matchId);
    client.emit('chat-history', recentMessages);

    return { event: 'joined', data: { matchId: data.matchId } };
  }

  @SubscribeMessage('leave-match')
  handleLeaveMatch(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { matchId: string },
  ) {
    const room = `match:${data.matchId}`;
    client.leave(room);
    return { event: 'left', data: { matchId: data.matchId } };
  }

  @SubscribeMessage('chat-message')
  async handleChatMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { matchId: string; message: string },
  ) {
    const userId = client.data.userId;
    if (!userId) return;

    const chatMessage = await this.liveService.saveMessage(userId, data.matchId, data.message);
    if (!chatMessage) return;

    const room = `match:${data.matchId}`;
    this.server.to(room).emit('new-message', chatMessage);

    return { event: 'message-sent' };
  }

  // Called by the match sync service to broadcast live updates
  broadcastMatchUpdate(matchId: string, matchData: any) {
    const room = `match:${matchId}`;
    this.server.to(room).emit('match-update', matchData);
  }

  broadcastGoal(matchId: string, goalData: any) {
    const room = `match:${matchId}`;
    this.server.to(room).emit('goal', goalData);
  }
}
