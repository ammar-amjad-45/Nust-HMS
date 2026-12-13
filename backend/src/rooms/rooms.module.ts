import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { AllocationsController } from './allocations.controller';
import { AllocationsService } from './allocations.service';
import { Bed } from './entities/bed.entity';
import { Floor } from './entities/floor.entity';
import { RoomAllocation } from './entities/room-allocation.entity';
import { Room } from './entities/room.entity';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Hostel,
      Floor,
      Room,
      Bed,
      RoomAllocation,
      Student,
    ]),
  ],
  controllers: [RoomsController, AllocationsController],
  providers: [RoomsService, AllocationsService],
  exports: [RoomsService, AllocationsService],
})
export class RoomsModule {}
