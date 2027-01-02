import { resolveLegacyTaxonId } from '../data/seedTaxa/legacyIdAliases.ts';
import type { TaxonNode } from '../domain/contracts.ts';
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  buildGlobeOutlinePath,
  buildProjectedLandPaths,
  makeCoordLookupKey,
  naturalEarthWidthFactor,
  normalizeLng,
  projectGeoToSvg,
  shortestLngDelta,
  svgYToLat,
  toSvgX,
  toSvgY,
  transformPlatePolygonSpherical,
  transformPointSpherical,
} from '../domain/paleoProjection.ts';
import type {
  GeologicalPeriodFilter,
  PaleoLocality,
} from '../types/lineage.ts';

export { MAP_HEIGHT, MAP_WIDTH, projectGeoToSvg, toSvgX, toSvgY };

/**
 * Continuous Multi-Keyframe 2D Paleogeographic Atlas Engine (0–4,200 Ma)
 *
 * Pure, zero-DOM cartographic & paleocoordinate projection module using the
 * Natural Earth pseudocylindrical projection (viewBox: 0 0 720 360) with
 * 3D spherical plate rotation and polar-cap limb stitching.
 */

export interface PaleogeographyRenderOptions {
  readonly hideOfflineLandmasses?: boolean;
  readonly fadeOfflineLandmasses?: boolean;
  readonly separateLabelsLayer?: boolean;
  readonly hdReconstructedPoints?: ReadonlyMap<string, readonly [number, number] | null>;
  readonly showBiomes?: boolean;
  readonly showGraticule?: boolean;
}

export interface PaleogeographyEraData {
  readonly configurationName: string;
  readonly eraSummary: string;
  readonly epochLabel: string;
  readonly icsStageLabel: string;
  readonly icsColorHex: string;
  readonly climateState: string;
  readonly seaLevelLabel: string;
  readonly svgContent: string;
  readonly labelsSvgContent: string;
}

export type LocalityFilterMode = 'horizon' | 'focal' | 'all';
export type LocalityTemporalStatus = 'contemporaneous' | 'relict-fossil' | 'associated';
export type MapPinState = 'focal-living' | 'tracked-fossil' | 'modern-dig-site' | 'contemporary';

export type MapPresentationContext =
  | { readonly mode: 'offline' }
  | {
      readonly mode: 'gplates-hd';
      readonly reconstructedPoints?: ReadonlyMap<string, readonly [number, number] | null>;
    };

export const CONTINENT_LABEL_ANCHORS: Readonly<Record<string, readonly [number, number]>> = {
  laramidia: [-114, 48],
  appalachia: [-84, 42],
  north_america: [-98, 44],
  greenland: [-42, 72],
  south_america: [-60, -18],
  africa: [20, 4],
  eurasia: [56, 51],
  india: [78, 20],
  australia: [134, -25],
  antarctica: [20, -76],
};

export interface ProjectedLocality {
  readonly lat: number;
  readonly lng: number;
  readonly x: number;
  readonly y: number;
  readonly paleoX: number;
  readonly paleoY: number;
  readonly modernX: number;
  readonly modernY: number;
  readonly driftKm: number;
}

export interface HorizonFilterOptions {
  readonly scrubbedAgeMa: number;
  readonly periodFilter: GeologicalPeriodFilter;
  readonly focalTaxon: Pick<TaxonNode, 'id' | 'scientificName' | 'ancestorPathIds' | 'stratigraphy'>;
  readonly mode: LocalityFilterMode;
}

export interface FilteredLocalityItem {
  readonly locality: PaleoLocality;
  readonly projected: ProjectedLocality;
  readonly isFocalMatch: boolean;
  readonly temporalStatus: LocalityTemporalStatus;
  readonly ageDeltaMa: number;
}

export interface SelectedMapLocalityItem extends FilteredLocalityItem {
  readonly pinState: MapPinState;
}

export interface MapLocalitySelectionOptions {
  readonly scrubbedAgeMa: number;
  readonly focalTaxon: Pick<TaxonNode, 'id' | 'scientificName' | 'rank' | 'isExtinct' | 'ancestorPathIds' | 'stratigraphy'>;
  readonly focalEarlyAgeMa: number;
  readonly focalLateAgeMa: number;
  readonly descendantTaxonIds?: ReadonlySet<string>;
  readonly showContemporaries: boolean;
  readonly presentation: MapPresentationContext;
}

export interface LocalityCluster<T extends FilteredLocalityItem = FilteredLocalityItem> {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly primary: T;
  readonly members: readonly T[];
  readonly count: number;
  readonly hasFocal: boolean;
  readonly labelSide: 'right' | 'left' | 'none';
}

// ============================================================================
// Coordinate Projection & Drift Geometry Helpers
// ============================================================================

