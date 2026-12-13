import {
  Body,
  Controller,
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
import { CreateBedDto } from './dto/create-bed.dto';
import { CreateFloorDto } from './dto/create-floor.dto';
import { CreateRoomDto } from './dto/create-room.dto';
import { UpdateBedDto } from './dto/update-bed.dto';
import { UpdateFloorDto } from './dto/update-floor.dto';
import { UpdateRoomDto } from './dto/update-room.dto';
import { RoomsService } from './rooms.service';

const hostelIdPipe = createUuidPipe('hostelId');
const floorIdPipe = createUuidPipe('floorId');
const roomIdPipe = createUuidPipe('roomId');
const bedIdPipe = createUuidPipe('bedId');

@ApiTags('Rooms & Structure')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SYSTEM_ADMIN)
@Controller()
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  @Post('hostels/:hostelId/floors')
  @ApiOperation({ summary: 'Create a floor inside a hostel (System Admin only)' })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  async createFloor(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @Body() dto: CreateFloorDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.roomsService.createFloor(hostelId, dto, currentUser);
    return {
      message: 'Floor created successfully',
      data,
    };
  }

  @Patch('floors/:floorId')
  @ApiOperation({ summary: 'Update a floor (System Admin only)' })
  @ApiParam({ name: 'floorId', format: 'uuid' })
  async updateFloor(
    @Param('floorId', floorIdPipe) floorId: string,
    @Body() dto: UpdateFloorDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.roomsService.updateFloor(floorId, dto, currentUser);
    return {
      message: 'Floor updated successfully',
      data,
    };
  }

  @Post('floors/:floorId/rooms')
  @ApiOperation({
    summary: 'Create a room on a floor with optional auto-created beds (System Admin only)',
  })
  @ApiParam({ name: 'floorId', format: 'uuid' })
  async createRoom(
    @Param('floorId', floorIdPipe) floorId: string,
    @Body() dto: CreateRoomDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.roomsService.createRoom(floorId, dto, currentUser);
    return {
      message: 'Room created successfully',
      data,
    };
  }

  @Patch('rooms/:roomId')
  @ApiOperation({ summary: 'Update room metadata or status (System Admin only)' })
  @ApiParam({ name: 'roomId', format: 'uuid' })
  async updateRoom(
    @Param('roomId', roomIdPipe) roomId: string,
    @Body() dto: UpdateRoomDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.roomsService.updateRoom(roomId, dto, currentUser);
    return {
      message: 'Room updated successfully',
      data,
    };
  }

  @Post('rooms/:roomId/beds')
  @ApiOperation({ summary: 'Create a bed inside a room (System Admin only)' })
  @ApiParam({ name: 'roomId', format: 'uuid' })
  async createBed(
    @Param('roomId', roomIdPipe) roomId: string,
    @Body() dto: CreateBedDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.roomsService.createBed(roomId, dto, currentUser);
    return {
      message: 'Bed created successfully',
      data,
    };
  }

  @Patch('beds/:bedId')
  @ApiOperation({ summary: 'Update bed label or status (System Admin only)' })
  @ApiParam({ name: 'bedId', format: 'uuid' })
  async updateBed(
    @Param('bedId', bedIdPipe) bedId: string,
    @Body() dto: UpdateBedDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.roomsService.updateBed(bedId, dto, currentUser);
    return {
      message: 'Bed updated successfully',
      data,
    };
  }
}
