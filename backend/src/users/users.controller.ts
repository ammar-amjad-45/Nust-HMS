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
import { AdminResetPasswordDto } from './dto/admin-reset-password.dto';
import { CreateStaffDto } from './dto/create-staff.dto';
import { QueryStaffDto } from './dto/query-staff.dto';
import { UpdateAccountStatusDto } from './dto/update-account-status.dto';
import { UpdateConfidentialAccessDto } from './dto/update-confidential-access.dto';
import { UpdateStaffDto } from './dto/update-staff.dto';
import { UsersService } from './users.service';

const staffIdPipe = createUuidPipe('id');

@ApiTags('Staff & Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SYSTEM_ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('staff')
  @ApiOperation({
    summary: 'List/search/filter staff accounts (System Admin only)',
  })
  async listStaff(@Query() query: QueryStaffDto) {
    const result = await this.usersService.listStaff(query);
    return {
      message: 'Staff accounts retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Post('staff')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Create a staff account (Hostel Manager, Caretaker, or System Admin)',
  })
  async createStaff(
    @Body() dto: CreateStaffDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.usersService.createStaff(dto, currentUser);
    return {
      message: 'Staff account created successfully',
      data,
    };
  }

  @Patch('staff/:id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Update staff profile, title, or assigned hostel (System Admin only)',
  })
  async updateStaff(
    @Param('id', staffIdPipe) id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.usersService.updateStaff(id, dto, currentUser);
    return {
      message: 'Staff account updated successfully',
      data,
    };
  }

  @Patch('staff/:id/status')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Update staff account status (ACTIVE/INACTIVE/SUSPENDED; self-modification blocked)',
  })
  async updateStaffStatus(
    @Param('id', staffIdPipe) id: string,
    @Body() dto: UpdateAccountStatusDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.usersService.updateStaffStatus(id, dto, currentUser);
    return {
      message: 'Staff account status updated successfully',
      data,
    };
  }

  @Patch('staff/:id/confidential-access')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Grant or revoke confidential complaint access on another System Admin account',
  })
  async updateConfidentialAccess(
    @Param('id', staffIdPipe) id: string,
    @Body() dto: UpdateConfidentialAccessDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.usersService.updateConfidentialAccess(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Confidential complaint access updated successfully',
      data,
    };
  }

  @Post('staff/:id/reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Reset a staff user password, revoke active sessions, and audit (System Admin only)',
  })
  async resetStaffPassword(
    @Param('id', staffIdPipe) id: string,
    @Body() dto: AdminResetPasswordDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.usersService.resetStaffPassword(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Staff password reset successfully',
      data,
    };
  }
}