function interpolateLng(fromLng: number, toLng: number, t: number): number {
  return normalizeLng(fromLng + shortestLngDelta(fromLng, toLng) * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

export function computeGreatCircleDriftKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(shortestLngDelta(lng1, lng2));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Math.round(R * c);
}

/**
 * Projects a fossil/evolutionary locality onto the globe at `scrubbedAgeMa`.
 * - At `scrubbedAgeMa >= loc.ageMa` (or `loc.ageMa <= 0`), uses reconstructed `(paleoLat, paleoLng)`.
 * - At `scrubbedAgeMa <= 0`, uses modern dig-site `(modernLat, modernLng)`.
 * - In between, smoothly interpolates plate motion along the shortest longitude arc.
 */
export function projectLocalityAtAge(
  loc: PaleoLocality,
  scrubbedAgeMa: number,
): ProjectedLocality {
  const hasModern =
    Number.isFinite(loc.modernLat) &&
    Number.isFinite(loc.modernLng) &&
    Math.abs(loc.modernLat) <= 90 &&
    Math.abs(loc.modernLng) <= 180;
  const modernLat = hasModern ? loc.modernLat : loc.paleoLat;
  const modernLng = hasModern ? loc.modernLng : loc.paleoLng;
  const paleoLat = clamp(loc.paleoLat, -90, 90);
  const paleoLng = normalizeLng(loc.paleoLng);

  let lat = paleoLat;
  let lng = paleoLng;

  if (loc.ageMa > 0) {
    if (scrubbedAgeMa <= 0) {
      lat = modernLat;
      lng = modernLng;
    } else if (scrubbedAgeMa < loc.ageMa) {
      const u = clamp(scrubbedAgeMa / loc.ageMa, 0, 1);
      lat = lerp(modernLat, paleoLat, u);
      lng = interpolateLng(modernLng, paleoLng, u);
    }
  } else {
    lat = modernLat;
    lng = modernLng;
  }

  const [x, y] = projectGeoToSvg(lng, lat);
  const [paleoX, paleoY] = projectGeoToSvg(paleoLng, paleoLat);
  const [modernX, modernY] = projectGeoToSvg(modernLng, modernLat);

  return {
    lat: Number(lat.toFixed(2)),
    lng: Number(lng.toFixed(2)),
    x,
    y,
    paleoX,
    paleoY,
    modernX,
    modernY,
    driftKm: computeGreatCircleDriftKm(paleoLat, paleoLng, modernLat, modernLng),
  };
}

/**
 * Antimeridian-safe curved SVG path showing continental drift from paleo-position to modern dig site.
 */
export function buildDriftArcSvgPath(
  paleoX: number,
  paleoY: number,
  modernX: number,
  modernY: number,
): string {
  const rawDx = modernX - paleoX;
  const dy = modernY - paleoY;
  if (Math.hypot(rawDx, dy) < 1.5) return '';

  // Handle antimeridian wrap cleanly with two edge-clipped segments along the Natural Earth limb
  if (Math.abs(rawDx) > MAP_WIDTH / 2) {
    const midYApprox = clamp((paleoY + modernY) / 2, 2, MAP_HEIGHT - 2);
    const midLat = svgYToLat(midYApprox);
    const halfW = MAP_WIDTH / 2;
    const limbHalfW = halfW * naturalEarthWidthFactor(midLat);
    const leftLimb = Number((halfW - limbHalfW).toFixed(1));
    const rightLimb = Number((halfW + limbHalfW).toFixed(1));
    const globeSpan = Math.max(1, rightLimb - leftLimb);
    const wrappedDx = rawDx > 0 ? rawDx - globeSpan : rawDx + globeSpan;
    const edgeStart = rawDx > 0 ? leftLimb : rightLimb;
    const edgeEnd = rawDx > 0 ? rightLimb : leftLimb;
    const t = clamp(Math.abs(edgeStart - paleoX) / Math.max(1, Math.abs(wrappedDx)), 0, 1);
    const midY = clamp(paleoY + dy * t, 2, MAP_HEIGHT - 2);
    return `M${paleoX.toFixed(1)},${paleoY.toFixed(1)} L${edgeStart.toFixed(1)},${midY.toFixed(1)} M${edgeEnd.toFixed(1)},${midY.toFixed(1)} L${modernX.toFixed(1)},${modernY.toFixed(1)}`;
  }

  const dist = Math.hypot(rawDx, dy);
  const mx = (paleoX + modernX) / 2;
  const my = (paleoY + modernY) / 2;
  const lift = Math.min(26, dist * 0.16);
  const nx = -dy / dist;
  const ny = rawDx / dist;
  const cx = mx + nx * lift;
  const cy = clamp(my + ny * lift, 4, MAP_HEIGHT - 4);
  return `M${paleoX.toFixed(1)},${paleoY.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${modernX.toFixed(1)},${modernY.toFixed(1)}`;
}

// ============================================================================
// Horizon Filtering & Collision-Free Spatial Clustering
// ============================================================================

export function filterLocalitiesForHorizon(
  localities: readonly PaleoLocality[],
  options: HorizonFilterOptions,
): FilteredLocalityItem[] {
  const { scrubbedAgeMa, focalTaxon, mode } = options;
  const rawFocalSci = typeof focalTaxon.scientificName === 'string' ? focalTaxon.scientificName : '';
  const genusToken = (rawFocalSci.split('(')[0]?.trim().split(' ')[0] ?? '').toLowerCase();
  const sciLower = rawFocalSci.split('(')[0]?.trim().toLowerCase() ?? '';
  const ancestorSet = new Set(focalTaxon.ancestorPathIds);
  // Age-proportional window: tight in the Cenozoic/Quaternary (~0.5 Ma at 0.05 Ma,
  // ~5.9 Ma at 27.9 Ma) and broader across deep Paleozoic/Precambrian time.
  const windowMa =
    scrubbedAgeMa <= 541
      ? Math.max(0.5, scrubbedAgeMa * 0.2 + 0.35)
      : Math.max(110, scrubbedAgeMa * 0.35);

  const isFocal = (loc: PaleoLocality): boolean => {
    if (loc.cladeId) {
      const resolved = resolveLegacyTaxonId(loc.cladeId);
      if (loc.cladeId === focalTaxon.id || resolved === focalTaxon.id) return true;
      if (ancestorSet.has(resolved) && resolved !== 'luca' && resolved !== 'cellular-organisms') {
        return false; // Ancestor matches are handled below only in focal mode fallback.
      }
    }
    const locLower = (typeof loc.taxonName === 'string' ? loc.taxonName : '').trim().toLowerCase();
    if (sciLower && locLower === sciLower) return true;
    if (genusToken.length >= 4 && locLower.includes(genusToken)) return true;
    return false;
  };

  const evaluate = (loc: PaleoLocality): FilteredLocalityItem => {
    const focalMatch = isFocal(loc);
    const ageDeltaMa = Math.abs(loc.ageMa - scrubbedAgeMa);

    let temporalStatus: LocalityTemporalStatus = 'associated';
    if (ageDeltaMa <= windowMa) {
      temporalStatus = 'contemporaneous';
    } else if (scrubbedAgeMa < loc.ageMa - windowMa) {
      temporalStatus = 'relict-fossil';
    }

    return {
      locality: loc,
      projected: projectLocalityAtAge(loc, scrubbedAgeMa),
      isFocalMatch: focalMatch,
      temporalStatus,
      ageDeltaMa,
    };
  };

  const validLocalities = localities.filter(
    (loc) =>
      Boolean(loc) &&
      typeof loc.taxonName === 'string' &&
      loc.taxonName.trim().length > 0 &&
      Number.isFinite(loc.ageMa) &&
      Number.isFinite(loc.paleoLat) &&
      Number.isFinite(loc.paleoLng),
  );
  const evaluated = validLocalities.map(evaluate);

  let selected: FilteredLocalityItem[];
  if (mode === 'all') {
    selected = evaluated;
  } else if (mode === 'focal') {
    const exactFocal = evaluated.filter((item) => item.isFocalMatch);
    if (exactFocal.length > 0) {
      selected = exactFocal;
    } else {
      // Check ancestor lineage fossils before falling back to closest-in-time sites
      const lineageMatches = evaluated.filter((item) => {
        if (!item.locality.cladeId) return false;
        const resolved = resolveLegacyTaxonId(item.locality.cladeId);
        return (
          ancestorSet.has(resolved) &&
          resolved !== 'luca' &&
          resolved !== 'cellular-organisms' &&
          resolved !== 'eukaryota' &&
          resolved !== 'amorphea'
        );
      });
      if (lineageMatches.length > 0) {
        selected = lineageMatches;
      } else {
        selected = [...evaluated].sort((a, b) => a.ageDeltaMa - b.ageDeltaMa).slice(0, 8);
      }
    }
  } else {
    // 'horizon' mode: show only sites contemporaneous with the scrubbed age horizon.
    // Never pull unoriginated future taxa onto older maps (Focal Lineage lens shows those).
    selected = evaluated.filter((item) => item.temporalStatus === 'contemporaneous');

    // Sparse-gap fallback: allow nearby *older* sites within 1.75x window, never future taxa
    if (selected.length === 0 && evaluated.length > 0) {
      selected = evaluated
        .filter(
          (item) =>
            item.locality.ageMa >= scrubbedAgeMa - windowMa &&
            item.ageDeltaMa <= windowMa * 1.75,
        )
        .sort((a, b) => a.ageDeltaMa - b.ageDeltaMa)
        .slice(0, 4);
    }
  }

  return selected.sort((a, b) => {
    if (a.isFocalMatch !== b.isFocalMatch) return a.isFocalMatch ? -1 : 1;
    if (a.temporalStatus !== b.temporalStatus) {
      if (a.temporalStatus === 'contemporaneous') return -1;
      if (b.temporalStatus === 'contemporaneous') return 1;
    }
    return a.ageDeltaMa - b.ageDeltaMa;
  });
}

export function clusterProjectedLocalities<T extends FilteredLocalityItem>(
  items: readonly T[],
  cellSizePx = 16,
  maxLabels = 8,
): LocalityCluster<T>[] {
  const clusterRadius = Math.max(4, cellSizePx);
  const groups: {
    sumX: number;
    sumY: number;
    members: T[];
  }[] = [];

  for (const item of items) {
    let matchedGroup: (typeof groups)[number] | null = null;
    let bestDist = clusterRadius;
    for (const group of groups) {
      const cx = group.sumX / group.members.length;
      const cy = group.sumY / group.members.length;
      const dist = Math.hypot(item.projected.x - cx, item.projected.y - cy);
      if (dist <= bestDist) {
        bestDist = dist;
        matchedGroup = group;
      }
    }
    if (matchedGroup) {
      matchedGroup.members.push(item);
      matchedGroup.sumX += item.projected.x;
      matchedGroup.sumY += item.projected.y;
    } else {
      groups.push({
        sumX: item.projected.x,
        sumY: item.projected.y,
        members: [item],
      });
    }
  }

  const rawClusters = groups.map((group, idx) => {
    const sorted = [...group.members].sort((a, b) => {
      if (a.isFocalMatch !== b.isFocalMatch) return a.isFocalMatch ? -1 : 1;
      if (a.temporalStatus !== b.temporalStatus) {
        if (a.temporalStatus === 'contemporaneous') return -1;
        if (b.temporalStatus === 'contemporaneous') return 1;
      }
      return a.ageDeltaMa - b.ageDeltaMa;
    });
    const avgX = group.sumX / sorted.length;
    const avgY = group.sumY / sorted.length;
    return {
      id: `cluster_${idx}_${sorted[0]!.locality.occurrenceId}`,
      x: Number(avgX.toFixed(1)),
      y: Number(avgY.toFixed(1)),
      primary: sorted[0]!,
      members: sorted,
      count: sorted.length,
      hasFocal: sorted.some((m) => m.isFocalMatch),
      labelSide: 'none' as 'right' | 'left' | 'none',
    };
  });

  // Prioritize focal and contemporaneous clusters for labels
  rawClusters.sort((a, b) => {
    if (a.hasFocal !== b.hasFocal) return a.hasFocal ? -1 : 1;
    if (a.primary.temporalStatus !== b.primary.temporalStatus) {
      if (a.primary.temporalStatus === 'contemporaneous') return -1;
      if (b.primary.temporalStatus === 'contemporaneous') return 1;
    }
    if (b.count !== a.count) return b.count - a.count;
    return a.primary.ageDeltaMa - b.primary.ageDeltaMa;
  });

  interface Rect {
    left: number;
    right: number;
    top: number;
    bottom: number;
  }

  const placedRects: Rect[] = [];
  const overlaps = (r: Rect): boolean =>
    placedRects.some(
      (p) => !(r.right < p.left || r.left > p.right || r.bottom < p.top || r.top > p.bottom),
    );

  let labeledCount = 0;
  for (const cluster of rawClusters) {
    if (labeledCount >= maxLabels) break;
    const labelText =
      cluster.count > 1
        ? `${cluster.primary.locality.taxonName} (+${cluster.count - 1})`
        : `${cluster.primary.locality.taxonName} (${cluster.primary.locality.ageMa} Ma)`;
    const approxWidth = Math.min(138, labelText.length * 4.9 + 10);
    const halfH = 7;

    const rightRect: Rect = {
      left: cluster.x + 8,
      right: cluster.x + 8 + approxWidth,
      top: cluster.y - halfH,
      bottom: cluster.y + halfH,
    };
    const leftRect: Rect = {
      left: cluster.x - 8 - approxWidth,
      right: cluster.x - 8,
      top: cluster.y - halfH,
      bottom: cluster.y + halfH,
    };

    if (rightRect.right < MAP_WIDTH - 4 && !overlaps(rightRect)) {
      cluster.labelSide = 'right';
      placedRects.push(rightRect);
      labeledCount += 1;
    } else if (leftRect.left > 4 && !overlaps(leftRect)) {
      cluster.labelSide = 'left';
      placedRects.push(leftRect);
      labeledCount += 1;
    }
  }

  return rawClusters;
}

// ============================================================================
// Detailed Tectonic Plates & 18 Keyframe Horizons (0–4,200 Ma)
// ============================================================================

type LonLat = readonly [number, number];

interface PlatePose {
  readonly lng: number;
  readonly lat: number;
  readonly rotDeg: number;
  readonly scale?: number;
  readonly opacity?: number;
}

interface PlateDefinition {
  readonly id: string;
  readonly anchorLng: number;
  readonly anchorLat: number;
  readonly label?: string;
  readonly polygons: readonly (readonly LonLat[])[];
  readonly poseAt: Readonly<Record<number, PlatePose>>;
}

const KEYFRAMES = [
  0, 15, 45, 68, 95, 152, 215, 260, 310, 375, 455, 510, 560, 700, 1000, 1800, 3200, 4200,
] as const;

type KeyframeAge = (typeof KEYFRAMES)[number];

function makeAbsolutePoly(
  _anchorLng: number,
  _anchorLat: number,
  coords: readonly LonLat[],
): LonLat[] {
  return coords.map(([lng, lat]) => [lng, lat] as const);
}

/**
 * 15 recognizable continental plates & terranes with detailed multi-vertex coastlines.
 * Defined in local degree offsets around each plate's modern geographic anchor.
 */
const PLATES: readonly PlateDefinition[] = [
  // 1. Laramidia (Western North America — Alaska through Rockies & Baja/Mexico)
  {
    id: 'laramidia',
    anchorLng: -115,
    anchorLat: 48,
    polygons: [
      makeAbsolutePoly(-115, 48, [
        [-164, 59], [-166, 63], [-163, 66], [-156, 71], [-141, 70], [-128, 70],
        [-114, 68], [-108, 63], [-106, 56], [-104, 49], [-102, 42], [-102, 35],
        [-101, 29], [-100, 22], [-96, 17], [-92, 14], [-97, 16], [-104, 19],
        [-109, 24], [-112, 31], [-114, 29], [-110, 23], [-113, 25], [-117, 33],
        [-122, 37], [-124, 43], [-125, 49], [-131, 55], [-138, 59], [-149, 61],
        [-156, 57], [-161, 55],
      ]),
    ],
    poseAt: {
      0: { lng: -115, lat: 48, rotDeg: 0 },
      15: { lng: -113, lat: 48, rotDeg: -1 },
      45: { lng: -107, lat: 49, rotDeg: -4 },
      68: { lng: -101, lat: 51, rotDeg: -8 },
      95: { lng: -94, lat: 52, rotDeg: -12 },
      152: { lng: -73, lat: 43, rotDeg: -22 },
      215: { lng: -54, lat: 24, rotDeg: -34 },
      260: { lng: -43, lat: 14, rotDeg: -42 },
      310: { lng: -36, lat: 4, rotDeg: -48 },
      375: { lng: -50, lat: -6, rotDeg: -52 },
      455: { lng: -74, lat: -10, rotDeg: -44 },
      510: { lng: -92, lat: 8, rotDeg: -32 },
      560: { lng: -102, lat: -18, rotDeg: -28 },
      700: { lng: -26, lat: 12, rotDeg: -18 },
      1000: { lng: -12, lat: 6, rotDeg: 10 },
      1800: { lng: -28, lat: 16, rotDeg: 22, scale: 0.72 },
      3200: { lng: -52, lat: -8, rotDeg: 35, scale: 0.42 },
      4200: { lng: -52, lat: -8, rotDeg: 35, scale: 0.25, opacity: 0.3 },
    },
  },
  // 2. Appalachia / Core Laurentia (Eastern North America — Shield, Hudson Bay, Florida, Yucatan)
  {
    id: 'appalachia',
    anchorLng: -84,
    anchorLat: 45,
    polygons: [
      makeAbsolutePoly(-84, 45, [
        [-106, 63], [-96, 68], [-82, 70], [-74, 65], [-66, 62], [-56, 53],
        [-59, 46], [-66, 44], [-70, 42], [-74, 40], [-76, 35], [-81, 30],
        [-80, 25], [-83, 25], [-84, 30], [-90, 29], [-96, 28], [-98, 23],
        [-94, 18], [-88, 21], [-87, 16], [-83, 12], [-78, 8], [-82, 9],
        [-92, 14], [-97, 17], [-100, 22], [-101, 29], [-102, 35], [-102, 42],
        [-104, 49], [-106, 56],
      ]),
      // Baffin / Arctic Archipelago hint
      makeAbsolutePoly(-84, 45, [
        [-84, 72], [-76, 73], [-68, 69], [-64, 64], [-72, 65], [-79, 68],
      ]),
    ],
    poseAt: {
      0: { lng: -84, lat: 45, rotDeg: 0 },
      15: { lng: -82, lat: 45, rotDeg: -1 },
      45: { lng: -76, lat: 46, rotDeg: -4 },
      68: { lng: -69, lat: 47, rotDeg: -8 },
      95: { lng: -62, lat: 48, rotDeg: -12 },
      152: { lng: -44, lat: 39, rotDeg: -22 },
      215: { lng: -26, lat: 22, rotDeg: -34 },
      260: { lng: -15, lat: 12, rotDeg: -42 },
      310: { lng: -8, lat: 2, rotDeg: -48 },
      375: { lng: -22, lat: -8, rotDeg: -52 },
      455: { lng: -46, lat: -12, rotDeg: -44 },
      510: { lng: -64, lat: 4, rotDeg: -32 },
      560: { lng: -72, lat: -20, rotDeg: -28 },
      700: { lng: 2, lat: 10, rotDeg: -18 },
      1000: { lng: 16, lat: 4, rotDeg: 10 },
      1800: { lng: -2, lat: 14, rotDeg: 22, scale: 0.72 },
      3200: { lng: -32, lat: -10, rotDeg: 35, scale: 0.42 },
      4200: { lng: -32, lat: -10, rotDeg: 35, scale: 0.25, opacity: 0.3 },
    },
  },
  // 3. Greenland
  {
    id: 'greenland',
    anchorLng: -42,
    anchorLat: 72,
    label: 'Greenland',
    polygons: [
      makeAbsolutePoly(-42, 72, [
        [-58, 76], [-52, 81], [-36, 83], [-20, 81], [-19, 74], [-22, 70],
        [-30, 66], [-42, 60], [-48, 62], [-52, 68], [-56, 72],
      ]),
    ],
    poseAt: {
      0: { lng: -42, lat: 72, rotDeg: 0 },
      15: { lng: -39, lat: 72, rotDeg: -2 },
      45: { lng: -32, lat: 71, rotDeg: -6 },
      68: { lng: -27, lat: 70, rotDeg: -10 },
      95: { lng: -24, lat: 69, rotDeg: -14 },
      152: { lng: -12, lat: 60, rotDeg: -24 },
      215: { lng: -2, lat: 46, rotDeg: -34 },
      260: { lng: 8, lat: 36, rotDeg: -40 },
      310: { lng: 14, lat: 24, rotDeg: -45 },
      375: { lng: -2, lat: 12, rotDeg: -48 },
      455: { lng: -26, lat: 8, rotDeg: -42 },
      510: { lng: -46, lat: 20, rotDeg: -30 },
      560: { lng: -54, lat: -2, rotDeg: -25 },
      700: { lng: 20, lat: 26, rotDeg: -16 },
      1000: { lng: 34, lat: 20, rotDeg: 8, scale: 0.9 },
      1800: { lng: 16, lat: 28, rotDeg: 18, scale: 0.7 },
      3200: { lng: -14, lat: 4, rotDeg: 25, scale: 0.4, opacity: 0.4 },
      4200: { lng: -14, lat: 4, rotDeg: 25, scale: 0.2, opacity: 0.2 },
    },
  },
  // 4. South America
  {
    id: 'south_america',
    anchorLng: -60,
    anchorLat: -18,
    label: 'South America',
    polygons: [
      makeAbsolutePoly(-60, -18, [
        [-78, 9], [-72, 12], [-64, 10], [-56, 6], [-50, 1], [-44, -2],
        [-36, -6], [-35, -10], [-39, -15], [-41, -22], [-48, -26], [-52, -33],
        [-58, -38], [-64, -42], [-66, -48], [-68, -55], [-73, -53], [-75, -46],
        [-73, -38], [-71, -28], [-70, -18], [-76, -12], [-81, -5], [-78, 2],
      ]),
    ],
    poseAt: {
      0: { lng: -60, lat: -18, rotDeg: 0 },
      15: { lng: -56, lat: -18, rotDeg: 1 },
      45: { lng: -49, lat: -19, rotDeg: 2 },
      68: { lng: -44, lat: -20, rotDeg: 3 },
      95: { lng: -38, lat: -22, rotDeg: 5 },
      152: { lng: -26, lat: -26, rotDeg: 9 },
      215: { lng: -22, lat: -30, rotDeg: 12 },
      260: { lng: -20, lat: -34, rotDeg: 14 },
      310: { lng: -16, lat: -40, rotDeg: 16 },
      375: { lng: -28, lat: -46, rotDeg: 12 },
      455: { lng: -20, lat: -52, rotDeg: -10 },
      510: { lng: -10, lat: -48, rotDeg: -22 },
      560: { lng: -38, lat: -36, rotDeg: -26 },
      700: { lng: -76, lat: -18, rotDeg: -18 },
      1000: { lng: -66, lat: -12, rotDeg: -10 },
      1800: { lng: -78, lat: -6, rotDeg: 12, scale: 0.72 },
      3200: { lng: -96, lat: 8, rotDeg: 24, scale: 0.42 },
      4200: { lng: -96, lat: 8, rotDeg: 24, scale: 0.25, opacity: 0.3 },
    },
  },
  // 5. Africa
  {
    id: 'africa',
    anchorLng: 20,
    anchorLat: 4,
    label: 'Africa',
    polygons: [
      makeAbsolutePoly(20, 4, [
        [-6, 35], [4, 37], [11, 36], [13, 33], [20, 32], [25, 31],
        [33, 31], [37, 22], [43, 12], [51, 11], [48, 4], [41, -3],
        [40, -12], [35, -20], [31, -28], [26, -33], [18, -34], [15, -26],
        [12, -16], [13, -6], [9, 3], [2, 6], [-8, 5], [-16, 12],
        [-17, 19], [-13, 27], [-9, 32],
      ]),
    ],
    poseAt: {
      0: { lng: 20, lat: 4, rotDeg: 0 },
      15: { lng: 18, lat: 2, rotDeg: -1 },
      45: { lng: 14, lat: -2, rotDeg: -3 },
      68: { lng: 10, lat: -6, rotDeg: -4 },
      95: { lng: 6, lat: -10, rotDeg: -6 },
      152: { lng: 6, lat: -17, rotDeg: -8 },
      215: { lng: 8, lat: -24, rotDeg: -10 },
      260: { lng: 8, lat: -28, rotDeg: -12 },
      310: { lng: 10, lat: -36, rotDeg: -14 },
      375: { lng: 2, lat: -44, rotDeg: -18 },
      455: { lng: 16, lat: -52, rotDeg: -26 },
      510: { lng: 28, lat: -46, rotDeg: -34 },
      560: { lng: 8, lat: -32, rotDeg: -28 },
      700: { lng: -32, lat: -26, rotDeg: -16 },
      1000: { lng: -26, lat: -20, rotDeg: -8 },
      1800: { lng: -12, lat: -16, rotDeg: 14, scale: 0.72 },
      3200: { lng: 8, lat: -22, rotDeg: 28, scale: 0.44 },
      4200: { lng: 8, lat: -22, rotDeg: 28, scale: 0.25, opacity: 0.3 },
    },
  },
  // 6. Madagascar
  {
    id: 'madagascar',
    anchorLng: 47,
    anchorLat: -19,
    polygons: [
      makeAbsolutePoly(47, -19, [
        [49, -12], [50, -16], [48, -22], [45, -25], [43, -22], [44, -17], [47, -13],
      ]),
    ],
    poseAt: {
      0: { lng: 47, lat: -19, rotDeg: 0 },
      15: { lng: 45, lat: -21, rotDeg: -1 },
      45: { lng: 42, lat: -25, rotDeg: -3 },
      68: { lng: 39, lat: -28, rotDeg: -4 },
      95: { lng: 36, lat: -32, rotDeg: -6 },
      152: { lng: 34, lat: -38, rotDeg: -8 },
      215: { lng: 36, lat: -44, rotDeg: -10 },
      260: { lng: 36, lat: -48, rotDeg: -12 },
      310: { lng: 38, lat: -54, rotDeg: -14 },
      375: { lng: 30, lat: -60, rotDeg: -18 },
      455: { lng: 44, lat: -64, rotDeg: -26 },
      510: { lng: 56, lat: -58, rotDeg: -32 },
      560: { lng: 38, lat: -48, rotDeg: -26 },
      700: { lng: -4, lat: -44, rotDeg: -16 },
      1000: { lng: 2, lat: -38, rotDeg: -8, opacity: 0.7 },
      1800: { lng: 14, lat: -34, rotDeg: 0, opacity: 0 },
      3200: { lng: 14, lat: -34, rotDeg: 0, opacity: 0 },
      4200: { lng: 14, lat: -34, rotDeg: 0, opacity: 0 },
    },
  },
  // 7. Arabia
  {
    id: 'arabia',
    anchorLng: 45,
    anchorLat: 23,
    polygons: [
      makeAbsolutePoly(45, 23, [
        [35, 30], [42, 32], [49, 29], [56, 25], [59, 22], [53, 16],
        [44, 13], [41, 18], [38, 24],
      ]),
    ],
    poseAt: {
      0: { lng: 45, lat: 23, rotDeg: 0 },
      15: { lng: 43, lat: 21, rotDeg: -1 },
      45: { lng: 38, lat: 15, rotDeg: -4 },
      68: { lng: 34, lat: 10, rotDeg: -5 },
      95: { lng: 29, lat: 6, rotDeg: -6 },
      152: { lng: 28, lat: -1, rotDeg: -8 },
      215: { lng: 30, lat: -8, rotDeg: -10 },
      260: { lng: 30, lat: -12, rotDeg: -12 },
      310: { lng: 32, lat: -20, rotDeg: -14 },
      375: { lng: 26, lat: -28, rotDeg: -18 },
      455: { lng: 42, lat: -36, rotDeg: -24 },
      510: { lng: 54, lat: -30, rotDeg: -30 },
      560: { lng: 36, lat: -20, rotDeg: -26 },
      700: { lng: -2, lat: -16, rotDeg: -16 },
      1000: { lng: 4, lat: -10, rotDeg: -8 },
      1800: { lng: 14, lat: -6, rotDeg: 0, opacity: 0.5 },
      3200: { lng: 14, lat: -6, rotDeg: 0, opacity: 0 },
      4200: { lng: 14, lat: -6, rotDeg: 0, opacity: 0 },
    },
  },
  // 8. Europe / Baltica (including Iberia, Italy, Scandinavia, British Isles)
  {
    id: 'europe',
    anchorLng: 16,
    anchorLat: 52,
    label: 'Europe',
    polygons: [
      makeAbsolutePoly(16, 52, [
        [-9, 37], [-9, 43], [-2, 43], [-4, 48], [3, 51], [8, 54],
        [10, 57], [14, 54], [20, 55], [24, 59], [29, 60], [21, 63],
        [24, 66], [19, 63], [16, 57], [11, 59], [5, 61], [10, 65],
        [18, 69], [28, 70], [42, 67], [58, 68], [60, 56], [52, 48],
        [44, 44], [38, 46], [30, 46], [26, 42], [23, 38], [19, 40],
        [16, 43], [18, 40], [15, 38], [12, 42], [9, 44], [3, 43],
        [-2, 36], [-6, 36],
      ]),
      // Great Britain
      makeAbsolutePoly(16, 52, [
        [-5, 50], [1, 51], [1, 53], [-2, 55], [-3, 58], [-6, 57], [-5, 53],
      ]),
    ],
    poseAt: {
      0: { lng: 16, lat: 52, rotDeg: 0 },
      15: { lng: 15, lat: 51, rotDeg: 0 },
      45: { lng: 14, lat: 48, rotDeg: -2 },
      68: { lng: 12, lat: 45, rotDeg: -4 },
      95: { lng: 10, lat: 42, rotDeg: -6 },
      152: { lng: 16, lat: 38, rotDeg: -10 },
      215: { lng: 20, lat: 30, rotDeg: -16 },
      260: { lng: 22, lat: 24, rotDeg: -20 },
      310: { lng: 24, lat: 14, rotDeg: -24 },
      375: { lng: 18, lat: 2, rotDeg: -28 },
      455: { lng: 8, lat: -16, rotDeg: -36 },
      510: { lng: -2, lat: -28, rotDeg: -42 },
      560: { lng: 60, lat: -24, rotDeg: -32 },
      700: { lng: 76, lat: -16, rotDeg: -22 },
      1000: { lng: 58, lat: -18, rotDeg: -16 },
      1800: { lng: 42, lat: -12, rotDeg: 8, scale: 0.72 },
      3200: { lng: 26, lat: 12, rotDeg: 20, scale: 0.44 },
      4200: { lng: 26, lat: 12, rotDeg: 20, scale: 0.25, opacity: 0.3 },
    },
  },
  // 9. Siberia & Northern Eurasia
  {
    id: 'siberia',
    anchorLng: 102,
    anchorLat: 61,
    label: 'Siberia',
    polygons: [
      makeAbsolutePoly(102, 61, [
        [58, 68], [66, 70], [82, 72], [104, 75], [126, 73], [148, 71],
        [168, 67], [178, 65], [164, 59], [156, 52], [142, 54], [136, 48],
        [124, 50], [108, 49], [92, 48], [78, 50], [66, 52], [58, 58],
      ]),
    ],
    poseAt: {
      0: { lng: 102, lat: 61, rotDeg: 0 },
      15: { lng: 101, lat: 60, rotDeg: 0 },
      45: { lng: 99, lat: 59, rotDeg: -2 },
      68: { lng: 96, lat: 58, rotDeg: -4 },
      95: { lng: 94, lat: 58, rotDeg: -5 },
      152: { lng: 88, lat: 57, rotDeg: -6 },
      215: { lng: 84, lat: 54, rotDeg: -8 },
      260: { lng: 76, lat: 48, rotDeg: -10 },
      310: { lng: 68, lat: 42, rotDeg: -12 },
      375: { lng: 76, lat: 36, rotDeg: -18 },
      455: { lng: 88, lat: 24, rotDeg: -26 },
      510: { lng: 98, lat: 14, rotDeg: -32 },
      560: { lng: 112, lat: 24, rotDeg: -28 },
      700: { lng: 102, lat: 28, rotDeg: -18 },
      1000: { lng: 74, lat: 28, rotDeg: -12 },
      1800: { lng: 62, lat: 24, rotDeg: 6, scale: 0.72 },
      3200: { lng: 72, lat: 22, rotDeg: 18, scale: 0.42 },
      4200: { lng: 72, lat: 22, rotDeg: 18, scale: 0.25, opacity: 0.3 },
    },
  },
  // 10. Central, South-East & East Asia (China, Tibet, Indochina, Mongolia)
  {
    id: 'east_asia',
    anchorLng: 104,
    anchorLat: 36,
    label: 'East Asia',
    polygons: [
      makeAbsolutePoly(104, 36, [
        [52, 48], [66, 52], [78, 50], [92, 48], [108, 49], [124, 50],
        [136, 48], [130, 41], [127, 36], [122, 39], [121, 31], [119, 24],
        [110, 20], [108, 13], [104, 10], [101, 14], [100, 6], [103, 2],
        [99, 10], [96, 17], [90, 22], [86, 28], [76, 31], [68, 28],
        [60, 26], [52, 29], [46, 36], [48, 43],
      ]),
    ],
    poseAt: {
      0: { lng: 104, lat: 36, rotDeg: 0 },
      15: { lng: 103, lat: 36, rotDeg: 0 },
      45: { lng: 101, lat: 36, rotDeg: -2 },
      68: { lng: 98, lat: 37, rotDeg: -4 },
      95: { lng: 96, lat: 38, rotDeg: -5 },
      152: { lng: 92, lat: 38, rotDeg: -6 },
      215: { lng: 94, lat: 34, rotDeg: -8 },
      260: { lng: 96, lat: 24, rotDeg: -10 },
      310: { lng: 98, lat: 14, rotDeg: -12 },
      375: { lng: 108, lat: 8, rotDeg: -16 },
      455: { lng: 118, lat: 2, rotDeg: -20 },
      510: { lng: 120, lat: -8, rotDeg: -24 },
      560: { lng: 132, lat: -6, rotDeg: -22 },
      700: { lng: 124, lat: 4, rotDeg: -14 },
      1000: { lng: 96, lat: 6, rotDeg: -8, scale: 0.85 },
      1800: { lng: 86, lat: 8, rotDeg: 6, scale: 0.65 },
      3200: { lng: 94, lat: 12, rotDeg: 18, scale: 0.4, opacity: 0.45 },
      4200: { lng: 94, lat: 12, rotDeg: 18, scale: 0.2, opacity: 0.2 },
    },
  },
  // 11. India (dramatic northward dash from Gondwana across the Tethys!)
  {
    id: 'india',
    anchorLng: 78,
    anchorLat: 20,
    label: 'India',
    polygons: [
      makeAbsolutePoly(78, 20, [
        [68, 24], [73, 28], [79, 29], [86, 27], [89, 22], [85, 19],
        [80, 12], [77, 8], [74, 14], [72, 21],
      ]),
    ],
    poseAt: {
      0: { lng: 78, lat: 20, rotDeg: 0 },
      15: { lng: 77, lat: 16, rotDeg: -2 },
      45: { lng: 74, lat: 6, rotDeg: -5 },
      68: { lng: 64, lat: -14, rotDeg: -10 },
      95: { lng: 52, lat: -32, rotDeg: -16 },
      152: { lng: 48, lat: -44, rotDeg: -22 },
      215: { lng: 50, lat: -50, rotDeg: -26 },
      260: { lng: 52, lat: -52, rotDeg: -28 },
      310: { lng: 56, lat: -56, rotDeg: -30 },
      375: { lng: 50, lat: -62, rotDeg: -34 },
      455: { lng: 64, lat: -64, rotDeg: -38 },
      510: { lng: 76, lat: -58, rotDeg: -42 },
      560: { lng: 60, lat: -48, rotDeg: -34 },
      700: { lng: 14, lat: -44, rotDeg: -20 },
      1000: { lng: 22, lat: -36, rotDeg: -12 },
      1800: { lng: 32, lat: -30, rotDeg: 8, scale: 0.72 },
      3200: { lng: 42, lat: -24, rotDeg: 18, scale: 0.45, opacity: 0.45 },
      4200: { lng: 42, lat: -24, rotDeg: 18, scale: 0.25, opacity: 0.25 },
    },
  },
  // 12. Sundaland & Japan Arcs
  {
    id: 'sundaland_arcs',
    anchorLng: 118,
    anchorLat: 2,
    polygons: [
      // Borneo
      makeAbsolutePoly(118, 2, [
        [109, 1], [116, 6], [118, 2], [116, -3], [111, -3],
      ]),
      // Sumatra / Java arc
      makeAbsolutePoly(118, 2, [
        [96, 5], [104, -5], [115, -8], [114, -9], [103, -6], [95, 3],
      ]),
      // Japan Honshu/Hokkaido
      makeAbsolutePoly(118, 2, [
        [131, 32], [137, 35], [141, 39], [144, 44], [141, 43], [139, 37], [133, 33],
      ]),
    ],
    poseAt: {
      0: { lng: 118, lat: 2, rotDeg: 0 },
      15: { lng: 117, lat: 2, rotDeg: 0 },
      45: { lng: 115, lat: 2, rotDeg: -2 },
      68: { lng: 112, lat: 3, rotDeg: -4 },
      95: { lng: 110, lat: 4, rotDeg: -5 },
      152: { lng: 106, lat: 4, rotDeg: -6 },
      215: { lng: 108, lat: 0, rotDeg: -8 },
      260: { lng: 110, lat: -8, rotDeg: -10, opacity: 0.7 },
      310: { lng: 112, lat: -16, rotDeg: -12, opacity: 0.5 },
      375: { lng: 120, lat: -22, rotDeg: -14, opacity: 0 },
      455: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
      510: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
      560: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
      700: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
      1000: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
      1800: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
      3200: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
      4200: { lng: 120, lat: -22, rotDeg: 0, opacity: 0 },
    },
  },
  // 13. Australia & New Guinea
  {
    id: 'australia',
    anchorLng: 134,
    anchorLat: -25,
    label: 'Australia',
    polygons: [
      makeAbsolutePoly(134, -25, [
        [114, -22], [122, -17], [131, -12], [136, -12], [139, -17], [142, -11],
        [146, -18], [153, -27], [150, -37], [141, -38], [134, -34], [126, -33],
        [115, -34], [113, -27],
      ]),
      // Tasmania
      makeAbsolutePoly(134, -25, [
        [145, -41], [148, -41], [147, -43], [145, -43],
      ]),
      // New Guinea
      makeAbsolutePoly(134, -25, [
        [132, -2], [141, -3], [150, -10], [148, -11], [138, -8], [132, -5],
      ]),
    ],
    poseAt: {
      0: { lng: 134, lat: -25, rotDeg: 0 },
      15: { lng: 132, lat: -32, rotDeg: -2 },
      45: { lng: 126, lat: -45, rotDeg: -6 },
      68: { lng: 118, lat: -54, rotDeg: -10 },
      95: { lng: 110, lat: -58, rotDeg: -14 },
      152: { lng: 102, lat: -58, rotDeg: -20 },
      215: { lng: 96, lat: -56, rotDeg: -26 },
      260: { lng: 96, lat: -54, rotDeg: -30 },
      310: { lng: 102, lat: -50, rotDeg: -36 },
      375: { lng: 112, lat: -28, rotDeg: -28 },
      455: { lng: 124, lat: -8, rotDeg: -18 },
      510: { lng: 122, lat: 8, rotDeg: -12 },
      560: { lng: 122, lat: 14, rotDeg: -8 },
      700: { lng: 64, lat: 12, rotDeg: 10 },
      1000: { lng: 74, lat: 8, rotDeg: 16 },
      1800: { lng: 118, lat: -10, rotDeg: 20, scale: 0.72 },
      3200: { lng: 132, lat: -16, rotDeg: 28, scale: 0.44 },
      4200: { lng: 132, lat: -16, rotDeg: 28, scale: 0.25, opacity: 0.3 },
    },
  },
  // 14. Zealandia (New Zealand)
  {
    id: 'zealandia',
    anchorLng: 172,
    anchorLat: -41,
    polygons: [
      makeAbsolutePoly(172, -41, [
        [173, -35], [178, -37], [176, -41], [173, -40],
      ]),
      makeAbsolutePoly(172, -41, [
        [173, -41], [171, -46], [167, -45], [170, -42],
      ]),
    ],
    poseAt: {
      0: { lng: 172, lat: -41, rotDeg: 0 },
      15: { lng: 170, lat: -45, rotDeg: -2 },
      45: { lng: 162, lat: -52, rotDeg: -6 },
      68: { lng: 150, lat: -58, rotDeg: -10 },
      95: { lng: 140, lat: -60, rotDeg: -14 },
      152: { lng: 132, lat: -60, rotDeg: -18 },
      215: { lng: 126, lat: -58, rotDeg: -22 },
      260: { lng: 126, lat: -56, rotDeg: -26, opacity: 0.7 },
      310: { lng: 132, lat: -52, rotDeg: -30, opacity: 0 },
      375: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      455: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      510: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      560: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      700: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      1000: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      1800: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      3200: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
      4200: { lng: 132, lat: -52, rotDeg: 0, opacity: 0 },
    },
  },
  // 15. Antarctica (true circum-polar coastline ring enclosing the South Pole)
  {
    id: 'antarctica',
    anchorLng: 0,
    anchorLat: -87,
    label: 'Antarctica',
    polygons: [
      makeAbsolutePoly(0, -87, [
        [-175, -78], [-145, -75], [-115, -73], [-90, -72], [-63, -64],
        [-55, -66], [-42, -76], [-18, -72], [10, -70], [42, -68],
        [72, -69], [105, -66], [138, -66], [166, -71], [175, -77],
      ]),
    ],
    poseAt: {
      0: { lng: 0, lat: -87, rotDeg: 0 },
      15: { lng: 0, lat: -87, rotDeg: 0 },
      45: { lng: 2, lat: -86, rotDeg: 0 },
      68: { lng: 4, lat: -84, rotDeg: -2 },
      95: { lng: 8, lat: -82, rotDeg: -4 },
      152: { lng: 14, lat: -79, rotDeg: -6 },
      215: { lng: 18, lat: -77, rotDeg: -8 },
      260: { lng: 24, lat: -75, rotDeg: -10 },
      310: { lng: 34, lat: -70, rotDeg: -14 },
      375: { lng: 42, lat: -62, rotDeg: -18 },
      455: { lng: 54, lat: -54, rotDeg: -22 },
      510: { lng: 64, lat: -44, rotDeg: -24 },
      560: { lng: 52, lat: -36, rotDeg: -20 },
      700: { lng: 14, lat: -22, rotDeg: -10, scale: 0.72 },
      1000: { lng: 22, lat: -18, rotDeg: -4, scale: 0.68 },
      1800: { lng: 48, lat: -28, rotDeg: 10, scale: 0.56 },
      3200: { lng: 64, lat: -36, rotDeg: 20, scale: 0.36, opacity: 0.45 },
      4200: { lng: 64, lat: -36, rotDeg: 20, scale: 0.2, opacity: 0.25 },
    },
  },
];

function interpolatePose(plate: PlateDefinition, ageMa: number): Required<PlatePose> {
  const clamped = clamp(ageMa, 0, 4200);
  let lower: KeyframeAge = 0;
  let upper: KeyframeAge = 4200;

  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i]!;
    const b = KEYFRAMES[i + 1]!;
    if (clamped >= a && clamped <= b) {
      lower = a;
      upper = b;
      break;
    }
  }

  const pA = plate.poseAt[lower]!;
  const pB = plate.poseAt[upper]!;
  const t = upper === lower ? 0 : smoothstep((clamped - lower) / (upper - lower));

  return {
    lng: interpolateLng(pA.lng, pB.lng, t),
    lat: lerp(pA.lat, pB.lat, t),
    rotDeg: lerp(pA.rotDeg, pB.rotDeg, t),
    scale: lerp(pA.scale ?? 1, pB.scale ?? 1, t),
    opacity: lerp(pA.opacity ?? 1, pB.opacity ?? 1, t),
  };
}

