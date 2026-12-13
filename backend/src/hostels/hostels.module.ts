import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bed } from '../rooms/entities/bed.entity';
import { Floor } from '../rooms/entities/floor.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { User } from '../users/entities/user.entity';
import { Hostel } from './entities/hostel.entity';
import { HostelsController } from './hostels.controller';
import { HostelsService } from './hostels.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Hostel,
      Floor,
      Room,
      Bed,
      RoomAllocation,
      Student,
      User,
    ]),
  ],
  controllers: [HostelsController],
  providers: [HostelsService],
  exports: [HostelsService],
})
export class HostelsModule {}
