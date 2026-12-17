import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../common/constants/enums';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('student')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Consolidated student dashboard (profile, room, attendance today, billing, announcements, unified requests)',
  })
  async getStudentDashboard(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.dashboardService.getStudentDashboard(currentUser);
    return {
      message: 'Student dashboard retrieved successfully',
      data,
    };
  }

  @Get('manager')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Consolidated Hostel Manager dashboard strictly scoped to assigned hostel (excludes confidential ADMIN_GRIEVANCE complaints)',
  })
  async getManagerDashboard(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.dashboardService.getManagerDashboard(currentUser);
    return {
      message: 'Hostel manager dashboard retrieved successfully',
      data,
    };
  }

  @Get('admin')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'University-wide System Admin dashboard (all hostels, confidential grievances queue if authorized, DD Hostels / Mess / Fee queues, recent audit logs)',
  })
  async getAdminDashboard(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.dashboardService.getAdminDashboard(currentUser);
    return {
      message: 'Admin dashboard retrieved successfully',
      data,
    };
  }
}
