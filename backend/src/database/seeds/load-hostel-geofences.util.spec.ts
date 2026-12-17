import {
  loadHostelGeofenceSeeds,
  resolveHostelCodeFromFeatureName,
} from './load-hostel-geofences.util';

describe('loadHostelGeofenceSeeds', () => {
  it('maps feature names case-insensitively and handles spelling variants', () => {
    expect(resolveHostelCodeFromFeatureName('  Zakria Hostel ')).toBe('ZAK');
    expect(resolveHostelCodeFromFeatureName('ZAKARIYA HOSTEL')).toBe('ZAK');
    expect(resolveHostelCodeFromFeatureName('hajveri hostel')).toBe('HAJ');
    expect(() => resolveHostelCodeFromFeatureName('Unknown Hostel')).toThrow();
  });

  it('loads ZAK and HAJ boundaries from hostel-geofences.geojson and unwraps single-part MultiPolygons', () => {
    const seeds = loadHostelGeofenceSeeds();
    expect(seeds).toHaveLength(2);

    const zak = seeds.find((s) => s.hostelCode === 'ZAK');
    const haj = seeds.find((s) => s.hostelCode === 'HAJ');

    expect(zak).toBeDefined();
    expect(haj).toBeDefined();

    for (const entry of [zak!, haj!]) {
      expect(entry.geometry.type).toBe('Polygon');
      const outerRing = entry.geometry.coordinates[0];
      expect(outerRing.length).toBeGreaterThanOrEqual(4);
      expect(outerRing[0]).toEqual(outerRing[outerRing.length - 1]);
    }
  });
});
