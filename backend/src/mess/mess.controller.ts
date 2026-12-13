import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { DayOfWeek, MealType, UserRole } from '../common/constants/enums';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { createUuidPipe } from '../common/pipes/uuid-validation.pipe';
import { CreateMessFeedbackDto } from './dto/create-mess-feedback.dto';
import {
  QueryMessFeedbackDto,
  QueryMyMessFeedbackDto,
} from './dto/query-mess-feedback.dto';
import { UpdateMessConfigDto } from './dto/update-mess-config.dto';
import { UpdateMessFeedbackStatusDto } from './dto/update-mess-feedback-status.dto';
import { UpsertMessMenuDto } from './dto/upsert-mess-menu.dto';
import { MessConfigService } from './mess-config.service';
import { MessMenuFeedbackService } from './mess-menu-feedback.service';

const hostelIdPipe = createUuidPipe('hostelId');
const feedbackIdPipe = createUuidPipe('id');

const dayOfWeekPipe = new ParseEnumPipe(DayOfWeek, {
  exceptionFactory: () =>
    new BadRequestException({
      message: 'The submitted data is invalid',
      code: 'VALIDATION_ERROR',
      details: [
        {
          field: 'dayOfWeek',
          message: `dayOfWeek must be one of: ${Object.values(DayOfWeek).join(', ')}`,
        },
      ],
    }),
});

const mealTypePipe = new ParseEnumPipe(MealType, {
  exceptionFactory: () =>
    new BadRequestException({
      message: 'The submitted data is invalid',
      code: 'VALIDATION_ERROR',
      details: [
        {
          field: 'mealType',
          message: `mealType must be one of: ${Object.values(MealType).join(', ')}`,
        },
      ],
    }),
});

@ApiTags('Mess & Billing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('mess')
export class MessController {
  constructor(
    private readonly messConfigService: MessConfigService,
    private readonly messMenuFeedbackService: MessMenuFeedbackService,
  ) {}

  @Get('config')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER, UserRole.STUDENT)
  @ApiOperation({ summary: 'Retrieve current mess billing configuration' })
  async getConfig() {
    const data = await this.messConfigService.getMessConfig();
    return {
      message: 'Mess billing configuration retrieved successfully',
      data,
    };
  }

  @Patch('config')
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary: 'Update mess billing configuration (System Admin only)',
  })
  async updateConfig(
    @Body() dto: UpdateMessConfigDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messConfigService.updateMessConfig(
      dto,
      currentUser,
    );
    return {
      message: 'Mess billing configuration updated successfully',
      data,
    };
  }

  @Get('menu')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER, UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Retrieve 7-day weekly mess menu and today menu (role and hostel scoped)',
  })
  @ApiQuery({ name: 'hostelId', required: false, format: 'uuid' })
  async getMenu(
    @Query('hostelId') hostelId: string | undefined,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messMenuFeedbackService.getMenu(
      hostelId,
      currentUser,
    );
    return {
      message: 'Mess menu retrieved successfully',
      data,
    };
  }

  @Put('menu/:hostelId/:dayOfWeek/:mealType')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Upsert a meal slot on a hostel weekly menu (hostel scoped)',
  })
  @ApiParam({ name: 'hostelId', format: 'uuid' })
  @ApiParam({ name: 'dayOfWeek', enum: DayOfWeek })
  @ApiParam({ name: 'mealType', enum: MealType })
  async upsertMenu(
    @Param('hostelId', hostelIdPipe) hostelId: string,
    @Param('dayOfWeek', dayOfWeekPipe) dayOfWeek: DayOfWeek,
    @Param('mealType', mealTypePipe) mealType: MealType,
    @Body() dto: UpsertMessMenuDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messMenuFeedbackService.upsertMenu(
      hostelId,
      dayOfWeek,
      mealType,
      dto,
      currentUser,
    );
    return {
      message: 'Mess menu updated successfully',
      data,
    };
  }

  @Post('feedback')
  @Roles(UserRole.STUDENT)
  @ApiOperation({ summary: 'Submit student meal feedback (Student only)' })
  async createFeedback(
    @Body() dto: CreateMessFeedbackDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messMenuFeedbackService.createFeedback(
      dto,
      currentUser,
    );
    return {
      message: 'Mess feedback submitted successfully',
      data,
    };
  }

  @Get('feedback/me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary: 'List authenticated student own mess feedback (paginated)',
  })
  async getMyFeedback(
    @Query() query: QueryMyMessFeedbackDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.messMenuFeedbackService.getMyFeedback(
      query,
      currentUser,
    );
    return {
      message: 'Student mess feedback retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get('feedback')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'List mess feedback across hostels or assigned hostel (paginated)',
  })
  async findAllFeedback(
    @Query() query: QueryMessFeedbackDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.messMenuFeedbackService.findAllFeedback(
      query,
      currentUser,
    );
    return {
      message: 'Mess feedback retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Patch('feedback/:id/status')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary: 'Update mess feedback status and staff remarks (hostel scoped)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  async updateFeedbackStatus(
    @Param('id', feedbackIdPipe) id: string,
    @Body() dto: UpdateMessFeedbackStatusDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messMenuFeedbackService.updateFeedbackStatus(
      id,
      dto,
      currentUser,
    );
    return {
      message: 'Mess feedback status updated successfully',
      data,
    };
  }
}
