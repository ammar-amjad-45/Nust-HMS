import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { User } from '../users/entities/user.entity';
import { ProfileCorrectionRequest } from './entities/profile-correction-request.entity';
import { Student } from './entities/student.entity';
import { ProfileCorrectionsController } from './profile-corrections.controller';
import { ProfileCorrectionsService } from './profile-corrections.service';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Student,
      ProfileCorrectionRequest,
      RoomAllocation,
      User,
    ]),
  ],
  controllers: [StudentsController, ProfileCorrectionsController],
  providers: [StudentsService, ProfileCorrectionsService],
  exports: [StudentsService, ProfileCorrectionsService],
})
export class StudentsModule {}
