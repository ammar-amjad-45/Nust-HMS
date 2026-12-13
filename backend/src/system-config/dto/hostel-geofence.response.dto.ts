export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface HostelGeofenceResponseDto {
  id: string;
  hostelId: string;
  hostelName: string;
  hostelCode: string;
  boundary: GeoJsonPolygon;
  isActive: boolean;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}
