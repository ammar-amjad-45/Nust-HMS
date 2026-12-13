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
import { AssignMaintenanceDto } from './dto/assign-maintenance.dto';
import { ConfirmMaintenanceResolutionDto } from './dto/confirm-maintenance-resolution.dto';
import { CreateMaintenanceDto } from './dto/create-maintenance.dto';
import { QueryMaintenanceDto } from './dto/query-maintenance.dto';
import { QueryMyMaintenanceDto } from './dto/query-my-maintenance.dto';
import { ReopenMaintenanceDto } from './dto/reopen-maintenance.dto';
import { UpdateMaintenanceStatusDto } from './dto/update-maintenance-status.dto';
import { MaintenanceService } from './maintenance.service';

const maintenanceIdPipe = createUuidPipe('id');

@ApiTags('Maintenance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('maintenance')
export class MaintenanceController {
  constructor(private readonly maintenanceService: MaintenanceService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Submit a hostel maintenance request (STUDENT only; auto-links active allocated room if omitted)',
  })
  async createRequest(
    @Body() dto: CreateMaintenanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.maintenanceService.createRequest(dto, currentUser);
    return {
      message: 'Maintenance request submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student maintenance requests',
  })
  async getMyRequests(
    @Query() query: QueryMyMaintenanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.maintenanceService.getMyRequests(
      query,
      currentUser,
    );
    return {
      message: 'My maintenance requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List maintenance requests (SYSTEM_ADMIN all hostels; HOSTEL_MANAGER assigned hostel only)',
  })
  async getRequests(
    @Query() query: QueryMaintenanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.maintenanceService.getRequests(
      query,
      currentUser,
    );
    return {
      message: 'Maintenance requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Get maintenance request detail with immutable status history (role-scoped)',
  })
  async getRequestById(
    @Param('id', maintenanceIdPipe) requestId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.maintenanceService.getRequestById(
      requestId,
      currentUser,
    );
    return {
      message: 'Maintenance request retrieved successfully',
      data,
    };
  }

  @Patch(':id/assign')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Assign technician/worker to a maintenance request in manager assigned hostel (HOSTEL_MANAGER only)',
  })
  async assignRequest(
    @Param('id', maintenanceIdPipe) requestId: string,
    @Body() dto: AssignMaintenanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.maintenanceService.assignRequest(
      requestId,
      dto,
      currentUser,
    );
    return {
      message: 'Maintenance request assigned successfully',
      data,
    };
  }

  @Patch(':id/status')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Update maintenance request status to IN_PROGRESS or COMPLETED (HOSTEL_MANAGER only)',
  })
  async updateStatus(
    @Param('id', maintenanceIdPipe) requestId: string,
    @Body() dto: UpdateMaintenanceStatusDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.maintenanceService.updateStatus(
      requestId,
      dto,
      currentUser,
    );
    return {
      message: 'Maintenance request status updated successfully',
      data,
    };
  }

  @Post(':id/confirm-resolution')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.STUDENT)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Confirm resolution of own COMPLETED maintenance request (STUDENT only)',
  })
  async confirmResolution(
    @Param('id', maintenanceIdPipe) requestId: string,
    @Body() dto: ConfirmMaintenanceResolutionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.maintenanceService.confirmResolution(
      requestId,
      dto,
      currentUser,
    );
    return {
      message: 'Maintenance resolution confirmed successfully',
      data,
    };
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.STUDENT)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Reopen own unconfirmed COMPLETED maintenance request (STUDENT only)',
  })
  async reopenRequest(
    @Param('id', maintenanceIdPipe) requestId: string,
    @Body() dto: ReopenMaintenanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.maintenanceService.reopenRequest(
      requestId,
      dto,
      currentUser,
    );
    return {
      message: 'Maintenance request reopened successfully',
      data,
    };
  }
}
