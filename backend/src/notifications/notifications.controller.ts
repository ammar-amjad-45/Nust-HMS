import {
  Controller,
  Get,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { createUuidPipe } from '../common/pipes/uuid-validation.pipe';
import { QueryMyNotificationsDto } from './dto/query-notifications.dto';
import { NotificationsService } from './notifications.service';

const notificationIdPipe = createUuidPipe('id');

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('me/unread-count')
  @ApiOperation({
    summary: 'Get unread notification count for the authenticated user',
  })
  async getUnreadCount(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.notificationsService.getUnreadCount(currentUser);
    return {
      message: 'Unread notification count retrieved successfully',
      data,
    };
  }

  @Get('me')
  @ApiOperation({
    summary: 'Get paginated notifications for the authenticated user',
  })
  async getMyNotifications(
    @Query() query: QueryMyNotificationsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.notificationsService.getMyNotifications(
      query,
      currentUser,
    );
    return {
      message: 'Notifications retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Patch('read-all')
  @ApiOperation({
    summary: 'Mark all unread notifications as read for the authenticated user',
  })
  async markAllAsRead(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.notificationsService.markAllAsRead(currentUser);
    return {
      message: 'All unread notifications marked as read',
      data,
    };
  }

  @Patch(':id/read')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Mark a single notification as read (owner only)',
  })
  async markAsRead(
    @Param('id', notificationIdPipe) notificationId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.notificationsService.markAsRead(
      notificationId,
      currentUser,
    );
    return {
      message: 'Notification marked as read',
      data,
    };
  }
}
