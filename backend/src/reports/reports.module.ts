import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Announcement } from '../announcements/entities/announcement.entity';
import { AttendanceAttempt } from '../attendance/entities/attendance-attempt.entity';
import { AttendanceCorrection } from '../attendance/entities/attendance-correction.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { ClearanceRequest } from '../clearance/entities/clearance-request.entity';
import { SemesterFreezeRequest } from '../clearance/entities/semester-freeze-request.entity';
import { Complaint } from '../complaints/entities/complaint.entity';
import { Hostel } from '../hostels/entities/hostel.entity';
import { LeaveExtension } from '../leaves/entities/leave-extension.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { MaintenanceRequest } from '../maintenance/entities/maintenance-request.entity';
import { MessInvoice } from '../mess/entities/mess-invoice.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { Bed } from '../rooms/entities/bed.entity';
import { Floor } from '../rooms/entities/floor.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Room } from '../rooms/entities/room.entity';
import { Student } from '../students/entities/student.entity';
import { SystemConfigModule } from '../system-config/system-config.module';
import { VehicleRegistration } from '../vehicles/entities/vehicle-registration.entity';
import { VisitorRequest } from '../visitors/entities/visitor-request.entity';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    SystemConfigModule,
    TypeOrmModule.forFeature([
      Student,
      Hostel,
      Floor,
      Room,
      Bed,
      RoomAllocation,
      AttendanceRecord,
      AttendanceAttempt,
      AttendanceCorrection,
      LeaveRequest,
      LeaveExtension,
      MessInvoice,
      MaintenanceRequest,
      VisitorRequest,
      VehicleRegistration,
      Complaint,
      Announcement,
      Notification,
      SemesterFreezeRequest,
      ClearanceRequest,
      AuditLog,
    ]),
  ],
  controllers: [DashboardController, ReportsController],
  providers: [DashboardService, ReportsService],
  exports: [DashboardService, ReportsService],
})
export class ReportsModule {}
