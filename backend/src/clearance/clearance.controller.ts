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
import { ClearanceService } from './clearance.service';
import {
  FeeStageVerificationDto,
  HostelStageVerificationDto,
  MessStageVerificationDto,
} from './dto/clearance-stages.dto';
import { CreateClearanceDto } from './dto/create-clearance.dto';
import {
  QueryClearanceDto,
  QueryMyClearanceDto,
} from './dto/query-clearance.dto';

const clearanceIdPipe = createUuidPipe('id');

@ApiTags('Clearance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('clearance')
export class ClearanceController {
  constructor(private readonly clearanceService: ClearanceService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Initiate multi-stage final hostel clearance workflow (STUDENT only)',
  })
  async createClearanceRequest(
    @Body() dto: CreateClearanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.createClearanceRequest(
      dto,
      currentUser,
    );
    return {
      message: 'Hostel clearance request submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'List authenticated student clearance requests with live unpaid mess dues summary',
  })
  async getMyClearanceRequests(
    @Query() query: QueryMyClearanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.clearanceService.getMyClearanceRequests(
      query,
      currentUser,
    );
    return {
      message: 'My hostel clearance requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List clearance requests (SYSTEM_ADMIN all; HOSTEL_MANAGER assigned hostel only)',
  })
  async getClearanceRequests(
    @Query() query: QueryClearanceDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.clearanceService.getClearanceRequests(
      query,
      currentUser,
    );
    return {
      message: 'Hostel clearance requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Get multi-stage clearance request details (role-scoped)',
  })
  async getClearanceById(
    @Param('id', clearanceIdPipe) clearanceId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.getClearanceById(
      clearanceId,
      currentUser,
    );
    return {
      message: 'Hostel clearance request retrieved successfully',
      data,
    };
  }

  @Patch(':id/hostel-stage')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Stage 1 — Verify room condition, inventory & keys/card in assigned hostel (HOSTEL_MANAGER only)',
  })
  async verifyHostelStage(
    @Param('id', clearanceIdPipe) clearanceId: string,
    @Body() dto: HostelStageVerificationDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.verifyHostelStage(
      clearanceId,
      dto,
      currentUser,
    );
    return {
      message: 'Hostel clearance stage updated successfully',
      data,
    };
  }

  @Patch(':id/mess-stage')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Stage 2 — Verify zero unpaid mess invoices and record Mess Dept approval (SYSTEM_ADMIN only)',
  })
  async verifyMessStage(
    @Param('id', clearanceIdPipe) clearanceId: string,
    @Body() dto: MessStageVerificationDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.verifyMessStage(
      clearanceId,
      dto,
      currentUser,
    );
    return {
      message: 'Mess clearance stage updated successfully',
      data,
    };
  }

  @Patch(':id/fee-stage')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Stage 3 — Verify fee/security refund, auto-release active room/bed & finalize clearance (SYSTEM_ADMIN only)',
  })
  async verifyFeeStage(
    @Param('id', clearanceIdPipe) clearanceId: string,
    @Body() dto: FeeStageVerificationDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.verifyFeeStage(
      clearanceId,
      dto,
      currentUser,
    );
    return {
      message: 'Fee clearance stage updated successfully',
      data,
    };
  }
}
