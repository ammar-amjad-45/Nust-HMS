import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { UserRole } from '../common/constants/enums';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import type { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { createUuidPipe } from '../common/pipes/uuid-validation.pipe';
import { CreateInvoiceAdjustmentDto } from './dto/create-invoice-adjustment.dto';
import { GenerateMessInvoicesDto } from './dto/generate-mess-invoices.dto';
import { MarkPendingVerificationDto } from './dto/mark-pending-verification.dto';
import {
  QueryMessInvoicesDto,
  QueryMyMessInvoicesDto,
} from './dto/query-mess-invoices.dto';
import { VerifyMessPaymentDto } from './dto/verify-mess-payment.dto';
import { MessInvoicesService } from './mess-invoices.service';

const invoiceIdPipe = createUuidPipe('id');

@ApiTags('Mess & Billing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('mess/invoices')
export class MessInvoicesController {
  constructor(private readonly messInvoicesService: MessInvoicesService) {}

  @Post('generate')
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiOperation({
    summary:
      'Generate monthly mess fee invoices idempotently using leave mess-off and frozen billing policy (SYSTEM_ADMIN only)',
  })
  async generateInvoices(
    @Body() dto: GenerateMessInvoicesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messInvoicesService.generateInvoices(
      dto,
      currentUser,
    );
    return {
      message: 'Mess invoices generation completed successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.STUDENT)
  @ApiOperation({
    summary:
      'Get authenticated student mess billing overview and paginated invoice history',
  })
  async getMyInvoices(
    @Query() query: QueryMyMessInvoicesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.messInvoicesService.getMyInvoices(
      query,
      currentUser,
    );
    return {
      message: 'My mess invoices retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get()
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.HOSTEL_MANAGER)
  @ApiOperation({
    summary:
      'List mess invoices (SYSTEM_ADMIN all hostels; HOSTEL_MANAGER assigned hostel only)',
  })
  async getInvoices(
    @Query() query: QueryMessInvoicesDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const result = await this.messInvoicesService.getInvoices(
      query,
      currentUser,
    );
    return {
      message: 'Mess invoices retrieved successfully',
      data: result.data,
      meta: result.meta,
    };
  }

  @Get(':id/challan-pdf')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiProduces('application/pdf')
  @ApiOperation({
    summary:
      'Download 3-copy (Bank, Office, Student) NUST Mess Fee Challan PDF',
  })
  async downloadChallanPdf(
    @Param('id', invoiceIdPipe) invoiceId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { filename, buffer } = await this.messInvoicesService.getChallanPdf(
      invoiceId,
      currentUser,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  }

  @Get(':id')
  @Roles(UserRole.STUDENT, UserRole.HOSTEL_MANAGER, UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Get detailed mess invoice breakdown, adjustments, and payment verification record',
  })
  async getInvoiceById(
    @Param('id', invoiceIdPipe) invoiceId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messInvoicesService.getInvoiceById(
      invoiceId,
      currentUser,
    );
    return {
      message: 'Mess invoice retrieved successfully',
      data,
    };
  }

  @Post(':id/adjustments')
  @HttpCode(HttpStatus.CREATED)
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Record an auditable positive or negative adjustment on an unpaid invoice (SYSTEM_ADMIN only)',
  })
  async addAdjustment(
    @Param('id', invoiceIdPipe) invoiceId: string,
    @Body() dto: CreateInvoiceAdjustmentDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messInvoicesService.addAdjustment(
      invoiceId,
      dto,
      currentUser,
    );
    return {
      message: 'Mess invoice adjustment recorded successfully',
      data,
    };
  }

  @Post(':id/mark-pending-verification')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.STUDENT)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Mark own unpaid mess invoice as PENDING_VERIFICATION after payment submission (STUDENT only)',
  })
  async markPendingVerification(
    @Param('id', invoiceIdPipe) invoiceId: string,
    @Body() dto: MarkPendingVerificationDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messInvoicesService.markPendingVerification(
      invoiceId,
      dto,
      currentUser,
    );
    return {
      message: 'Invoice marked as pending payment verification',
      data,
    };
  }

  @Post(':id/verify-payment')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.SYSTEM_ADMIN)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary:
      'Verify full payment with Accounts Department signatory details and mark invoice PAID (SYSTEM_ADMIN only)',
  })
  async verifyPayment(
    @Param('id', invoiceIdPipe) invoiceId: string,
    @Body() dto: VerifyMessPaymentDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    const data = await this.messInvoicesService.verifyPayment(
      invoiceId,
      dto,
      currentUser,
    );
    return {
      message: 'Mess payment verified and invoice marked PAID successfully',
      data,
    };
  }
}
