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
import { CreateVehicleDto } from './dto/create-vehicle.dto';
import { QueryMyVehiclesDto } from './dto/query-my-vehicles.dto';
import { QueryVehiclesDto } from './dto/query-vehicles.dto';
import { VehicleDecisionDto } from './dto/vehicle-decision.dto';
import { VehiclesService } from './vehicles.service';

const vehicleIdPipe = createUuidPipe('id');

@ApiTags('Vehicles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehiclesService: VehiclesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Submit a vehicle registration request (STUDENT only; active/pending plate globally unique)',
  })
  async createRegistration(
    @Body() dto: CreateVehicleDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.vehiclesService.createRegistration(
      dto,
      currentUser,
    );
    return {
      message: 'Vehicle registration submitted successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student vehicle registrations',
  })
  async getMyRegistrations(
    @Query() query: QueryMyVehiclesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.vehiclesService.getMyRegistrations(
      query,
      currentUser,
    );
    return {
      message: 'My vehicle registrations retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List vehicle registrations (SYSTEM_ADMIN all hostels; HOSTEL_MANAGER assigned hostel only)',
  })
  async getRegistrations(
    @Query() query: QueryVehiclesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.vehiclesService.getRegistrations(
      query,
      currentUser,
    );
    return {
      message: 'Vehicle registrations retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Get vehicle registration details (role-scoped)',
  })
  async getRegistrationById(
    @Param('id', vehicleIdPipe) vehicleId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.vehiclesService.getRegistrationById(
      vehicleId,
      currentUser,
    );
    return {
      message: 'Vehicle registration retrieved successfully',
      data,
    };
  }

  @Patch(':id/decision')
  @Roles(UserRole.HOSTEL_MANAGER)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Approve or reject a PENDING vehicle registration (HOSTEL_MANAGER assigned hostel only)',
  })
  async decideRegistration(
    @Param('id', vehicleIdPipe) vehicleId: string,
    @Body() dto: VehicleDecisionDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.vehiclesService.decideRegistration(
      vehicleId,
      dto,
      currentUser,
    );
    return {
      message: `Vehicle registration ${dto.decision.toLowerCase()} successfully`,
      data,
    };
  }
}
