import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { VisitorRequest } from './entities/visitor-request.entity';
import { VisitorsController } from './visitors.controller';
import { VisitorsService } from './visitors.service';

@Module({
  imports: [TypeOrmModule.forFeature([VisitorRequest, Student, Hostel])],
  controllers: [VisitorsController],
  providers: [VisitorsService],
  exports: [VisitorsService],
})
export class VisitorsModule {}
