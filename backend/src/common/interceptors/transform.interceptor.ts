import {
    CallHandler,
    ExecutionContext,
    Injectable,
    NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiSuccessResponse<T> {
    success: true;
    message: string;
    data: T;
    meta?: Record<string, unknown>;
}

@Injectable()
export class TransformInterceptor<T>
    implements NestInterceptor<T, ApiSuccessResponse<T>> {
    intercept(
        _context: ExecutionContext,
        next: CallHandler,
    ): Observable<ApiSuccessResponse<T>> {
        return next.handle().pipe(
            map((response: any) => {
                if (
                    response &&
                    typeof response === 'object' &&
                    response.success === true
                ) {
                    return response as ApiSuccessResponse<T>;
                }

                if (
                    response &&
                    typeof response === 'object' &&
                    'data' in response &&
                    ('message' in response || 'meta' in response)
                ) {
                    return {
                        success: true,
                        message: response.message ?? 'Request successful',
                        data: response.data,
                        ...(response.meta ? { meta: response.meta } : {}),
                    };
                }

                return {
                    success: true,
                    message: 'Request successful',
                    data: response ?? null,
                };
            }),
        );
    }
}