export function getBiomeFillForLatitude(absLat: number, ageMa: number, showBiomes = true): string {
  if (!showBiomes) return '#273a4c';
  if (ageMa > 500) {
    // Barren Precambrian / Early Paleozoic crust (reddish/basaltic cratons)
    if (absLat < 22) return '#4a3d46';
    if (absLat < 45) return '#3a3848';
    return '#303b4f';
  }
  if (ageMa > 300) {
    // Early terrestrial greening & coal forests
    if (absLat < 20) return '#2f5241';
    if (absLat < 40) return '#5c523b';
    return '#3c4c57';
  }
  // Phanerozoic vegetated world
  if (absLat < 16) return '#2c5a44'; // Equatorial rainforest
  if (absLat < 33) return '#64593f'; // Subtropical arid belt
  if (absLat < 56) return '#385149'; // Temperate forest/steppe
  return '#4b5b6b'; // Boreal/polar highland
}

function isPointInRing(lng: number, lat: number, ring: readonly LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function findHostOfflinePlate(
  modernLng: number,
  modernLat: number,
  ageMa: number,
): PlateDefinition | null {
  const normLng = normalizeLng(modernLng);
  const clampedLat = clamp(modernLat, -89.8, 89.8);

  if (clampedLat <= -63) {
    const antarctica = PLATES.find((p) => p.id === 'antarctica');
    if (antarctica && interpolatePose(antarctica, ageMa).opacity > 0.05) {
      return antarctica;
    }
  }

  // First pass: exact point-in-polygon against 0 Ma continental plates
  for (const plate of PLATES) {
    if (plate.id === 'antarctica') continue;
    if (interpolatePose(plate, ageMa).opacity <= 0.05) continue;
    for (const poly of plate.polygons) {
      if (isPointInRing(normLng, clampedLat, poly)) {
        return plate;
      }
    }
  }

  // Second pass: nearest plate polygon vertex or edge midpoint (within 1,600 km)
  let bestPlate: PlateDefinition | null = null;
  let bestDistKm = 1600;
  for (const plate of PLATES) {
    if (interpolatePose(plate, ageMa).opacity <= 0.05) continue;
    for (const poly of plate.polygons) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!;
        const b = poly[(i + 1) % poly.length]!;
        const dVert = computeGreatCircleDriftKm(clampedLat, normLng, a[1], a[0]);
        if (dVert < bestDistKm) {
          bestDistKm = dVert;
          bestPlate = plate;
        }
        const midLat = (a[1] + b[1]) / 2;
        const midLng = interpolateLng(a[0], b[0], 0.5);
        const dMid = computeGreatCircleDriftKm(clampedLat, normLng, midLat, midLng);
        if (dMid < bestDistKm) {
          bestDistKm = dMid;
          bestPlate = plate;
        }
      }
    }
  }

  return bestPlate;
}

function projectPointOnOfflinePlate(
  modernLng: number,
  modernLat: number,
  ageMa: number,
  fallbackPaleo?: { paleoLng: number; paleoLat: number; originAgeMa: number },
): [number, number] {
  const normModernLng = normalizeLng(modernLng);
  const clampedModernLat = clamp(modernLat, -89.8, 89.8);
  if (ageMa <= 0.02) {
    return [normModernLng, clampedModernLat];
  }

  const plate = findHostOfflinePlate(normModernLng, clampedModernLat, ageMa);
  if (plate) {
    const pose = interpolatePose(plate, ageMa);
    return transformPointSpherical(
      normModernLng,
      clampedModernLat,
      plate.anchorLng,
      plate.anchorLat,
      pose,
    );
  }

  if (fallbackPaleo) {
    const u = clamp(ageMa / Math.max(0.1, fallbackPaleo.originAgeMa), 0, 1);
    return [
      interpolateLng(normModernLng, fallbackPaleo.paleoLng, u),
      lerp(clampedModernLat, fallbackPaleo.paleoLat, u),
    ];
  }

  return [normModernLng, clampedModernLat];
}

/**
 * Projects a fossil/evolutionary locality onto the exact coordinate frame of the
 * active map presentation (`offline` 15-plate Rodrigues transform vs `gplates-hd`
 * EarthByte `MERDITH2021` reconstructed coordinates).
 */
