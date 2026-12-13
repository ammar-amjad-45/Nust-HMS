import {
  Body,
  Controller,
  Get,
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
import { AttendanceService } from './attendance.service';
import { CorrectAttendanceDto } from './dto/correct-attendance.dto';
import { ManualAttendanceDto } from './dto/manual-attendance.dto';
import { QueryAttendanceExceptionsDto } from './dto/query-attendance-exceptions.dto';
import { QueryAttendanceHistoryDto } from './dto/query-attendance-history.dto';
import { QueryAttendanceDto } from './dto/query-attendance.dto';
import { SubmitGpsAttendanceDto } from './dto/submit-gps-attendance.dto';

const attendanceIdPipe = createUuidPipe('id');

@ApiTags('Attendance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Post('gps')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'Submit nightly GPS attendance within window and hostel geofence',
  })
  async submitGps(
    @Body() dto: SubmitGpsAttendanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.attendanceService.submitGps(dto, currentUser);
    return {
      message: 'GPS attendance marked successfully',
      data,
    };
  }

  @Get('me/today')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'Get authenticated student today attendance status and GPS attempts',
  })
  async getMyToday(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.attendanceService.getMyToday(currentUser);
    return {
      message: "Today's attendance status retrieved successfully",
      data,
    };
  }

  @Get('me/history')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'Get authenticated student monthly attendance history and summary',
  })
  async getMyHistory(
    @Query() query: QueryAttendanceHistoryDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.attendanceService.getMyHistory(query, currentUser);
    return {
      message: 'Attendance history retrieved successfully',
      data,
    };
  }

  @Get('exceptions')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'List failed GPS attendance attempts requiring follow-up (role scoped)',
  })
  async findExceptions(
    @Query() query: QueryAttendanceExceptionsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.attendanceService.findExceptions(
      query,
      currentUser,
    );
    return {
      message: 'Attendance exceptions retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Post('manual')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Manually verify student attendance (Hostel Manager only)',
  })
  async manualVerify(
    @Body() dto: ManualAttendanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.attendanceService.manualVerify(dto, currentUser);
    return {
      message: 'Manual attendance recorded successfully',
      data,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'List attendance records with filters and pagination (role scoped)',
  })
  async findAll(
    @Query() query: QueryAttendanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.attendanceService.findAll(query, currentUser);
    return {
      message: 'Attendance records retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Patch(':id/correct')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Correct an existing attendance record with immutable correction history (Hostel Manager only)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async correctAttendance(
    @Param('id', attendanceIdPipe) id: string,
    @Body() dto: CorrectAttendanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.attendanceService.correctAttendance(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Attendance record corrected successfully',
      data,
    };
  }
}
