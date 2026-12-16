export interface NotificationItem {
  readonly id: string;
  readonly title: string;
  readonly body?: string;
  readonly createdAt: string;
  readonly read: boolean;
  readonly link?: string | null;
  readonly category?: string;
}
