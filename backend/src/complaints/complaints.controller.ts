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
import { ComplaintsService } from './complaints.service';
import { CreateComplaintDto } from './dto/create-complaint.dto';
import { QueryComplaintsDto } from './dto/query-complaints.dto';
import { QueryMyComplaintsDto } from './dto/query-my-complaints.dto';
import { UpdateComplaintStatusDto } from './dto/update-complaint-status.dto';

const complaintIdPipe = createUuidPipe('id');

@ApiTags('Complaints')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('complaints')
export class ComplaintsController {
  constructor(private readonly complaintsService: ComplaintsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Submit a complaint (STUDENT only; ADMIN_GRIEVANCE automatically isolated from Hostel Managers)',
  })
  async createComplaint(
    @Body() dto: CreateComplaintDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.complaintsService.createComplaint(dto, currentUser);
    return {
      message: 'Complaint submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student complaints',
  })
  async getMyComplaints(
    @Query() query: QueryMyComplaintsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.complaintsService.getMyComplaints(
      query,
      currentUser,
    );
    return {
      message: 'My complaints retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List complaints (SYSTEM_ADMIN all including confidential; HOSTEL_MANAGER assigned hostel non-confidential only)',
  })
  async getComplaints(
    @Query() query: QueryComplaintsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.complaintsService.getComplaints(
      query,
      currentUser,
    );
    return {
      message: 'Complaints retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Get complaint details (confidential grievances return 403 FORBIDDEN for HOSTEL_MANAGER)',
  })
  async getComplaintById(
    @Param('id', complaintIdPipe) complaintId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.complaintsService.getComplaintById(
      complaintId,
      currentUser,
    );
    return {
      message: 'Complaint retrieved successfully',
      data,
    };
  }

  @Patch(':id/status')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Update complaint status & emit student notification (confidential grievances SYSTEM_ADMIN only)',
  })
  async updateStatus(
    @Param('id', complaintIdPipe) complaintId: string,
    @Body() dto: UpdateComplaintStatusDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.complaintsService.updateStatus(
      complaintId,
      dto,
      currentUser,
    );
    return {
      message: 'Complaint status updated successfully',
      data,
    };
  }
}
