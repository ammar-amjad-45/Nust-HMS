import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hostel } from '../hostels/entities/hostel.entity';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import { Bed } from '../rooms/entities/bed.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { ClearanceController } from './clearance.controller';
import { ClearanceService } from './clearance.service';
import { ClearanceRequest } from './entities/clearance-request.entity';
import { SemesterFreezeRequest } from './entities/semester-freeze-request.entity';
import { SemesterFreezesController } from './semester-freezes.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SemesterFreezeRequest,
      ClearanceRequest,
      Student,
      Hostel,
      MessInvoice,
      RoomAllocation,
      Bed,
      Room,
    ]),
  ],
  controllers: [SemesterFreezesController, ClearanceController],
  providers: [ClearanceService],
  exports: [ClearanceService],
})
export class ClearanceModule {}
