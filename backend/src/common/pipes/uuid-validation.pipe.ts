import { BadRequestException, ParseUUIDPipe } from '@nestjs/common';

export function createUuidPipe(fieldName = 'id'): ParseUUIDPipe {
  return new ParseUUIDPipe({
    version: '4',
    exceptionFactory: () =>
      new BadRequestException({
        message: 'The submitted data is invalid',
        code: 'VALIDATION_ERROR',
        details: [
          { field: fieldName, message: `${fieldName} must be a valid UUID` },
        ],
      }),
  });
}
