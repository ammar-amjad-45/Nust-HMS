import * as fs from 'fs';
import * as path from 'path';

export type HostelSeedCode = 'ZAK' | 'HAJ';

export interface GeoJsonPolygonGeometry {
  readonly type: 'Polygon';
  readonly coordinates: number[][][];
}

export interface NormalizedHostelGeofenceSeed {
  readonly hostelCode: HostelSeedCode;
  readonly sourceName: string;
  readonly geometry: GeoJsonPolygonGeometry;
}

const HOSTEL_NAME_TO_CODE: Readonly<Record<string, HostelSeedCode>> = {
  'zakria hostel': 'ZAK',
  'zakariya hostel': 'ZAK',
  'hajveri hostel': 'HAJ',
};

interface RawGeoJsonFeature {
  readonly type?: string;
  readonly properties?: { readonly name?: unknown } | null;
  readonly geometry?: {
    readonly type?: string;
    readonly coordinates?: unknown;
  } | null;
}

interface RawGeoJsonCollection {
  readonly type?: string;
  readonly features?: unknown;
}

function ensureClosedRings(rings: number[][][], featureName: string): number[][][] {
  if (!Array.isArray(rings) || rings.length === 0) {
    throw new Error(`Geofence "${featureName}" has no coordinate rings.`);
  }
  return rings.map((ring) => {
    if (!Array.isArray(ring) || ring.length < 3) {
      throw new Error(
        `Geofence "${featureName}" linear ring must have at least 3 positions.`,
      );
    }
    const normalized = ring.map((coord) => {
      if (
        !Array.isArray(coord) ||
        coord.length < 2 ||
        typeof coord[0] !== 'number' ||
        typeof coord[1] !== 'number' ||
        !Number.isFinite(coord[0]) ||
        !Number.isFinite(coord[1])
      ) {
        throw new Error(
          `Geofence "${featureName}" contains invalid [longitude, latitude] coordinates.`,
        );
      }
      return [coord[0], coord[1]];
    });

    const first = normalized[0];
    const last = normalized[normalized.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      normalized.push([first[0], first[1]]);
    }
    if (normalized.length < 4) {
      throw new Error(
        `Geofence "${featureName}" closed linear ring must contain at least 4 positions.`,
      );
    }
    return normalized;
  });
}

/**
 * Resolves a GeoJSON feature name (e.g. `"Zakria Hostel"`, `"Hajveri Hostel"`)
 * to its canonical NUST HMS hostel code (`ZAK` / `HAJ`).
 */
export function resolveHostelCodeFromFeatureName(name: string): HostelSeedCode {
  const normalized = name.trim().replace(/\s+/g, ' ').toLowerCase();
  const matched = HOSTEL_NAME_TO_CODE[normalized];
  if (!matched) {
    throw new Error(`Unrecognized hostel boundary feature name: "${name}"`);
  }
  return matched;
}

/**
 * Loads surveyed hostel boundaries from `hostel-geofences.geojson` and
 * normalizes single-part `MultiPolygon` geometries into PostGIS-ready `Polygon` GeoJSON.
 */
export function loadHostelGeofenceSeeds(
  filePath: string = path.join(__dirname, 'hostel-geofences.geojson'),
): NormalizedHostelGeofenceSeed[] {
  const rawContent = fs.readFileSync(filePath, 'utf-8');
  const parsed = JSON.parse(rawContent) as RawGeoJsonCollection;

  if (parsed?.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
    throw new Error(`Expected GeoJSON FeatureCollection in ${filePath}`);
  }

  return parsed.features.map((item) => {
    const feature = item as RawGeoJsonFeature;
    const rawName =
      typeof feature?.properties?.name === 'string'
        ? feature.properties.name
        : '';
    const hostelCode = resolveHostelCodeFromFeatureName(rawName);
    const geom = feature?.geometry;

    let polygonRings: number[][][];
    if (geom?.type === 'Polygon') {
      polygonRings = geom.coordinates as number[][][];
    } else if (geom?.type === 'MultiPolygon') {
      const parts = geom.coordinates as number[][][][];
      if (!Array.isArray(parts) || parts.length !== 1) {
        throw new Error(
          `Expected single-part MultiPolygon for "${rawName}", found ${Array.isArray(parts) ? parts.length : 0} parts.`,
        );
      }
      polygonRings = parts[0];
    } else {
      throw new Error(
        `Unsupported geometry type "${geom?.type ?? 'unknown'}" for "${rawName}".`,
      );
    }

    return {
      hostelCode,
      sourceName: rawName.trim(),
      geometry: {
        type: 'Polygon',
        coordinates: ensureClosedRings(polygonRings, rawName),
      },
    };
  });
}
