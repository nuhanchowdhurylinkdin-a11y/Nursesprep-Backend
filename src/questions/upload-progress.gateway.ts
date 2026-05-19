// src/questions/upload-progress.gateway.ts
import { WebSocketGateway, WebSocketServer, OnGatewayConnection } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({ cors: { origin: '*' } })
export class UploadProgressGateway implements OnGatewayConnection {
    @WebSocketServer()
    server!: Server;

    handleConnection(client: Socket) {
        console.log(`Client connected: ${client.id}`);
    }

    sendProgress(userId: string, progress: number) {
        this.server.emit(`upload_progress_${userId}`, { progress });
    }
}