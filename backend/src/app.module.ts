import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AnnouncementsModule } from './announcements/announcements.module';
import { AttendanceModule } from './attendance/attendance.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { ClearanceModule } from './clearance/clearance.module';
import { ComplaintsModule } from './complaints/complaints.module';
import { HostelsModule } from './hostels/hostels.module';
import { LeavesModule } from './leaves/leaves.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { MessModule } from './mess/mess.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReportsModule } from './reports/reports.module';
import { RoomsModule } from './rooms/rooms.module';
import { StudentsModule } from './students/students.module';
import { SystemConfigModule } from './system-config/system-config.module';
import { UsersModule } from './users/users.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { VisitorsModule } from './visitors/visitors.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: Number(config.get<string>('DB_PORT', '5432')),
        username: config.get<string>('DB_USERNAME', 'postgres'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME', 'nust_hms_dev'),
        autoLoadEntities: true,
        synchronize: false,
      }),
    }),
    AuditModule,
    AuthModule,
    AnnouncementsModule,
    AttendanceModule,
    ClearanceModule,
    ComplaintsModule,
    HostelsModule,
    LeavesModule,
    MaintenanceModule,
    MessModule,
    NotificationsModule,
    ReportsModule,
    RoomsModule,
    StudentsModule,
    SystemConfigModule,
    UsersModule,
    VehiclesModule,
    VisitorsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule { }