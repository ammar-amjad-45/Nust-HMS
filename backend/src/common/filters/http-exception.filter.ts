import {
    ArgumentsHost,
    Catch,
    ExceptionFilter,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
    private readonly logger = new Logger(AllExceptionsFilter.name);

    catch(exception: unknown, host: ArgumentsHost): void {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();

        let status = HttpStatus.INTERNAL_SERVER_ERROR;
        let message = 'An unexpected error occurred';
        let code = 'INTERNAL_SERVER_ERROR';
        let details: Array<{ field?: string; message: string }> = [];

        if (exception instanceof HttpException) {
            status = exception.getStatus();
            const res = exception.getResponse();

            if (typeof res === 'string') {
                message = res;
                code = this.statusToErrorCode(status);
            } else if (typeof res === 'object' && res !== null) {
                const body = res as Record<string, any>;
                message =
                    typeof body.message === 'string'
                        ? body.message
                        : Array.isArray(body.message)
                            ? body.message[0]
                            : exception.message;
                code =
                    typeof body.code === 'string'
                        ? body.code
                        : this.statusToErrorCode(status);
                if (Array.isArray(body.details)) {
                    details = body.details;
                }
            }
        } else {
            this.logger.error(
                'Unhandled exception',
                exception instanceof Error ? exception.stack : String(exception),
            );
        }

        response.status(status).json({
            success: false,
            message,
            error: {
                code,
                details,
            },
        });
    }

    private statusToErrorCode(status: number): string {
        switch (status) {
            case HttpStatus.BAD_REQUEST:
                return 'BAD_REQUEST';
            case HttpStatus.UNAUTHORIZED:
                return 'UNAUTHORIZED';
            case HttpStatus.FORBIDDEN:
                return 'FORBIDDEN';
            case HttpStatus.NOT_FOUND:
                return 'NOT_FOUND';
            case HttpStatus.CONFLICT:
                return 'CONFLICT';
            case HttpStatus.PAYLOAD_TOO_LARGE:
                return 'PAYLOAD_TOO_LARGE';
            case HttpStatus.UNPROCESSABLE_ENTITY:
                return 'UNPROCESSABLE_ENTITY';
            case HttpStatus.TOO_MANY_REQUESTS:
                return 'RATE_LIMITED';
            default:
                return 'INTERNAL_SERVER_ERROR';
        }
    }
}