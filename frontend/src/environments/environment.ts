import { AppEnvironment } from './environment.model';

export type { AppEnvironment };

export const environment: AppEnvironment = {
  production: true,
  appName: 'Hostel Management System',
  shortName: 'NUST HMS',
  apiBaseUrl: '/api/v1',
  logoAssetPath: '/assets/images/nust-logo-placeholder.svg',
  enableDevFixtures: false,
  enableDevPreview: false,
  breakpoints: {
    drawer: 1024,
    studentBottomNav: 768,
  },
  attendance: {
    windowStartPkt: '22:30',
    windowEndPkt: '23:30',
    accuracyThresholdMeters: 50,
    maxGpsAttempts: 3,
  },
  auth: {
    accessTokenTtlMinutes: 15,
    refreshTokenTtlDays: 7,
  },
};
