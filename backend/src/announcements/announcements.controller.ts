import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '../common/constants/enums';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { createUuidPipe } from '../common/pipes/uuid-validation.pipe';
import { AnnouncementsService } from './announcements.service';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { QueryAnnouncementsDto } from './dto/query-announcements.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';

const announcementIdPipe = createUuidPipe('id');

@ApiTags('Announcements')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Publish an announcement (SYSTEM_ADMIN uni/hostel-wide; HOSTEL_MANAGER own hostel only)',
  })
  async createAnnouncement(
    @Body() dto: CreateAnnouncementDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.announcementsService.createAnnouncement(
      dto,
      currentUser,
    );
    return {
      message: 'Announcement published successfully',
      data,
    };
  }

  @Get()
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'List announcements (role-scoped; students see active non-expired uni-wide + own hostel notices)',
  })
  async getAnnouncements(
    @Query() query: QueryAnnouncementsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.announcementsService.getAnnouncements(
      query,
      currentUser,
    );
    return {
      message: 'Announcements retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Patch(':id')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Update or archive an announcement (HOSTEL_MANAGER own hostel notices only)',
  })
  async updateAnnouncement(
    @Param('id', announcementIdPipe) announcementId: string,
    @Body() dto: UpdateAnnouncementDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.announcementsService.updateAnnouncement(
      announcementId,
      dto,
      currentUser,
    );
    return {
      message: 'Announcement updated successfully',
      data,
    };
  }
}
