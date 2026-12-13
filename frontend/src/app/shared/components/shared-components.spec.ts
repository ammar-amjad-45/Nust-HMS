import { TestBed } from '@angular/core/testing';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { PkrCurrencyPipe } from '../pipes/pkr-currency.pipe';
import { InitialsPipe } from '../pipes/initials.pipe';
import { AppIconComponent } from './app-icon/app-icon.component';
import { ALL_ICON_NAMES } from './app-icon/icon-paths';
import { StatusBadgeComponent } from './status-badge/status-badge.component';
import { toneForStatus } from './status-badge/status-map';

describe('Phase 3 Shared Design System & Components', () => {
  it('preserves all 61 original prototype SVG icons and renders AppIconComponent', async () => {
    expect(ALL_ICON_NAMES.length).toBe(61);
    expect(ALL_ICON_NAMES).toContain('home');
    expect(ALL_ICON_NAMES).toContain('calcheck');
    expect(ALL_ICON_NAMES).toContain('clipcheck');

    await TestBed.configureTestingModule({
      imports: [AppIconComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(AppIconComponent);
    fixture.componentRef.setInput('name', 'building');
    fixture.componentRef.setInput('size', 'lg');
    fixture.detectChanges();

    const svg = fixture.nativeElement.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg.getAttribute('class')).toContain('ic-lg');
  });

  it('maps status labels to the approved semantic tones in StatusBadgeComponent', async () => {
    expect(toneForStatus('Approved')).toBe('success');
    expect(toneForStatus('Pending Verification')).toBe('warning');
    expect(toneForStatus('Absent')).toBe('danger');
    expect(toneForStatus('Not Marked')).toBe('warning');
    expect(toneForStatus('Needs Review')).toBe('warning');
    expect(toneForStatus('Forwarded to DD Hostels')).toBe('info');
    expect(toneForStatus('Draft')).toBe('neutral');

    await TestBed.configureTestingModule({
      imports: [StatusBadgeComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(StatusBadgeComponent);
    fixture.componentRef.setInput('label', 'Manually Verified');
    fixture.componentRef.setInput('small', true);
    fixture.detectChanges();

    const badgeEl = fixture.nativeElement.querySelector('.badge');
    expect(badgeEl.className).toContain('t-success');
    expect(badgeEl.className).toContain('badge-sm');
    expect(badgeEl.textContent.trim()).toContain('Manually Verified');
  });

  it('manages ToastService queue add and dismiss cleanly', () => {
    const toast = TestBed.inject(ToastService);
    toast.clear();

    const id = toast.show('Saved', 'success', 'Notice', 0);
    expect(toast.items().length).toBe(1);
    expect(toast.items()[0].tone).toBe('success');

    toast.dismiss(id);
    expect(toast.items().length).toBe(0);
  });

  it('resolves ConfirmDialogService promises on confirm and cancel', async () => {
    const dialog = TestBed.inject(ConfirmDialogService);

    const promiseTrue = dialog.confirm({
      title: 'Confirm?',
      message: 'Proceed with action.',
    });
    expect(dialog.pending()?.options.title).toBe('Confirm?');
    dialog.complete(true);
    expect(await promiseTrue).toBe(true);
    expect(dialog.pending()).toBeNull();

    const promiseFalse = dialog.confirm({
      title: 'Delete?',
      message: 'Cannot be undone.',
      danger: true,
    });
    expect(dialog.pending()?.options.tone).toBe('danger');
    dialog.complete(false);
    expect(await promiseFalse).toBe(false);
  });

  it('formats currency and initials cleanly with shared pipes', () => {
    const pkr = new PkrCurrencyPipe();
    expect(pkr.transform(1500)).toBe('PKR 1,500');
    expect(pkr.transform(null)).toBe('PKR —');

    const initials = new InitialsPipe();
    expect(initials.transform('First Last')).toBe('FL');
    expect(initials.transform('')).toBe('?');
  });
});
