import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserRole } from '../common/constants/enums';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import {
  StudentProfileResponseDto,
  toStudentProfileResponseDto,
} from './dto/student-profile.response.dto';
import { Student } from './entities/student.entity';

@Injectable()
export class StudentsService {
  constructor(
    @InjectRepository(Student)
    private readonly studentRepo: Repository<Student>,
  ) {}

  async getMyProfile(
    currentUser: AuthenticatedUser,
  ): Promise<StudentProfileResponseDto> {
    const student = await this.studentRepo.findOne({
      where: { userId: currentUser.sub },
      relations: { user: true, hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    return toStudentProfileResponseDto(student);
  }

  async getStudentById(
    studentId: string,
    currentUser: AuthenticatedUser,
  ): Promise<StudentProfileResponseDto> {
    switch (currentUser.role) {
      case UserRole.STUDENT: {
        if (!currentUser.studentId || studentId !== currentUser.studentId) {
          throw new ForbiddenException({
            message: 'You do not have permission to access this student record',
            code: 'FORBIDDEN',
          });
        }
        const student = await this.findStudentByIdOrThrow(studentId);
        return toStudentProfileResponseDto(student);
      }

      case UserRole.HOSTEL_MANAGER: {
        if (!currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message: 'No hostel assigned to this staff account',
            code: 'FORBIDDEN',
          });
        }
        const student = await this.findStudentByIdOrThrow(studentId);
        if (student.hostelId !== currentUser.assignedHostelId) {
          throw new ForbiddenException({
            message: 'You can only access students in your assigned hostel',
            code: 'FORBIDDEN',
          });
        }
        return toStudentProfileResponseDto(student);
      }

      case UserRole.SYSTEM_ADMIN: {
        const student = await this.findStudentByIdOrThrow(studentId);
        return toStudentProfileResponseDto(student);
      }

      default: {
        throw new ForbiddenException({
          message: 'You do not have permission to access this resource',
          code: 'FORBIDDEN',
        });
      }
    }
  }

  private async findStudentByIdOrThrow(studentId: string): Promise<Student> {
    const student = await this.studentRepo.findOne({
      where: { id: studentId },
      relations: { user: true, hostel: true },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found',
        code: 'STUDENT_PROFILE_NOT_FOUND',
      });
    }

    return student;
  }
}