export function projectLocalityForPresentation(
  loc: PaleoLocality,
  scrubbedAgeMa: number,
  presentation: MapPresentationContext,
): ProjectedLocality {
  const hasModern =
    Number.isFinite(loc.modernLat) &&
    Number.isFinite(loc.modernLng) &&
    Math.abs(loc.modernLat) <= 90 &&
    Math.abs(loc.modernLng) <= 180;
  const modernLat = clamp(hasModern ? loc.modernLat : loc.paleoLat, -89.8, 89.8);
  const modernLng = normalizeLng(hasModern ? loc.modernLng : loc.paleoLng);
  const paleoLat = clamp(loc.paleoLat, -89.8, 89.8);
  const paleoLng = normalizeLng(loc.paleoLng);

  const [originLng, originLat] = projectPointOnOfflinePlate(
    modernLng,
    modernLat,
    Math.max(0, loc.ageMa),
    { paleoLng, paleoLat, originAgeMa: loc.ageMa },
  );

  let lng = modernLng;
  let lat = modernLat;

  if (scrubbedAgeMa > 0.02) {
    if (presentation.mode === 'gplates-hd') {
      const key = makeCoordLookupKey(modernLng, modernLat);
      const hdCoord = presentation.reconstructedPoints?.get(key);
      if (hdCoord) {
        lng = hdCoord[0];
        lat = hdCoord[1];
      } else if (
        (!presentation.reconstructedPoints || presentation.reconstructedPoints.size === 0) &&
        Math.abs(scrubbedAgeMa - loc.ageMa) <= 5
      ) {
        lng = paleoLng;
        lat = paleoLat;
      } else {
        [lng, lat] = projectPointOnOfflinePlate(modernLng, modernLat, scrubbedAgeMa, {
          paleoLng,
          paleoLat,
          originAgeMa: loc.ageMa,
        });
      }
    } else {
      [lng, lat] = projectPointOnOfflinePlate(modernLng, modernLat, scrubbedAgeMa, {
        paleoLng,
        paleoLat,
        originAgeMa: loc.ageMa,
      });
    }
  }

  const [x, y] = projectGeoToSvg(lng, lat);
  const [modernX, modernY] = projectGeoToSvg(modernLng, modernLat);
  const [originX, originY] = projectGeoToSvg(originLng, originLat);
  const usePinAsArcStart =
    scrubbedAgeMa >= loc.ageMa - 0.5 || presentation.mode === 'gplates-hd';
  const paleoX = usePinAsArcStart ? x : originX;
  const paleoY = usePinAsArcStart ? y : originY;

  return {
    lat: Number(lat.toFixed(2)),
    lng: Number(lng.toFixed(2)),
    x,
    y,
    paleoX,
    paleoY,
    modernX,
    modernY,
    driftKm: computeGreatCircleDriftKm(lat, lng, modernLat, modernLng),
  };
}

/**
 * Selects visible focal-taxon pins and optional contemporaneous sites for PaleoMap:
 * - Pre-origin (`scrubbedAgeMa > maxFocalLocAge`): hides focal pins (no unoriginated dots).
 * - During living range / extinction snap: renders `focal-living` pins.
 * - Post-extinction (`0 < scrubbedAgeMa < focalLateAgeMa`): tracks buried fossils as `tracked-fossil`.
 * - Present day (`scrubbedAgeMa <= 0.02`): renders modern discovery locations (`modern-dig-site` for fossils).
 * - Contemporaries (`showContemporaries: true`): adds non-focal horizon sites without crossing K-Pg/P-T extinctions.
 */
