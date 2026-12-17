import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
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
import { BulkImportStudentsDto } from './dto/bulk-import-students.dto';
import { CreateStudentDto } from './dto/create-student.dto';
import { QueryStudentsDto } from './dto/query-students.dto';
import { UpdateStudentStatusDto } from './dto/update-student-status.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { StudentsService } from './students.service';

const studentUuidPipe = createUuidPipe('id');

@ApiTags('Students')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List/search/filter students (SYSTEM_ADMIN full across hostels; HOSTEL_MANAGER operational within assigned hostel)',
  })
  async listStudents(
    @Query() query: QueryStudentsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.studentsService.listStudents(query, currentUser);
    return {
      message: 'Students retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Create a new student account and profile atomically (System Admin only)',
  })
  async createStudent(
    @Body() dto: CreateStudentDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.studentsService.createStudent(dto, currentUser);
    return {
      message: 'Student created successfully',
      data,
    };
  }

  @Post('bulk-import')
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Bulk import students via CSV content or structured rows atomically (System Admin only)',
  })
  async bulkImportStudents(
    @Body() dto: BulkImportStudentsDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.studentsService.bulkImportStudents(
      dto,
      currentUser,
    );
    return {
      message: `${data.importedCount} student(s) imported successfully`,
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Retrieve authenticated student own profile' })
  async getMyProfile(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.studentsService.getMyProfile(currentUser);
    return {
      message: 'Student profile retrieved successfully',
      data,
    };
  }

  @Get('me/room')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Retrieve authenticated student active room allocation, roommates, manager contacts, and history',
  })
  async getMyRoom(@CurrentUser() currentUser: AuthenticatedUser) {
    const data = await this.studentsService.getMyRoom(currentUser);
    return {
      message: 'Student room details retrieved successfully',
      data,
    };
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Retrieve student profile by UUID (role and hostel scoped)',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'Student profile UUID',
  })
  async getStudentById(
    @Param('id', studentUuidPipe) id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.studentsService.getStudentById(id, currentUser);
    return {
      message: 'Student profile retrieved successfully',
      data,
    };
  }

  @Patch(':id')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Update non-CMS student profile fields (System Admin only)',
  })
  async updateStudent(
    @Param('id', studentUuidPipe) id: string,
    @Body() dto: UpdateStudentDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.studentsService.updateStudent(id, dto, currentUser);
    return {
      message: 'Student updated successfully',
      data,
    };
  }

  @Patch(':id/status')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Update student login account status (ACTIVE/INACTIVE/SUSPENDED) and revoke tokens if not ACTIVE',
  })
  async updateStudentStatus(
    @Param('id', studentUuidPipe) id: string,
    @Body() dto: UpdateStudentStatusDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.studentsService.updateStudentStatus(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Student account status updated successfully',
      data,
    };
  }
}
