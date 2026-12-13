import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { NotificationType } from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import {
  NotificationResponseDto,
  toNotificationResponseDto,
} from './dto/notification.response.dto';
import { QueryMyNotificationsDto } from './dto/query-notifications.dto';
import { Notification } from './entities/notification.entity';

export interface CreateNotificationPayload {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  referenceType?: string | null;
  referenceId?: string | null;
}

export interface MyNotificationsResult {
  data: {
    unreadCount: number;
    notifications: NotificationResponseDto[];
  };
  meta: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
  ) {}

  async createForUser(
    payload: CreateNotificationPayload,
    manager?: EntityManager,
  ): Promise<Notification> {
    const repo = manager
      ? manager.getRepository(Notification)
      : this.notificationRepo;
    const entity = repo.create({
      userId: payload.userId,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      referenceType: payload.referenceType ?? null,
      referenceId: payload.referenceId ?? null,
      isRead: false,
      readAt: null,
    });
    return repo.save(entity);
  }

  async getMyNotifications(
    query: QueryMyNotificationsDto,
    currentUser: AuthenticatedUser,
  ): Promise<MyNotificationsResult> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const unreadCount = await this.notificationRepo.count({
      where: { userId: currentUser.sub, isRead: false },
    });

    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.userId = :userId', { userId: currentUser.sub })
      .orderBy('n.createdAt', 'DESC');

    if (query.unreadOnly) {
      qb.andWhere('n.isRead = false');
    }

    const totalItems = await qb.getCount();
    const items = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: {
        unreadCount,
        notifications: items.map(toNotificationResponseDto),
      },
      meta: {
        page,
        limit,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / limit)),
      },
    };
  }

  async getUnreadCount(
    currentUser: AuthenticatedUser,
  ): Promise<{ unreadCount: number }> {
    const unreadCount = await this.notificationRepo.count({
      where: { userId: currentUser.sub, isRead: false },
    });
    return { unreadCount };
  }

  async markAsRead(
    notificationId: string,
    currentUser: AuthenticatedUser,
  ): Promise<NotificationResponseDto> {
    const notification = await this.notificationRepo.findOne({
      where: { id: notificationId },
    });

    if (!notification) {
      throw new NotFoundException({
        message: 'Notification not found',
        code: 'NOTIFICATION_NOT_FOUND',
      });
    }

    if (notification.userId !== currentUser.sub) {
      throw new ForbiddenException({
        message: 'You do not have permission to access this notification',
        code: 'FORBIDDEN',
      });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await this.notificationRepo.save(notification);
    }

    return toNotificationResponseDto(notification);
  }

  async markAllAsRead(
    currentUser: AuthenticatedUser,
  ): Promise<{ updatedCount: number }> {
    const res = await this.notificationRepo
      .createQueryBuilder()
      .update(Notification)
      .set({ isRead: true, readAt: new Date() })
      .where('user_id = :userId', { userId: currentUser.sub })
      .andWhere('is_read = false')
      .execute();

    return { updatedCount: res.affected ?? 0 };
  }
}