export function selectMapLocalitiesForView(
  localities: readonly PaleoLocality[],
  options: MapLocalitySelectionOptions,
): SelectedMapLocalityItem[] {
  const {
    scrubbedAgeMa,
    focalTaxon,
    focalEarlyAgeMa,
    focalLateAgeMa,
    descendantTaxonIds,
    showContemporaries,
    presentation,
  } = options;

  const validLocalities = localities.filter(
    (loc) =>
      Boolean(loc) &&
      typeof loc.taxonName === 'string' &&
      loc.taxonName.trim().length > 0 &&
      Number.isFinite(loc.ageMa) &&
      Number.isFinite(loc.paleoLat) &&
      Number.isFinite(loc.paleoLng),
  );

  const rawFocalSci = typeof focalTaxon.scientificName === 'string' ? focalTaxon.scientificName : '';
  const sciLower = rawFocalSci.split('(')[0]?.trim().toLowerCase() ?? '';
  const genusToken = (sciLower.split(/\s+/)[0] ?? '').toLowerCase();
  const isSpecificName = focalTaxon.rank === 'species' || sciLower.includes(' ');

  const isFocalLocality = (loc: PaleoLocality): boolean => {
    if (loc.cladeId) {
      const resolved = resolveLegacyTaxonId(loc.cladeId);
      if (loc.cladeId === focalTaxon.id || resolved === focalTaxon.id) {
        return true;
      }
      if (focalTaxon.rank !== 'species' && descendantTaxonIds?.has(resolved)) {
        return true;
      }
      return false;
    }

    const locLower = loc.taxonName.trim().toLowerCase();
    if (!sciLower) return false;
    if (isSpecificName) {
      return locLower === sciLower || locLower.startsWith(`${sciLower} `);
    }
    return (
      locLower === sciLower ||
      (genusToken.length >= 4 &&
        (locLower === genusToken || locLower.startsWith(`${genusToken} `)))
    );
  };

  const focalLocs: PaleoLocality[] = [];
  const otherLocs: PaleoLocality[] = [];
  for (const loc of validLocalities) {
    if (isFocalLocality(loc)) {
      focalLocs.push(loc);
    } else {
      otherLocs.push(loc);
    }
  }

  const results: SelectedMapLocalityItem[] = [];
  const maxFocalLocAge =
    focalLocs.length > 0
      ? Math.max(focalEarlyAgeMa, ...focalLocs.map((l) => l.ageMa))
      : focalEarlyAgeMa;

  // Focal taxon pins (hidden strictly before origin)
  if (scrubbedAgeMa <= maxFocalLocAge + 0.05) {
    for (const loc of focalLocs) {
      let pinState: MapPinState;
      let temporalStatus: LocalityTemporalStatus;

      if (scrubbedAgeMa <= 0.02) {
        const isFossilSite = focalTaxon.isExtinct || loc.ageMa > 0.05;
        pinState = isFossilSite ? 'modern-dig-site' : 'focal-living';
        temporalStatus = isFossilSite ? 'relict-fossil' : 'contemporaneous';
      } else if (scrubbedAgeMa < focalLateAgeMa - 0.05) {
        if (loc.ageMa < scrubbedAgeMa - 0.5) continue;
        pinState = 'tracked-fossil';
        temporalStatus = 'relict-fossil';
      } else if (!focalTaxon.isExtinct && scrubbedAgeMa < loc.ageMa - 0.5) {
        pinState = 'tracked-fossil';
        temporalStatus = 'relict-fossil';
      } else {
        pinState = 'focal-living';
        temporalStatus = 'contemporaneous';
      }

      results.push({
        locality: loc,
        projected: projectLocalityForPresentation(loc, scrubbedAgeMa, presentation),
        isFocalMatch: true,
        temporalStatus,
        ageDeltaMa: Math.abs(loc.ageMa - scrubbedAgeMa),
        pinState,
      });
    }
  }

  // Optional contemporaneous non-focal sites
  if (showContemporaries) {
    const contempWindowMa =
      scrubbedAgeMa <= 541
        ? Math.max(0.35, Math.min(18, scrubbedAgeMa * 0.12 + 0.25))
        : Math.max(80, scrubbedAgeMa * 0.25);

    for (const loc of otherLocs) {
      // Do not leak pre-extinction fauna across major mass extinction boundaries
      if (loc.ageMa >= 66.0 && scrubbedAgeMa < 65.95) continue;
      if (loc.ageMa >= 251.9 && scrubbedAgeMa < 251.85) continue;
      const ageDeltaMa = Math.abs(loc.ageMa - scrubbedAgeMa);
      if (ageDeltaMa > contempWindowMa) continue;

      results.push({
        locality: loc,
        projected: projectLocalityForPresentation(loc, scrubbedAgeMa, presentation),
        isFocalMatch: false,
        temporalStatus: 'contemporaneous',
        ageDeltaMa,
        pinState: 'contemporary',
      });
    }
  }

  return results.sort((a, b) => {
    if (a.isFocalMatch !== b.isFocalMatch) return a.isFocalMatch ? -1 : 1;
    return a.ageDeltaMa - b.ageDeltaMa;
  });
}

function getEraMetadata(ageMa: number): {
  configurationName: string;
  eraSummary: string;
  epochLabel: string;
  icsStageLabel: string;
  icsColorHex: string;
  climateState: string;
  seaLevelLabel: string;
} {
  if (ageMa > 2500) {
    return {
      configurationName: 'Archean–Hadean Protocontinents & Mirovia Ocean (2,500–4,200 Ma)',
      eraSummary: 'Early volcanic island arcs, cratonic nuclei & anoxic primordial hydrosphere',
      epochLabel: 'Precambrian Cratons',
      icsStageLabel: ageMa > 3800 ? 'Eoarchean / Hadean' : 'Archean Eon',
      icsColorHex: '#AE027E',
      climateState: 'Hot Greenhouse / Faint Young Sun',
      seaLevelLabel: 'Global Ocean World',
    };
  }
  if (ageMa > 800) {
    return {
      configurationName: 'Proterozoic Rodinia / Nuna Supercontinent & Mirovia Ocean (800–2,500 Ma)',
      eraSummary: 'Equatorial Rodinia / Columbia supercontinent cratons surrounded by Mirovia Superocean',
      epochLabel: 'Precambrian Cratons',
      icsStageLabel: ageMa > 1600 ? 'Paleo–Mesoproterozoic' : 'Tonian (Rodinia)',
      icsColorHex: '#FE3A65',
      climateState: ageMa > 2100 ? 'Huronian Icehouse Transition' : 'Boring Billion Warm',
      seaLevelLabel: 'Shallow Cratonic Shelves',
    };
  }
  if (ageMa > 635) {
    return {
      configurationName: 'Cryogenian Breakup of Rodinia — Snowball Earth (635–800 Ma)',
      eraSummary: 'Rifting Rodinia cratons locked under widespread low-latitude glaciation',
      epochLabel: 'Precambrian Cratons',
      icsStageLabel: 'Cryogenian Period',
      icsColorHex: '#FECC5C',
      climateState: 'Snowball Earth Glaciation',
      seaLevelLabel: 'Extreme Lowstand (−150 m)',
    };
  }
  if (ageMa >= 541) {
    return {
      configurationName: 'Ediacaran Pannotia & Early Cratonic Seas (541–635 Ma)',
      eraSummary: 'Post-Snowball warming around fragmenting Pannotia hosting early soft-bodied animals',
      epochLabel: 'Precambrian Cratons',
      icsStageLabel: 'Ediacaran Period',
      icsColorHex: '#FED96A',
      climateState: 'Post-Glacial Greenhouse',
      seaLevelLabel: 'Rising Shelves (+60 m)',
    };
  }
  if (ageMa >= 485) {
    return {
      configurationName: 'Cambrian Iapetus Ocean & Gondwana Shelves (485–541 Ma)',
      eraSummary: 'Laurentia, Baltica & Siberia scattered equatorially while Gondwana spans the south',
      epochLabel: 'Cambrian Seas',
      icsStageLabel: 'Cambrian Period',
      icsColorHex: '#7FA056',
      climateState: 'Warm Greenhouse',
      seaLevelLabel: 'High (+140 m)',
    };
  }
  if (ageMa >= 419) {
    return {
      configurationName: 'Ordovician–Silurian Closing Iapetus & Gondwana (419–485 Ma)',
      eraSummary: 'Baltica & Laurentia converge to form Euramerica across the closing Iapetus Ocean',
      epochLabel: 'Iapetus Closure',
      icsStageLabel: ageMa > 443.8 ? 'Ordovician' : 'Silurian',
      icsColorHex: '#B3E1B6',
      climateState: ageMa > 440 && ageMa < 452 ? 'Hirnantian Icehouse' : 'Warm Greenhouse',
      seaLevelLabel: 'Very High (+180 m)',
    };
  }
  if (ageMa >= 358.9) {
    return {
      configurationName: 'Devonian Euramerica ("Age of Fishes") & Gondwana (359–419 Ma)',
      eraSummary: 'Newly fused Euramerica near the equator separated from southern Gondwana by the Rheic Ocean',
      epochLabel: 'Devonian Continents',
      icsStageLabel: 'Devonian Period',
      icsColorHex: '#CB8C37',
      climateState: 'Warm / Early Forests',
      seaLevelLabel: 'High (+120 m)',
    };
  }
  if (ageMa >= 298.9) {
    return {
      configurationName: 'Carboniferous Assembly of Pangaea & Coal Forests (299–359 Ma)',
      eraSummary: 'Gondwana collides with Euramerica, raising the Central Pangaean Mountains',
      epochLabel: 'Pangaea Assembly',
      icsStageLabel: 'Carboniferous Period',
      icsColorHex: '#67A599',
      climateState: 'Karoo Icehouse (High O₂)',
      seaLevelLabel: 'Fluctuating Glacio-eustatic',
    };
  }
  if (ageMa >= 251.9) {
    return {
      configurationName: 'Late Paleozoic Supercontinent Pangaea & Panthalassa Superocean (252–299 Ma)',
      eraSummary: 'C-shaped Pangaea uniting Earth’s landmasses, indented by the tropical Paleo-Tethys Ocean',
      epochLabel: 'Pangaea Supercontinent',
      icsStageLabel: 'Permian Period',
      icsColorHex: '#F04028',
      climateState: ageMa > 275 ? 'Cooling → Aridification' : 'Hot Arid Supercontinent',
      seaLevelLabel: 'Lowstand (−40 m)',
    };
  }
  if (ageMa >= 201.4) {
    return {
      configurationName: 'Triassic Pangaea at Peak Unity & Expanding Tethys (201–252 Ma)',
      eraSummary: 'Unified supercontinent beginning early Atlantic rifting alongside a vast tropical Tethys',
      epochLabel: 'Laurasia & Gondwana',
      icsStageLabel: 'Triassic Period',
      icsColorHex: '#812B92',
      climateState: 'Hot Megamonsoonal',
      seaLevelLabel: 'Low (+10 m)',
    };
  }
  if (ageMa >= 145) {
    return {
      configurationName: 'Jurassic Laurasia & Gondwana Split by Tethys Sea (145–201 Ma)',
      eraSummary: 'Central Atlantic opens between North America and Africa as Laurasia and Gondwana divide',
      epochLabel: 'Laurasia & Gondwana',
      icsStageLabel: 'Jurassic Period',
      icsColorHex: '#34B2C9',
      climateState: 'Warm Humid Greenhouse',
      seaLevelLabel: 'High (+100 m)',
    };
  }
  if (ageMa >= 66) {
    return {
      configurationName: 'Late Cretaceous Island Continents & Seaways (66–145 Ma)',
      eraSummary: 'Laramidia & Appalachia divided by Western Interior Seaway; South Atlantic unzipping',
      epochLabel: 'Cretaceous Seaways',
      icsStageLabel: 'Cretaceous Period',
      icsColorHex: '#7FC64E',
      climateState: 'Peak Greenhouse (Ice-Free)',
      seaLevelLabel: 'Peak Highstand (+200 m)',
    };
  }
  if (ageMa >= 23) {
    return {
      configurationName: 'Paleogene Drifting Continents & Closing Tethys (23–66 Ma)',
      eraSummary: 'India races north to collide with Eurasia; Australia separates from Antarctica',
      epochLabel: 'Modern Continents',
      icsStageLabel: 'Paleogene Period',
      icsColorHex: '#FD9A52',
      climateState: ageMa > 34 ? 'Warm Eocene Greenhouse' : 'Oligocene Cooling',
      seaLevelLabel: 'Falling (+50 m)',
    };
  }
  if (ageMa >= 2.58) {
    return {
      configurationName: 'Neogene Modernizing Continents & Himalayan Rise (2.6–23 Ma)',
      eraSummary: 'Panama Isthmus forms; Mediterranean and Alpine-Himalayan belts reshape global circulation',
      epochLabel: 'Modern Continents',
      icsStageLabel: 'Neogene Period',
      icsColorHex: '#FFE619',
      climateState: 'Cooling Grasslands',
      seaLevelLabel: 'Near Modern (+20 m)',
    };
  }
  return {
    configurationName: 'Modern Cenozoic Continents (0–2.6 Ma)',
    eraSummary: 'Recognizable modern continental coastlines, active tectonic margins & polar ice sheets',
    epochLabel: 'Modern Continents',
    icsStageLabel: ageMa > 0.012 ? 'Pleistocene Epoch' : 'Holocene / Modern',
    icsColorHex: '#FFF2AE',
    climateState: ageMa > 0.012 ? 'Quaternary Ice Age Cycles' : 'Interglacial Present',
    seaLevelLabel: ageMa > 0.015 ? 'Glacial Lowstand (−60 to −120 m)' : 'Modern Baseline (0 m)',
  };
}

