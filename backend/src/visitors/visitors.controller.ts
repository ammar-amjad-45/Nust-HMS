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
import { CreateVisitorRequestDto } from './dto/create-visitor-request.dto';
import { QueryMyVisitorsDto } from './dto/query-my-visitors.dto';
import { QueryVisitorsDto } from './dto/query-visitors.dto';
import { VisitorDecisionDto } from './dto/visitor-decision.dto';
import { VisitorsService } from './visitors.service';

const visitorIdPipe = createUuidPipe('id');

@ApiTags('Visitors')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('visitors')
export class VisitorsController {
  constructor(private readonly visitorsService: VisitorsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Submit a campus visitor entry request (STUDENT only; NUST campus entry only)',
  })
  async createRequest(
    @Body() dto: CreateVisitorRequestDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.visitorsService.createRequest(dto, currentUser);
    return {
      message: 'Visitor request submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student visitor requests',
  })
  async getMyRequests(
    @Query() query: QueryMyVisitorsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.visitorsService.getMyRequests(query, currentUser);
    return {
      message: 'My visitor requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List visitor requests (SYSTEM_ADMIN all hostels; HOSTEL_MANAGER assigned hostel only)',
  })
  async getRequests(
    @Query() query: QueryVisitorsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.visitorsService.getRequests(query, currentUser);
    return {
      message: 'Visitor requests retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Get visitor request details (role-scoped)',
  })
  async getRequestById(
    @Param('id', visitorIdPipe) requestId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.visitorsService.getRequestById(
      requestId,
      currentUser,
    );
    return {
      message: 'Visitor request retrieved successfully',
      data,
    };
  }

  @Patch(':id/decision')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Approve or reject a PENDING visitor request (HOSTEL_MANAGER assigned hostel only)',
  })
  async decideRequest(
    @Param('id', visitorIdPipe) requestId: string,
    @Body() dto: VisitorDecisionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.visitorsService.decideRequest(
      requestId,
      dto,
      currentUser,
    );
    return {
      message: `Visitor request ${dto.decision.toLowerCase()} successfully`,
      data,
    };
  }
}
