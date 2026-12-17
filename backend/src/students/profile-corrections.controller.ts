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
import { CreateProfileCorrectionDto } from './dto/create-profile-correction.dto';
import { DecideProfileCorrectionDto } from './dto/decide-profile-correction.dto';
import {
  QueryMyProfileCorrectionsDto,
  QueryProfileCorrectionsDto,
} from './dto/query-profile-corrections.dto';
import { ProfileCorrectionsService } from './profile-corrections.service';

const correctionIdPipe = createUuidPipe('id');

@ApiTags('Profile Corrections')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('profile-corrections')
export class ProfileCorrectionsController {
  constructor(
    private readonly profileCorrectionsService: ProfileCorrectionsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Submit a student profile correction request (STUDENT only; cmsId forbidden)',
  })
  async createCorrection(
    @Body() dto: CreateProfileCorrectionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.profileCorrectionsService.createCorrection(
      dto,
      currentUser,
    );
    return {
      message: 'Profile correction request submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student profile correction history',
  })
  async getMyCorrections(
    @Query() query: QueryMyProfileCorrectionsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.profileCorrectionsService.getMyCorrections(
      query,
      currentUser,
    );
    return {
      message: 'My profile correction requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'List profile correction requests (HOSTEL_MANAGER ordinary in assigned hostel only; SYSTEM_ADMIN all)',
  })
  async listCorrections(
    @Query() query: QueryProfileCorrectionsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.profileCorrectionsService.listCorrections(
      query,
      currentUser,
    );
    return {
      message: 'Profile correction requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Patch(':id/decision')
  @Roles(UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Approve or reject a profile correction request (Manager: ORDINARY own hostel; Admin: SENSITIVE/unassigned)',
  })
  async decideCorrection(
    @Param('id', correctionIdPipe) id: string,
    @Body() dto: DecideProfileCorrectionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.profileCorrectionsService.decideCorrection(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Profile correction decision recorded successfully',
      data,
    };
  }
}
