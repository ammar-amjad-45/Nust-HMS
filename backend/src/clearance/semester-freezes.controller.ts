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
import { CreateSemesterFreezeDto } from './dto/create-semester-freeze.dto';
import { FinalDecisionFreezeDto } from './dto/final-decision-freeze.dto';
import { ManagerReviewFreezeDto } from './dto/manager-review-freeze.dto';
import {
  QueryMySemesterFreezesDto,
  QuerySemesterFreezesDto,
} from './dto/query-semester-freezes.dto';

const freezeIdPipe = createUuidPipe('id');

@ApiTags('Semester Freezes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('semester-freezes')
export class SemesterFreezesController {
  constructor(private readonly clearanceService: ClearanceService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'Submit a hostel semester freeze request (STUDENT only)',
  })
  async createSemesterFreeze(
    @Body() dto: CreateSemesterFreezeDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.createSemesterFreeze(
      dto,
      currentUser,
    );
    return {
      message: 'Semester freeze request submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student semester freeze requests',
  })
  async getMySemesterFreezes(
    @Query() query: QueryMySemesterFreezesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.clearanceService.getMySemesterFreezes(
      query,
      currentUser,
    );
    return {
      message: 'My semester freeze requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List semester freeze requests (SYSTEM_ADMIN all; HOSTEL_MANAGER assigned hostel only)',
  })
  async getSemesterFreezes(
    @Query() query: QuerySemesterFreezesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.clearanceService.getSemesterFreezes(
      query,
      currentUser,
    );
    return {
      message: 'Semester freeze requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Get semester freeze request details (role-scoped)',
  })
  async getSemesterFreezeById(
    @Param('id', freezeIdPipe) freezeId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.getSemesterFreezeById(
      freezeId,
      currentUser,
    );
    return {
      message: 'Semester freeze request retrieved successfully',
      data,
    };
  }

  @Patch(':id/manager-review')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Hostel Manager initial review: forward to DD Hostels or reject (HOSTEL_MANAGER only)',
  })
  async managerReviewFreeze(
    @Param('id', freezeIdPipe) freezeId: string,
    @Body() dto: ManagerReviewFreezeDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.managerReviewFreeze(
      freezeId,
      dto,
      currentUser,
    );
    return {
      message: 'Semester freeze manager review recorded successfully',
      data,
    };
  }

  @Patch(':id/final-decision')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Record DD Hostels final decision and set residencyStatus=FROZEN on approval (SYSTEM_ADMIN only)',
  })
  async finalDecisionFreeze(
    @Param('id', freezeIdPipe) freezeId: string,
    @Body() dto: FinalDecisionFreezeDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.clearanceService.finalDecisionFreeze(
      freezeId,
      dto,
      currentUser,
    );
    return {
      message: `Semester freeze request ${dto.decision.toLowerCase()} successfully`,
      data,
    };
  }
}
