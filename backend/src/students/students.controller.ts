import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { StudentsService } from './students.service';

const studentUuidPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      message: 'The submitted data is invalid',
      code: 'VALIDATION_ERROR',
      details: [{ field: 'id', message: 'id must be a valid UUID' }],
    }),
});

@ApiTags('Students')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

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
}