function renderGraticule(): string {
  const latLines = [-60, -30, 0, 30, 60];
  const lngLines = [-120, -60, 0, 60, 120];
  const parts: string[] = [];

  for (const lat of latLines) {
    const y = toSvgY(lat).toFixed(1);
    const xLeft = toSvgX(-180, lat);
    const xRight = toSvgX(180, lat);
    const isEquator = lat === 0;
    const label = lat === 0 ? '0°' : lat > 0 ? `${lat}°N` : `${Math.abs(lat)}°S`;
    parts.push(
      `<line x1="${xLeft}" y1="${y}" x2="${xRight}" y2="${y}" stroke="${isEquator ? '#2d4b6e' : '#182b42'}" stroke-dasharray="${isEquator ? '5 4' : '2 5'}" stroke-width="${isEquator ? '1' : '0.7'}" />`,
      `<text x="${(xLeft + 5).toFixed(1)}" y="${(Number(y) - 3).toFixed(1)}" fill="#4e7094" font-size="6.8" font-weight="600">${label}</text>`,
    );
  }
  for (const lng of lngLines) {
    const isPrime = lng === 0;
    const label = lng === 0 ? '0°' : lng > 0 ? `${lng}°E` : `${Math.abs(lng)}°W`;
    const segs: string[] = [];
    for (let lat = 90; lat >= -90; lat -= 6) {
      const [x, y] = projectGeoToSvg(lng, lat);
      segs.push(`${lat === 90 ? 'M' : 'L'}${x},${y}`);
    }
    const [labelX] = projectGeoToSvg(lng, -86);
    parts.push(
      `<path d="${segs.join(' ')}" fill="none" stroke="${isPrime ? '#2d4b6e' : '#182b42'}" stroke-dasharray="${isPrime ? '4 4' : '2 5'}" stroke-width="${isPrime ? '0.9' : '0.7'}" />`,
      `<text x="${(labelX + 3).toFixed(1)}" y="${MAP_HEIGHT - 5}" fill="#4e7094" font-size="6.5" font-weight="600">${label}</text>`,
    );
  }
  return `<g class="atlas-graticule" pointer-events="none">${parts.join('')}</g>`;
}

function renderIceSheets(ageMa: number): string {
  // Cryogenian Snowball Earth (720–635 Ma)
  if (ageMa >= 635 && ageMa <= 760) {
    return `<g class="atlas-ice-sheets" opacity="0.52" pointer-events="none">
      <rect x="0" y="0" width="${MAP_WIDTH}" height="150" fill="url(#atlasIceNorthGrad)" />
      <rect x="0" y="210" width="${MAP_WIDTH}" height="150" fill="url(#atlasIceSouthGrad)" />
      <text x="360" y="18" fill="#dbeafe" font-size="8.5" font-weight="700" text-anchor="middle" letter-spacing="0.06em">SNOWBALL EARTH GLACIATION</text>
    </g>`;
  }
  // Hirnantian icehouse (452–440 Ma)
  if (ageMa >= 440 && ageMa <= 454) {
    return `<g class="atlas-ice-sheets" opacity="0.38" pointer-events="none">
      <ellipse cx="390" cy="340" rx="180" ry="38" fill="#dbeafe" />
    </g>`;
  }
  // Permo-Carboniferous Karoo icehouse (330–265 Ma)
  if (ageMa >= 265 && ageMa <= 330) {
    return `<g class="atlas-ice-sheets" opacity="0.34" pointer-events="none">
      <ellipse cx="390" cy="336" rx="165" ry="40" fill="#dbeafe" />
    </g>`;
  }
  // Oligocene to Quaternary polar caps (34–0 Ma)
  if (ageMa <= 34) {
    const northHeight = ageMa <= 2.6 ? 26 : 12;
    const southHeight = ageMa <= 2.6 ? 34 : 28;
    return `<g class="atlas-ice-sheets" opacity="${ageMa <= 2.6 ? '0.28' : '0.2'}" pointer-events="none">
      <rect x="0" y="0" width="${MAP_WIDTH}" height="${northHeight}" fill="#e0f2fe" />
      <rect x="0" y="${MAP_HEIGHT - southHeight}" width="${MAP_WIDTH}" height="${southHeight}" fill="#e0f2fe" />
    </g>`;
  }
  return '';
}

function renderOrogenicBelts(ageMa: number): string {
  const ridges: string[] = [];
  const arcPath = (a: readonly [number, number], mid: readonly [number, number], b: readonly [number, number]): string => {
    const [ax, ay] = projectGeoToSvg(a[0], a[1]);
    const [mx, my] = projectGeoToSvg(mid[0], mid[1]);
    const [bx, by] = projectGeoToSvg(b[0], b[1]);
    return `M${ax},${ay} Q${mx},${my} ${bx},${by}`;
  };
  if (ageMa <= 50) {
    // Alpine-Himalayan & Cordilleran/Andean mountain ridges
    ridges.push(
      `<path d="${arcPath([75, 29], [89, 31], [99, 26])}" fill="none" stroke="#a8a29e" stroke-width="1.6" stroke-dasharray="2 2" opacity="0.72" />`,
      `<path d="${arcPath([-73, 3], [-71, -22], [-68, -49])}" fill="none" stroke="#a8a29e" stroke-width="1.2" stroke-dasharray="2 2" opacity="0.55" />`,
      `<path d="${arcPath([-117, 58], [-109, 39], [-104, 21])}" fill="none" stroke="#a8a29e" stroke-width="1.2" stroke-dasharray="2 2" opacity="0.55" />`,
    );
  } else if (ageMa >= 230 && ageMa <= 330) {
    // Central Pangaean / Variscan / Appalachian orogen
    ridges.push(
      `<path d="${arcPath([-24, 3], [4, 9], [29, 8])}" fill="none" stroke="#d6d3d1" stroke-width="1.6" stroke-dasharray="3 2" opacity="0.6" />`,
    );
  } else if (ageMa >= 370 && ageMa <= 440) {
    // Caledonian-Acadian orogen
    ridges.push(
      `<path d="${arcPath([-18, 16], [-2, 9], [7, -3])}" fill="none" stroke="#d6d3d1" stroke-width="1.5" stroke-dasharray="3 2" opacity="0.58" />`,
    );
  }
  return ridges.length > 0 ? `<g class="atlas-orogens" pointer-events="none">${ridges.join('')}</g>` : '';
}

function renderDynamicSeaways(ageMa: number): string {
  const parts: string[] = [];
  // Western Interior Seaway (105–67 Ma)
  if (ageMa >= 67 && ageMa <= 105) {
    const intensity = ageMa >= 75 && ageMa <= 96 ? 0.34 : 0.22;
    const t = smoothstep((ageMa - 67) / (95 - 67));
    const seawayLng = lerp(-84, -77, clamp(t, 0, 1));
    const [sx1, sy1] = projectGeoToSvg(seawayLng - 12, 69);
    const [sx2, sy2] = projectGeoToSvg(seawayLng + 11, 70);
    const [sx3, sy3] = projectGeoToSvg(seawayLng + 7, 16);
    const [sx4, sy4] = projectGeoToSvg(seawayLng - 14, 16);
    const [tx, ty] = projectGeoToSvg(seawayLng, 42);
    parts.push(
      `<path d="M ${sx1},${sy1} L ${sx2},${sy2} L ${sx3},${sy3} L ${sx4},${sy4} Z" fill="rgba(56, 189, 248, ${intensity.toFixed(2)})" stroke="#38bdf8" stroke-width="1.1" stroke-dasharray="4 3" />`,
      `<text x="${tx}" y="${ty}" fill="#7dd3fc" font-size="7.4" font-weight="700" text-anchor="middle" transform="rotate(78, ${tx}, ${ty})">Western Interior Seaway</text>`,
    );
  }
  // Young South Atlantic opening indicator (66–130 Ma)
  if (ageMa >= 66 && ageMa <= 130) {
    const [ax, ay] = projectGeoToSvg(-22, -28);
    parts.push(
      `<text x="${ax}" y="${ay}" fill="#7dd3fc" font-size="7.2" font-style="italic" text-anchor="middle">Young South Atlantic</text>`,
    );
  }
  // Turgai Seaway (45–155 Ma)
  if (ageMa >= 45 && ageMa <= 155) {
    const [x1, y1] = projectGeoToSvg(64, 64);
    const [x2, y2] = projectGeoToSvg(68, 47);
    const [x3, y3] = projectGeoToSvg(63, 30);
    parts.push(
      `<path d="M ${x1},${y1} Q ${x2},${y2} ${x3},${y3}" fill="none" stroke="#38bdf8" stroke-width="6" stroke-linecap="round" opacity="0.2" />`,
    );
  }
  return parts.length > 0 ? `<g class="atlas-seaways" pointer-events="none">${parts.join('')}</g>` : '';
}

