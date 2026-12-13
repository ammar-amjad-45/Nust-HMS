export interface AttendanceConfigResponseDto {
  windowStartTime: string;
  windowEndTime: string;
  timezone: string;
  gpsAccuracyThresholdMeters: number;
  maxGpsAttempts: number;
  updatedAt: string;
}
