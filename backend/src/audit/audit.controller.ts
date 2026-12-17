import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '../common/constants/enums';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { AuditService } from './audit.service';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('hostel')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List recent hostel-scoped activity logs for the assigned Hostel Manager (excludes confidential grievances)',
  })
  async findHostelActivity(
    @Query() query: QueryAuditLogsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.auditService.findHostelActivity(
      query,
      currentUser,
    );
    return {
      message: 'Hostel activity logs retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'List append-only audit logs with filtering and pagination (confidential grievance entries filtered unless authorized)',
  })
  async findAll(
    @Query() query: QueryAuditLogsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.auditService.findAll(query, currentUser);
    return {
      message: 'Audit logs retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }
}
