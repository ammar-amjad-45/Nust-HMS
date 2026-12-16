import { IconName } from '../app-icon/icon-paths';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const TONE_ICON: Readonly<Record<StatusTone, IconName>> = {
  success: 'check',
  warning: 'clock',
  danger: 'x',
  info: 'arrowr',
  neutral: 'dash',
};

const STATUS_GROUPS: Readonly<Record<StatusTone, readonly string[]>> = {
  success: [
    'Approved',
    'Paid',
    'Present',
    'Verified',
    'Configured',
    'Manually Verified',
    'Resolved',
    'Completed',
    'Cleared',
    'Active',
    'Allocated',
    'Returned',
    'Published',
    'Success',
    'Forwarded decision: Approved',
  ],
  warning: [
    'Pending',
    'Pending Verification',
    'Pending allocation',
    'In Progress',
    'Under Review',
    'Submitted',
    'Awaiting checks',
    'Extension requested',
    'Cancellation requested',
    'Scheduled',
    'Late',
    'Not Marked',
    'Not marked',
    'Needs Review',
    'Sensitive',
  ],
  danger: [
    'Rejected',
    'Overdue',
    'Absent',
    'Failed',
    'Suspended',
    'Not cleared',
    'Overdue return',
    'Unpaid',
    'Denied',
  ],
  info: [
    'Forwarded',
    'Forwarded to DD Hostels',
    'Assigned',
    'On leave',
    'On Leave',
    'Upcoming',
    'New',
    'Ordinary',
  ],
  neutral: [
    'Draft',
    'Cancelled',
    'Closed',
    'Inactive',
    'Expired',
    'Not started',
    'Registered',
    'Not assigned',
    'Not set',
    'Withdrawn',
  ],
};

const LOOKUP: Record<string, StatusTone> = {};
for (const [tone, labels] of Object.entries(STATUS_GROUPS) as [StatusTone, readonly string[]][]) {
  for (const label of labels) {
    LOOKUP[label.toLowerCase()] = tone;
  }
}

export function toneForStatus(label: string): StatusTone {
  return LOOKUP[String(label).toLowerCase()] ?? 'neutral';
}
