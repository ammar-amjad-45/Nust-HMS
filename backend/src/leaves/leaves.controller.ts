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
import { CancelLeaveDto } from './dto/cancel-leave.dto';
import { CreateLeaveExtensionDto } from './dto/create-leave-extension.dto';
import { CreateLeaveDto } from './dto/create-leave.dto';
import { LeaveDecisionDto } from './dto/leave-decision.dto';
import { QueryLeavesDto } from './dto/query-leaves.dto';
import { QueryMyLeavesDto } from './dto/query-my-leaves.dto';
import { RecordLeaveReturnDto } from './dto/record-leave-return.dto';
import { LeavesService } from './leaves.service';

const leaveIdPipe = createUuidPipe('id');
const extensionIdPipe = createUuidPipe('extensionId');

@ApiTags('Leaves & Out-Pass')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('leaves')
export class LeavesController {
  constructor(private readonly leavesService: LeavesService) {}

  @Post()
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Submit a new leave/out-pass request (Student only)' })
  async createLeave(
    @Body() dto: CreateLeaveDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.createLeave(dto, currentUser);
    return {
      message: 'Leave request submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student own leave requests (paginated)',
  })
  async getMyLeaves(
    @Query() query: QueryMyLeavesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.leavesService.getMyLeaves(query, currentUser);
    return {
      message: 'Student leave requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'List leave requests with filters, overdue & discrepancy flags (role scoped)',
  })
  async findAll(
    @Query() query: QueryLeavesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.leavesService.findAll(query, currentUser);
    return {
      message: 'Leave requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Retrieve leave request details by UUID (role and hostel scoped)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', leaveIdPipe) id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.findById(id, currentUser);
    return {
      message: 'Leave request retrieved successfully',
      data,
    };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Cancel a pending leave immediately or request cancellation on a pre-departure approved leave',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async cancelLeave(
    @Param('id', leaveIdPipe) id: string,
    @Body() dto: CancelLeaveDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.cancelLeave(id, dto, currentUser);
    return {
      message: 'Leave cancellation processed successfully',
      data,
    };
  }

  @Post(':id/extensions')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'Request an extension on an active approved leave (Student only)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async requestExtension(
    @Param('id', leaveIdPipe) id: string,
    @Body() dto: CreateLeaveExtensionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.requestExtension(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Leave extension requested successfully',
      data,
    };
  }

  @Patch(':id/decision')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Approve or reject a pending leave request (Hostel Manager only)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async decideLeave(
    @Param('id', leaveIdPipe) id: string,
    @Body() dto: LeaveDecisionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.decideLeave(id, dto, currentUser);
    return {
      message: 'Leave decision recorded successfully',
      data,
    };
  }

  @Patch(':id/cancellation-decision')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Approve or reject a pending pre-departure leave cancellation request (Hostel Manager only)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async decideCancellation(
    @Param('id', leaveIdPipe) id: string,
    @Body() dto: LeaveDecisionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.decideCancellation(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Leave cancellation decision recorded successfully',
      data,
    };
  }

  @Patch(':id/extensions/:extensionId/decision')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Approve or reject a pending leave extension (Hostel Manager only)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'extensionId', format: 'uuid' })
  async decideExtension(
    @Param('id', leaveIdPipe) id: string,
    @Param('extensionId', extensionIdPipe) extensionId: string,
    @Body() dto: LeaveDecisionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.decideExtension(
      id,
      extensionId,
      dto,
      currentUser,
    );
    return {
      message: 'Leave extension decision recorded successfully',
      data,
    };
  }

  @Post(':id/return')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Record official actual/early student return from leave (Hostel Manager only)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async recordReturn(
    @Param('id', leaveIdPipe) id: string,
    @Body() dto: RecordLeaveReturnDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.leavesService.recordReturn(id, dto, currentUser);
    return {
      message: 'Leave return recorded successfully',
      data,
    };
  }
}
