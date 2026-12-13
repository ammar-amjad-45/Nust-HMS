import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { AllocationsService } from './allocations.service';
import { CreateAllocationDto } from './dto/create-allocation.dto';
import { QueryAllocationsDto } from './dto/query-allocations.dto';
import { ReleaseAllocationDto } from './dto/release-allocation.dto';

const allocationIdPipe = createUuidPipe('id');

@ApiTags('Allocations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('allocations')
export class AllocationsController {
  constructor(private readonly allocationsService: AllocationsService) {}

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'List room/bed allocations with pagination and hostel scoping',
  })
  async findAll(
    @Query() query: QueryAllocationsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.allocationsService.findAll(query, currentUser);
    return {
      message: 'Allocations retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Post()
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Allocate a student to an available bed (Hostel Manager only)',
  })
  async allocate(
    @Body() dto: CreateAllocationDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.allocationsService.allocate(dto, currentUser);
    return {
      message: 'Room bed allocated successfully',
      data,
    };
  }

  @Post(':id/release')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Release an active room/bed allocation (Hostel Manager only)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async release(
    @Param('id', allocationIdPipe) id: string,
    @Body() dto: ReleaseAllocationDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.allocationsService.release(id, dto, currentUser);
    return {
      message: 'Room allocation released successfully',
      data,
    };
  }
}
