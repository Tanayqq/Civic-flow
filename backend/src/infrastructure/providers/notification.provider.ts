export interface NotificationMessage {
  userId: string;
  title: string;
  body: string;
}

export interface NotificationProvider {
  send(message: NotificationMessage): Promise<void>;
}

export class ConsoleNotificationProvider implements NotificationProvider {
  async send(message: NotificationMessage): Promise<void> {
    console.log(`[NOTIFICATION to ${message.userId}]: ${message.title} - ${message.body}`);
  }
}
