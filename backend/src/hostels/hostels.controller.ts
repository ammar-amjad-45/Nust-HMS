import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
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
import { AssignStudentHostelDto } from './dto/assign-student-hostel.dto';
import { CreateHostelDto } from './dto/create-hostel.dto';
import { UpdateHostelDto } from './dto/update-hostel.dto';
import { HostelsService } from './hostels.service';

const hostelIdPipe = createUuidPipe('hostelId');

@ApiTags('Hostels')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('hostels')
export class HostelsController {
  constructor(private readonly hostelsService: HostelsService) {}

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'List hostels with live occupancy summary (role scoped)',
  })
  async findAll(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.hostelsService.findAll(currentUser);
    return {
      message: 'Hostels retrieved successfully',
      data,
    };
  }

  @Post()
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({ summary: 'Create a new hostel (System Admin only)' })
  async create(
    @Body() dto: CreateHostelDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.hostelsService.create(dto, currentUser);
    return {
      message: 'Hostel created successfully',
      data,
    };
  }

  @Patch(':hostelId')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({ summary: 'Update hostel metadata (System Admin only)' })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  async update(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @Body() dto: UpdateHostelDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.hostelsService.update(hostelId, dto, currentUser);
    return {
      message: 'Hostel updated successfully',
      data,
    };
  }

  @Get(':hostelId/structure')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'Retrieve nested hostel floors, rooms, beds, and active occupant summaries',
  })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  async getStructure(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.hostelsService.getStructure(hostelId, currentUser);
    return {
      message: 'Hostel structure retrieved successfully',
      data,
    };
  }

  @Post(':hostelId/assign-student')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Assign or transfer a student to a hostel (closes any active room allocation)',
  })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  async assignStudent(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @Body() dto: AssignStudentHostelDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.hostelsService.assignStudent(
      hostelId,
      dto,
      currentUser,
    );
    return {
      message: 'Student assigned to hostel successfully',
      data,
    };
  }

  @Get(':hostelId/pending-allocations')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List students assigned to hostel with PENDING_ALLOCATION and no active room',
  })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  async getPendingAllocations(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.hostelsService.getPendingAllocations(
      hostelId,
      currentUser,
    );
    return {
      message: 'Pending allocations retrieved successfully',
      data,
    };
  }
}