function renderContextualLabels(
  ageMa: number,
  poses: ReadonlyMap<string, Required<PlatePose>>,
  hideOfflineLandmasses: boolean,
  hdReconstructedPoints?: ReadonlyMap<string, readonly [number, number] | null>,
): string {
  const labels: string[] = [];
  const labelAt = (lng: number, lat: number, attrs: string, text: string): string => {
    const [x, y] = projectGeoToSvg(lng, lat);
    return `<text x="${x}" y="${y}" ${attrs}>${text}</text>`;
  };
  const resolveAnchor = (
    anchorKey: string,
    fallbackLng: number,
    fallbackLat: number,
  ): readonly [number, number] => {
    const modern = CONTINENT_LABEL_ANCHORS[anchorKey];
    if (modern && hdReconstructedPoints && hdReconstructedPoints.size > 0) {
      const hit = hdReconstructedPoints.get(makeCoordLookupKey(modern[0], modern[1]));
      if (hit) return hit;
    }
    return [fallbackLng, fallbackLat];
  };

  if (ageMa > 800) {
    labels.push(
      labelAt(0, 73, 'fill="#67a6d6" font-size="10" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.85"', 'Mirovia Superocean'),
      labelAt(0, -57, 'fill="#e9d5ff" font-size="10" font-weight="800" text-anchor="middle" letter-spacing="0.08em"', 'RODINIA / PANNOTIA SUPERCONTINENT'),
    );
    if (!hideOfflineLandmasses) {
      const laur = poses.get('appalachia');
      if (laur) {
        const [lx, ly] = resolveAnchor('appalachia', laur.lng, laur.lat);
        labels.push(labelAt(lx, ly, 'fill="#f8fafc" font-size="8" font-weight="700" text-anchor="middle"', 'Laurentia'));
      }
    }
  } else if (ageMa > 541) {
    labels.push(
      labelAt(0, 73, 'fill="#67a6d6" font-size="9.5" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.85"', 'Mirovia / Panthalassic Ocean'),
    );
  } else if (ageMa > 340) {
    labels.push(
      labelAt(-116, 8, 'fill="#67a6d6" font-size="10" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.78"', 'Panthalassa Ocean'),
      labelAt(69, -1, 'fill="#5eead4" font-size="8.5" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.82"', 'Rheic / Tethys'),
    );
  } else if (ageMa >= 251.9) {
    labels.push(
      labelAt(-122, 0, 'fill="#67a6d6" font-size="10.5" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.82"', 'PANTHALASSA'),
      labelAt(85, -8, 'fill="#5eead4" font-size="9" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.85"', 'Paleo-Tethys'),
      labelAt(0, 15, 'fill="#f8fafc" font-size="11.5" font-weight="800" text-anchor="middle" letter-spacing="0.12em" opacity="0.86"', 'PANGAEA'),
    );
  } else if (ageMa >= 145) {
    labels.push(
      labelAt(-124, -2, 'fill="#67a6d6" font-size="10" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.8"', 'Panthalassa Ocean'),
      labelAt(64, 2, 'fill="#5eead4" font-size="9" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.86"', 'Tethys Sea'),
      labelAt(16, 33, 'fill="#f8fafc" font-size="9.5" font-weight="800" text-anchor="middle" letter-spacing="0.1em" opacity="0.84"', 'LAURASIA'),
      labelAt(10, -38, 'fill="#f8fafc" font-size="9.5" font-weight="800" text-anchor="middle" letter-spacing="0.1em" opacity="0.84"', 'GONDWANA'),
    );
  } else if (ageMa >= 66) {
    labels.push(
      labelAt(59, 9, 'fill="#5eead4" font-size="9" font-style="italic" font-weight="700" text-anchor="middle" opacity="0.84"', 'Tethys Ocean'),
      labelAt(143, -6, 'fill="#67a6d6" font-size="8.5" font-style="italic" font-weight="600" text-anchor="middle" opacity="0.72"', 'Pacific'),
    );
  } else {
    labels.push(
      labelAt(-134, -15, 'fill="#67a6d6" font-size="9" font-style="italic" font-weight="600" text-anchor="middle" opacity="0.74"', 'Pacific Ocean'),
      labelAt(-34, 16, 'fill="#67a6d6" font-size="9" font-style="italic" font-weight="600" text-anchor="middle" opacity="0.74"', 'Atlantic Ocean'),
      labelAt(69, -31, 'fill="#67a6d6" font-size="9" font-style="italic" font-weight="600" text-anchor="middle" opacity="0.74"', 'Indian Ocean'),
    );
  }

  if (!hideOfflineLandmasses && ageMa <= 145) {
    const lar = poses.get('laramidia');
    const app = poses.get('appalachia');
    const sa = poses.get('south_america');
    const af = poses.get('africa');
    const ind = poses.get('india');
    const eur = poses.get('europe');
    const aus = poses.get('australia');
    const ant = poses.get('antarctica');

    if (ageMa >= 66) {
      if (lar) {
        const [lx, ly] = resolveAnchor('laramidia', lar.lng, lar.lat);
        labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="7.5" font-weight="700" text-anchor="middle"', 'Laramidia'));
      }
      if (app) {
        const [lx, ly] = resolveAnchor('appalachia', app.lng, app.lat);
        labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="7.5" font-weight="700" text-anchor="middle"', 'Appalachia'));
      }
      if (ind) {
        const [lx, ly] = resolveAnchor('india', ind.lng, ind.lat);
        labels.push(labelAt(lx, ly, 'fill="#f3e8ff" font-size="6.8" font-weight="700" text-anchor="middle"', 'India (Drifting)'));
      }
    } else {
      if (app) {
        const [lx, ly] = resolveAnchor('north_america', app.lng - 12, app.lat - 2);
        labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="8.2" font-weight="700" text-anchor="middle"', 'North America'));
      }
      if (ind) {
        const [lx, ly] = resolveAnchor('india', ind.lng, ind.lat);
        labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="6.8" font-weight="700" text-anchor="middle"', 'India'));
      }
      const grn = poses.get('greenland');
      if (grn) {
        const [lx, ly] = resolveAnchor('greenland', grn.lng, grn.lat);
        labels.push(labelAt(lx, ly, 'fill="#cbd5e1" font-size="6.4" font-weight="600" text-anchor="middle"', 'Greenland'));
      }
    }

    if (sa) {
      const [lx, ly] = resolveAnchor('south_america', sa.lng, sa.lat);
      labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="7.8" font-weight="700" text-anchor="middle"', 'South America'));
    }
    if (af) {
      const [lx, ly] = resolveAnchor('africa', af.lng, af.lat);
      labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="8.5" font-weight="700" text-anchor="middle"', 'Africa'));
    }
    if (eur) {
      const [lx, ly] = resolveAnchor('eurasia', eur.lng + 38, eur.lat - 1);
      labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="8.5" font-weight="700" text-anchor="middle"', 'Eurasia'));
    }
    if (aus) {
      const [lx, ly] = resolveAnchor('australia', aus.lng, aus.lat);
      labels.push(labelAt(lx, ly, 'fill="#e2e8f0" font-size="7.6" font-weight="700" text-anchor="middle"', 'Australia'));
    }
    if (ant) {
      const fallbackAntLng = ageMa <= 95 ? 25 : ant.lng;
      const fallbackAntLat = Math.max(-80, ant.lat);
      const [lx, ly] = resolveAnchor('antarctica', fallbackAntLng, fallbackAntLat);
      const [ax, ay] = projectGeoToSvg(lx, Math.max(-80, ly));
      labels.push(
        `<text x="${ax}" y="${Math.min(MAP_HEIGHT - 10, ay)}" fill="#e2e8f0" font-size="7.6" font-weight="700" text-anchor="middle">Antarctica</text>`,
      );
    }
  }

  return `<g class="atlas-labels" pointer-events="none" style="text-shadow: 0 1px 2px rgba(2, 6, 23, 0.85);">${labels.join('')}</g>`;
}

export function getPaleogeographyEraData(
  ageMa: number,
  options: PaleogeographyRenderOptions = {},
): PaleogeographyEraData {
  const safeAge = Number.isFinite(ageMa) ? clamp(ageMa, 0, 4200) : 0;
  const hideOfflineLandmasses = options.hideOfflineLandmasses ?? false;
  const fadeOfflineLandmasses = options.fadeOfflineLandmasses ?? false;
  const separateLabelsLayer = options.separateLabelsLayer ?? false;
  const showBiomes = options.showBiomes ?? true;
  const showGraticule = options.showGraticule ?? true;

  const meta = getEraMetadata(safeAge);
  const poses = new Map<string, Required<PlatePose>>();
  const plateShelfPaths: string[] = [];
  const plateLandPaths: string[] = [];
  const plateStrokePaths: string[] = [];
  const globeOutlinePath = buildGlobeOutlinePath();

  for (const plate of PLATES) {
    const pose = interpolatePose(plate, safeAge);
    poses.set(plate.id, pose);
    if (hideOfflineLandmasses || pose.opacity <= 0.04) continue;

    const fill = getBiomeFillForLatitude(Math.abs(pose.lat), safeAge, showBiomes);
    const stroke = safeAge > 800 ? '#a78bfa' : '#7dd3fc';
    const strokeOpacity = safeAge > 800 ? '0.62' : '0.45';

    for (const poly of plate.polygons) {
      const transformed = transformPlatePolygonSpherical(
        poly,
        plate.anchorLng,
        plate.anchorLat,
        pose,
      );
      if (transformed.length < 3) continue;

      const { fillPaths, strokePaths } = buildProjectedLandPaths(transformed);
      for (const d of fillPaths) {
        plateLandPaths.push(
          `<path d="${d}" fill="${fill}" stroke="none" opacity="${pose.opacity.toFixed(2)}" />`,
        );
      }
      for (const d of strokePaths) {
        plateShelfPaths.push(
          `<path d="${d}" fill="none" stroke="#164e63" stroke-width="5.2" stroke-linejoin="round" opacity="${(pose.opacity * 0.65).toFixed(2)}" />`,
        );
        plateStrokePaths.push(
          `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="0.95" stroke-linejoin="round" stroke-opacity="${strokeOpacity}" opacity="${pose.opacity.toFixed(2)}" />`,
        );
      }
    }
  }

  const defs = `<defs>
    <radialGradient id="atlasOceanGrad" cx="50%" cy="48%" r="72%">
      <stop offset="0%" stop-color="#0f2c4c" />
      <stop offset="55%" stop-color="#091d34" />
      <stop offset="100%" stop-color="#051120" />
    </radialGradient>
    <linearGradient id="atlasIceNorthGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f0f9ff" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#bae6fd" stop-opacity="0.1" />
    </linearGradient>
    <linearGradient id="atlasIceSouthGrad" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0%" stop-color="#f0f9ff" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#bae6fd" stop-opacity="0.1" />
    </linearGradient>
    <clipPath id="atlasWorldClip">
      <path d="${globeOutlinePath}" />
    </clipPath>
  </defs>`;

  const offlineLandGroup = hideOfflineLandmasses
    ? ''
    : `<g class="atlas-offline-land-layer${fadeOfflineLandmasses ? ' is-faded-out' : ''}">` +
      `<g class="atlas-shelves">${plateShelfPaths.join('')}</g>` +
      `<g class="atlas-landmasses">${plateLandPaths.join('')}${plateStrokePaths.join('')}</g>` +
      renderOrogenicBelts(safeAge) +
      renderDynamicSeaways(safeAge) +
      `</g>`;

  const labelsSvgContent = renderContextualLabels(
    safeAge,
    poses,
    hideOfflineLandmasses,
    options.hdReconstructedPoints,
  );

  const svgContent = [
    defs,
    `<rect x="0" y="0" width="${MAP_WIDTH}" height="${MAP_HEIGHT}" fill="#030914" />`,
    `<path d="${globeOutlinePath}" fill="url(#atlasOceanGrad)" />`,
    `<g clip-path="url(#atlasWorldClip)">`,
    showGraticule ? renderGraticule() : '',
    offlineLandGroup,
    hideOfflineLandmasses ? renderDynamicSeaways(safeAge) : '',
    renderIceSheets(safeAge),
    `</g>`,
    `<path d="${globeOutlinePath}" fill="none" stroke="#1e3a5f" stroke-width="1.2" pointer-events="none" />`,
    separateLabelsLayer ? '' : labelsSvgContent,
  ].join('');

  return {
    ...meta,
    svgContent,
    labelsSvgContent,
  };
}
