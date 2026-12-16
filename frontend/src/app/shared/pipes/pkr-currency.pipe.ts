import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'pkr' })
export class PkrCurrencyPipe implements PipeTransform {
  /**
   * Formats numeric or Contract 00/05 fixed 2-decimal PKR string values (e.g. `"20700.00"`).
   */
  transform(value: number | string | null | undefined): string {
    if (value === null || value === undefined || value === '') {
      return 'PKR —';
    }
    const numeric = typeof value === 'string' ? Number(value) : value;
    if (!Number.isFinite(numeric)) {
      return 'PKR —';
    }
    const hasFraction = Math.abs(numeric % 1) > 0.0001;
    return `PKR ${numeric.toLocaleString('en-US', {
      minimumFractionDigits: hasFraction ? 2 : 0,
      maximumFractionDigits: hasFraction ? 2 : 0,
    })}`;
  }
}
