import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../common/constants/enums';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import {
  QueryDateRangeReportDto,
  QueryMessBillingReportDto,
  QueryOccupancyReportDto,
} from './dto/query-report.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('occupancy')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Hostel occupancy report (SYSTEM_ADMIN all hostels or ?hostelId=; HOSTEL_MANAGER assigned hostel only)',
  })
  async getOccupancyReport(
    @Query() query: QueryOccupancyReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getOccupancyReport(
      query,
      currentUser,
    );
    return {
      message: 'Occupancy report retrieved successfully',
      data,
    };
  }

  @Get('attendance')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Attendance summary and daily breakdown report (default last 30 days in Asia/Karachi)',
  })
  async getAttendanceReport(
    @Query() query: QueryDateRangeReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getAttendanceReport(
      query,
      currentUser,
    );
    return {
      message: 'Attendance report retrieved successfully',
      data,
    };
  }

  @Get('mess-billing')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Mess billing report with exact PKR totals & per-hostel breakdown',
  })
  async getMessBillingReport(
    @Query() query: QueryMessBillingReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getMessBillingReport(
      query,
      currentUser,
    );
    return {
      message: 'Mess billing report retrieved successfully',
      data,
    };
  }

  @Get('maintenance')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Maintenance SLA, category breakdown & average resolution time report',
  })
  async getMaintenanceReport(
    @Query() query: QueryDateRangeReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getMaintenanceReport(
      query,
      currentUser,
    );
    return {
      message: 'Maintenance report retrieved successfully',
      data,
    };
  }

  @Get('students')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Student directory breakdown by residency status, gender, school, and hostel (role scoped)',
  })
  async getStudentsReport(
    @Query() query: QueryOccupancyReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getStudentsReport(
      query,
      currentUser,
    );
    return {
      message: 'Students report retrieved successfully',
      data,
    };
  }

  @Get('leave')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Leave and out-pass activity report with overdue and early return counts',
  })
  async getLeaveReport(
    @Query() query: QueryDateRangeReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getLeaveReport(query, currentUser);
    return {
      message: 'Leave report retrieved successfully',
      data,
    };
  }

  @Get('complaints')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Complaints report (excludes confidential ADMIN_GRIEVANCE records for Managers and unauthorized Admins)',
  })
  async getComplaintsReport(
    @Query() query: QueryDateRangeReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getComplaintsReport(
      query,
      currentUser,
    );
    return {
      message: 'Complaints report retrieved successfully',
      data,
    };
  }

  @Get('clearance')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Final clearance and semester freeze summary report',
  })
  async getClearanceReport(
    @Query() query: QueryOccupancyReportDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.reportsService.getClearanceReport(
      query,
      currentUser,
    );
    return {
      message: 'Clearance report retrieved successfully',
      data,
    };
  }
}
