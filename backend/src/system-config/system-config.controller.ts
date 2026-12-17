import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Put,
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
import { UpdateAcademicSessionConfigDto } from './dto/update-academic-session-config.dto';
import { UpdateAttendanceConfigDto } from './dto/update-attendance-config.dto';
import { UpdateNotificationChannelsConfigDto } from './dto/update-notification-channels-config.dto';
import { UpsertHostelGeofenceDto } from './dto/upsert-hostel-geofence.dto';
import { SystemConfigService } from './system-config.service';

const hostelIdPipe = createUuidPipe('hostelId');

@ApiTags('System Config')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class SystemConfigController {
  constructor(private readonly systemConfigService: SystemConfigService) {}

  @Get('system-config/attendance')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER, UserRole.STUDENT)
  @ApiOperation({
    summary: 'Retrieve operational nightly GPS attendance configuration',
  })
  async getAttendanceConfig() {
    const data = await this.systemConfigService.getAttendanceConfig();
    return {
      message: 'Attendance configuration retrieved successfully',
      data,
    };
  }

  @Patch('system-config/attendance')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Update nightly GPS attendance policy (System Admin only)',
  })
  async updateAttendanceConfig(
    @Body() dto: UpdateAttendanceConfigDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.systemConfigService.updateAttendanceConfig(
      dto,
      currentUser,
    );
    return {
      message: 'Attendance configuration updated successfully',
      data,
    };
  }

  @Get('hostels/:hostelId/geofence')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Retrieve active PostGIS geofence polygon for a hostel (role and hostel scoped)',
  })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  async getHostelGeofence(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.systemConfigService.getHostelGeofence(
      hostelId,
      currentUser,
    );
    return {
      message: 'Hostel geofence retrieved successfully',
      data,
    };
  }

  @Put('hostels/:hostelId/geofence')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Create or update PostGIS Polygon geofence for a hostel (System Admin only)',
  })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  async upsertHostelGeofence(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @Body() dto: UpsertHostelGeofenceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.systemConfigService.upsertHostelGeofence(
      hostelId,
      dto,
      currentUser,
    );
    return {
      message: 'Hostel geofence updated successfully',
      data,
    };
  }

  @Get('system-config/academic-session')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Retrieve active academic session dates and delayed clearance threshold',
  })
  async getAcademicSessionConfig() {
    const data = await this.systemConfigService.getAcademicSessionConfig();
    return {
      message: 'Academic session configuration retrieved successfully',
      data,
    };
  }

  @Patch('system-config/academic-session')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Update active academic session dates and delayed clearance SLA (System Admin only)',
  })
  async updateAcademicSessionConfig(
    @Body() dto: UpdateAcademicSessionConfigDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.systemConfigService.updateAcademicSessionConfig(
      dto,
      currentUser,
    );
    return {
      message: 'Academic session configuration updated successfully',
      data,
    };
  }

  @Get('system-config/notifications')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Retrieve system-wide notification channel configuration',
  })
  async getNotificationChannelsConfig() {
    const data =
      await this.systemConfigService.getNotificationChannelsConfig();
    return {
      message: 'Notification channels configuration retrieved successfully',
      data,
    };
  }

  @Patch('system-config/notifications')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Update system-wide notification channel toggles (System Admin only)',
  })
  async updateNotificationChannelsConfig(
    @Body() dto: UpdateNotificationChannelsConfigDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data =
      await this.systemConfigService.updateNotificationChannelsConfig(
        dto,
        currentUser,
      );
    return {
      message: 'Notification channels configuration updated successfully',
      data,
    };
  }
}
