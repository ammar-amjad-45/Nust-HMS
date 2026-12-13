import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hostel } from '../hostels/entities/hostel.entity';
import { Student } from '../students/entities/student.entity';
import { HostelGeofence } from './entities/hostel-geofence.entity';
import { SystemSetting } from './entities/system-setting.entity';
import { SystemConfigController } from './system-config.controller';
import { SystemConfigService } from './system-config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SystemSetting,
      HostelGeofence,
      Hostel,
      Student,
    ]),
  ],
  controllers: [SystemConfigController],
  providers: [SystemConfigService],
  exports: [SystemConfigService],
})
export class SystemConfigModule {}
