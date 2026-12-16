export interface AppEnvironment {
  readonly production: boolean;
  readonly appName: string;
  readonly shortName: string;
  readonly apiBaseUrl: string;
  readonly logoAssetPath: string;
  readonly enableDevFixtures: boolean;
  readonly enableDevPreview: boolean;
  readonly breakpoints: {
    readonly drawer: number;
    readonly studentBottomNav: number;
  };
  readonly attendance: {
    readonly windowStartPkt: string;
    readonly windowEndPkt: string;
    readonly accuracyThresholdMeters: number;
    readonly maxGpsAttempts: number;
  };
  readonly auth: {
    readonly accessTokenTtlMinutes: number;
    readonly refreshTokenTtlDays: number;
  };
}
