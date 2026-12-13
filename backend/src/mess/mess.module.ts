import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { Hostel } from '../hostels/entities/hostel.entity';
import { LeaveRequest } from '../leaves/entities/leave-request.entity';
import { RoomAllocation } from '../rooms/entities/room-allocation.entity';
import { Student } from '../students/entities/student.entity';
import { SystemSetting } from '../system-config/entities/system-setting.entity';
import { MessFeedback } from './entities/mess-feedback.entity';
import { MessInvoiceAdjustment } from './entities/mess-invoice-adjustment.entity';
import { MessInvoice } from './entities/mess-invoice.entity';
import { MessMenu } from './entities/mess-menu.entity';
import { MessPaymentVerification } from './entities/mess-payment-verification.entity';
import { MessConfigService } from './mess-config.service';
import { MessInvoicesController } from './mess-invoices.controller';
import { MessInvoicesService } from './mess-invoices.service';
import { MessMenuFeedbackService } from './mess-menu-feedback.service';
import { MessController } from './mess.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SystemSetting,
      MessInvoice,
      MessInvoiceAdjustment,
      MessPaymentVerification,
      MessMenu,
      MessFeedback,
      Hostel,
      Student,
      LeaveRequest,
      AttendanceRecord,
      RoomAllocation,
    ]),
  ],
  controllers: [MessController, MessInvoicesController],
  providers: [MessConfigService, MessMenuFeedbackService, MessInvoicesService],
  exports: [MessConfigService, MessMenuFeedbackService, MessInvoicesService],
})
export class MessModule {}
