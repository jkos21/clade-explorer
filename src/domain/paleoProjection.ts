/**
 * Pure Natural Earth Pseudocylindrical Projection & 3D Spherical Plate Geometry
 *
 * Zero DOM/window/network dependencies — safe for Node `node:test` and browser SVG.
 * Coordinate space: [0..MAP_WIDTH (720), 0..MAP_HEIGHT (360)].
 * - Horizontal parallels with y = 0 at +90°N, y = 180 at 0°, y = 360 at -90°S.
 * - Curved meridians tapering symmetrically to ~52% width at ±90°.
 * - Spherical Rodrigues rotation prevents polar stretching and Antarctica distortion.
 */

export const MAP_WIDTH = 720;
export const MAP_HEIGHT = 360;

export interface SphericalPose {
  readonly lng: number;
  readonly lat: number;
  readonly rotDeg: number;
  readonly scale: number;
}

export interface ProjectedLandPaths {
  readonly fillPaths: readonly string[];
  readonly strokePaths: readonly string[];
}

type Vec3 = readonly [number, number, number];

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// Natural Earth projection polynomial coefficients (Patterson, 2011)
// Horizontal width factor normalized so = 1.0 at the equator (φ = 0)
const NE_A0 = 0.8707;
const NE_A1 = -0.131979;
const NE_A2 = -0.013791;
const NE_A3 = 0.003971;
const NE_A4 = -0.001529;

// Vertical latitude polynomial coefficients (odd powers 1, 3, 5, 7, 9)
const NE_B0 = 1.007226;
const NE_B1 = 0.015085;
const NE_B2 = -0.044475;
const NE_B3 = 0.028874;
const NE_B4 = -0.005916;

function neRawY(phi: number): number {
  const phi2 = phi * phi;
  return phi * (NE_B0 + phi2 * (NE_B1 + phi2 * (NE_B2 + phi2 * (NE_B3 + phi2 * NE_B4))));
}

const NE_MAX_Y = neRawY(Math.PI / 2);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeLng(lng: number): number {
  let out = (((lng + 180) % 360) + 360) % 360 - 180;
  if (out === -180 && lng > 0) out = 180;
  return out;
}

export function shortestLngDelta(fromLng: number, toLng: number): number {
  let delta = ((toLng - fromLng + 540) % 360) - 180;
  if (delta < -180) delta += 360;
  return delta;
}

/**
 * Natural Earth horizontal width factor at latitude `lat` (degrees).
 * Equals 1.0 at 0° equator and tapers smoothly to ~0.52 at ±90° poles.
 */
export function naturalEarthWidthFactor(lat: number): number {
  const phi = clamp(lat, -90, 90) * DEG_TO_RAD;
  const phi2 = phi * phi;
  const phi4 = phi2 * phi2;
  const raw =
    NE_A0 +
    phi2 * (NE_A1 + phi2 * (NE_A2 + phi4 * (NE_A3 + phi2 * NE_A4)));
  return clamp(raw / NE_A0, 0.45, 1.0);
}

/** Maps latitude (+90°N -> 0, 0° -> 180, -90°S -> 360) using the Natural Earth B0..B4 polynomial. */
export function toSvgY(lat: number): number {
  const clampedLat = clamp(lat, -90, 90);
  if (clampedLat >= 90) return 0;
  if (clampedLat <= -90) return MAP_HEIGHT;
  if (clampedLat === 0) return MAP_HEIGHT / 2;
  const norm = clamp(neRawY(clampedLat * DEG_TO_RAD) / NE_MAX_Y, -1, 1);
  return Number(((0.5 - 0.5 * norm) * MAP_HEIGHT).toFixed(1));
}

/** Inverse of `toSvgY`: maps SVG y in [0..360] back to latitude in [-90..90] degrees. */
export function svgYToLat(y: number): number {
  const targetY = clamp(y, 0, MAP_HEIGHT);
  let lo = -90;
  let hi = 90;
  // toSvgY decreases monotonically as latitude increases from -90° to +90°
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) / 2;
    if (toSvgY(mid) > targetY) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Number(((lo + hi) / 2).toFixed(2));
}

export interface AtlasViewBox {
  readonly viewX: number;
  readonly viewY: number;
  readonly viewW: number;
  readonly viewH: number;
  readonly cx: number;
  readonly cy: number;
}

export function clampAtlasCenter(
  centerX: number,
  centerY: number,
  viewW: number,
  viewH: number,
): { cx: number; cy: number } {
  const safeW = Number.isFinite(viewW) && viewW > 0 ? Math.min(MAP_WIDTH, viewW) : MAP_WIDTH;
  const safeH = Number.isFinite(viewH) && viewH > 0 ? Math.min(MAP_HEIGHT, viewH) : MAP_HEIGHT;
  const safeCx = Number.isFinite(centerX) ? centerX : MAP_WIDTH / 2;
  const safeCy = Number.isFinite(centerY) ? centerY : MAP_HEIGHT / 2;
  const halfW = safeW / 2;
  const halfH = safeH / 2;
  return {
    cx: Math.max(halfW, Math.min(MAP_WIDTH - halfW, safeCx)),
    cy: Math.max(halfH, Math.min(MAP_HEIGHT - halfH, safeCy)),
  };
}

/**
 * Computes a distortion-free SVG viewBox fitted to `containerAspect`.
 * On portrait mobile fullscreen viewports (aspect < 2), zooming expands the visible
 * vertical span up to full map height instead of letterboxing into a narrow 2:1 strip.
 */
export function computeAtlasViewBox(
  zoom: number,
  center: { readonly cx: number; readonly cy: number },
  containerAspect = MAP_WIDTH / MAP_HEIGHT,
): AtlasViewBox {
  const safeZoom = Number.isFinite(zoom) && zoom >= 1 ? zoom : 1;
  const worldAspect = MAP_WIDTH / MAP_HEIGHT;
  const aspect =
    Number.isFinite(containerAspect) && containerAspect > 0.1
      ? clamp(containerAspect, 0.25, 5)
      : worldAspect;

  let viewW: number;
  let viewH: number;
  if (aspect < worldAspect) {
    viewW = MAP_WIDTH / safeZoom;
    viewH = Math.min(MAP_HEIGHT, viewW / aspect);
  } else {
    viewH = MAP_HEIGHT / safeZoom;
    viewW = Math.min(MAP_WIDTH, viewH * aspect);
  }

  const clamped = clampAtlasCenter(center.cx, center.cy, viewW, viewH);
  return {
    viewX: clamped.cx - viewW / 2,
    viewY: clamped.cy - viewH / 2,
    viewW,
    viewH,
    cx: clamped.cx,
    cy: clamped.cy,
  };
}

/** Maps longitude and latitude onto the Natural Earth globe horizontal axis [0..720]. */
export function toSvgX(lng: number, lat = 0): number {
  const normLng = normalizeLng(lng);
  const w = naturalEarthWidthFactor(lat);
  const x = MAP_WIDTH / 2 + (normLng / 180) * (MAP_WIDTH / 2) * w;
  return Number(x.toFixed(1));
}

/** Projects `(lng, lat)` in degrees to SVG `[x, y]` in Natural Earth coordinates. */
export function projectGeoToSvg(lng: number, lat: number): [number, number] {
  return [toSvgX(lng, lat), toSvgY(lat)];
}

/**
 * Builds the outer rounded Natural Earth globe outline SVG path.
 * Uses unnormalized ±180° limb edges so left/right borders stay closed cleanly.
 */
export function buildGlobeOutlinePath(stepDeg = 3): string {
  const halfW = MAP_WIDTH / 2;
  const pts: string[] = [];

  // Right limb (+180° from +90°N down to -90°S)
  for (let lat = 90; lat >= -90; lat -= stepDeg) {
    const x = Number((halfW + halfW * naturalEarthWidthFactor(lat)).toFixed(1));
    const y = toSvgY(lat);
    pts.push(`${lat === 90 ? 'M' : 'L'}${x},${y}`);
  }
  // Left limb (-180° from -90°S up to +90°N)
  for (let lat = -90; lat <= 90; lat += stepDeg) {
    const x = Number((halfW - halfW * naturalEarthWidthFactor(lat)).toFixed(1));
    const y = toSvgY(lat);
    pts.push(`L${x},${y}`);
  }
  return `${pts.join(' ')} Z`;
}

// ----------------------------------------------------------------------------
// 3D Unit Sphere Vector Helpers & Rodrigues Rigid Plate Transforms
// ----------------------------------------------------------------------------

function lngLatToVec3(lng: number, lat: number): Vec3 {
  const lam = lng * DEG_TO_RAD;
  const phi = clamp(lat, -90, 90) * DEG_TO_RAD;
  const cosPhi = Math.cos(phi);
  return [cosPhi * Math.cos(lam), cosPhi * Math.sin(lam), Math.sin(phi)];
}

function vec3ToLngLat(v: Vec3): [number, number] {
  const x = v[0];
  const y = v[1];
  const z = clamp(v[2], -1, 1);
  const lat = Math.asin(z) * RAD_TO_DEG;
  const lng = Math.atan2(y, x) * RAD_TO_DEG;
  return [normalizeLng(lng), clamp(lat, -89.8, 89.8)];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [1, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function rotateAroundAxis(v: Vec3, axis: Vec3, angleRad: number): Vec3 {
  if (Math.abs(angleRad) < 1e-9) return v;
  const k = normalizeVec3(axis);
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const kCrossV = cross(k, v);
  const kDotV = dot(k, v);
  return normalizeVec3([
    v[0] * cosA + kCrossV[0] * sinA + k[0] * kDotV * (1 - cosA),
    v[1] * cosA + kCrossV[1] * sinA + k[1] * kDotV * (1 - cosA),
    v[2] * cosA + kCrossV[2] * sinA + k[2] * kDotV * (1 - cosA),
  ]);
}

function scaleFromAnchor(v: Vec3, anchor: Vec3, scale: number): Vec3 {
  if (Math.abs(scale - 1) < 1e-6) return v;
  const d = clamp(dot(anchor, v), -1, 1);
  const theta = Math.acos(d);
  if (theta < 1e-6) return v;
  const tangentRaw: Vec3 = [
    v[0] - anchor[0] * d,
    v[1] - anchor[1] * d,
    v[2] - anchor[2] * d,
  ];
  const tangent = normalizeVec3(tangentRaw);
  const scaledTheta = clamp(theta * scale, 0, Math.PI * 0.96);
  const cosT = Math.cos(scaledTheta);
  const sinT = Math.sin(scaledTheta);
  return normalizeVec3([
    anchor[0] * cosT + tangent[0] * sinT,
    anchor[1] * cosT + tangent[1] * sinT,
    anchor[2] * cosT + tangent[2] * sinT,
  ]);
}

function subdivideSphericalRing(ring: readonly [number, number][], maxArcDeg = 8): [number, number][] {
  if (ring.length < 3) return [...ring];
  const out: [number, number][] = [];
  const maxArcRad = maxArcDeg * DEG_TO_RAD;

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    out.push(a);

    const va = lngLatToVec3(a[0], a[1]);
    const vb = lngLatToVec3(b[0], b[1]);
    const angle = Math.acos(clamp(dot(va, vb), -1, 1));
    if (angle > maxArcRad) {
      const steps = Math.ceil(angle / maxArcRad);
      const sinAngle = Math.sin(angle);
      if (sinAngle > 1e-6) {
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const wa = Math.sin((1 - t) * angle) / sinAngle;
          const wb = Math.sin(t * angle) / sinAngle;
          const interp: Vec3 = normalizeVec3([
            va[0] * wa + vb[0] * wb,
            va[1] * wa + vb[1] * wb,
            va[2] * wa + vb[2] * wb,
          ]);
          out.push(vec3ToLngLat(interp));
        }
      }
    }
  }
  return out;
}

export function makeCoordLookupKey(lng: number, lat: number): string {
  return `${Number(normalizeLng(lng).toFixed(2))},${Number(clamp(lat, -90, 90).toFixed(2))}`;
}

/**
 * Rigidly transforms a single `[lng, lat]` point across the 3D unit sphere
 * from `(anchorLng, anchorLat)` to `pose`, matching the exact Rodrigues rotation
 * and spherical scaling applied to plate polygons.
 */
export function transformPointSpherical(
  lng: number,
  lat: number,
  anchorLng: number,
  anchorLat: number,
  pose: SphericalPose,
): [number, number] {
  const anchorVec = lngLatToVec3(anchorLng, anchorLat);
  const targetVec = lngLatToVec3(pose.lng, pose.lat);
  const rotRad = -pose.rotDeg * DEG_TO_RAD;

  const moveDot = clamp(dot(anchorVec, targetVec), -1, 1);
  const moveAngle = Math.acos(moveDot);
  const moveAxisRaw = cross(anchorVec, targetVec);
  const moveAxisLen = Math.hypot(moveAxisRaw[0], moveAxisRaw[1], moveAxisRaw[2]);

  let v = lngLatToVec3(lng, lat);
  if (Math.abs(pose.scale - 1) > 1e-6) {
    v = scaleFromAnchor(v, anchorVec, pose.scale);
  }
  if (Math.abs(rotRad) > 1e-6) {
    v = rotateAroundAxis(v, anchorVec, rotRad);
  }
  if (moveAngle > 1e-6 && moveAxisLen > 1e-6) {
    v = rotateAroundAxis(v, moveAxisRaw, moveAngle);
  } else if (moveAngle > Math.PI - 1e-5) {
    // Antipodal fallback: rotate 180° around any orthogonal axis
    const ortho: Vec3 = Math.abs(anchorVec[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    v = rotateAroundAxis(v, cross(anchorVec, ortho), Math.PI);
  }
  return vec3ToLngLat(v);
}

/**
 * Rigidly transforms a polygon's `[lng, lat]` coordinates across the 3D unit sphere
 * from `(anchorLng, anchorLat)` to `pose`, scaling spherically if `pose.scale !== 1`,
 * rotating locally around the plate anchor by `pose.rotDeg` (counter-clockwise on map
 * matching prior convention), and moving along the shortest great-circle rotation.
 * Subdivides long edges (> 8°) so curved Natural Earth meridians project cleanly.
 */
export function transformPlatePolygonSpherical(
  coords: readonly (readonly [number, number])[],
  anchorLng: number,
  anchorLat: number,
  pose: SphericalPose,
): [number, number][] {
  if (coords.length < 3) return [];

  const transformed: [number, number][] = coords.map(([lng, lat]) =>
    transformPointSpherical(lng, lat, anchorLng, anchorLat, pose),
  );

  return subdivideSphericalRing(transformed, 8);
}

/**
 * Interpolates the latitude where a great-circle/linear edge crossing ±180° hits the antimeridian.
 */
export function interpolateDatelineCrossingLat(
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const [lngA, latA] = a;
  const [lngB, latB] = b;
  const dLng = shortestLngDelta(lngA, lngB);
  if (Math.abs(dLng) < 1e-6) return (latA + latB) / 2;
  const distToEdge = lngA >= 0 ? 180 - lngA : -180 - lngA;
  const t = clamp(distToEdge / dLng, 0, 1);
  return clamp(latA + (latB - latA) * t, -89.8, 89.8);
}

function buildLimbEdgePoints(
  edgeLng: 180 | -180,
  fromLat: number,
  toLat: number,
  stepDeg = 4,
): string[] {
  const halfW = MAP_WIDTH / 2;
  const sign = edgeLng > 0 ? 1 : -1;
  const out: string[] = [];
  const dir = toLat >= fromLat ? 1 : -1;
  let lat = fromLat;
  while ((dir > 0 && lat < toLat) || (dir < 0 && lat > toLat)) {
    const x = Number((halfW + sign * halfW * naturalEarthWidthFactor(lat)).toFixed(1));
    out.push(`L${x},${toSvgY(lat)}`);
    lat += dir * stepDeg;
  }
  const endX = Number((halfW + sign * halfW * naturalEarthWidthFactor(toLat)).toFixed(1));
  out.push(`L${endX},${toSvgY(toLat)}`);
  return out;
}

function unnormalizedEdgeX(edgeLng: 180 | -180, lat: number): number {
  const halfW = MAP_WIDTH / 2;
  const sign = edgeLng > 0 ? 1 : -1;
  return Number((halfW + sign * halfW * naturalEarthWidthFactor(lat)).toFixed(1));
}

/**
 * Splits geographic rings across the ±180° antimeridian and cleanly stitches
 * polar-enclosing rings (such as Antarctica) down the curved Natural Earth limb
 * to `±90°` so filled land polygons never tear or stretch horizontally across the map.
 */
export function buildProjectedLandPaths(ring: readonly [number, number][]): ProjectedLandPaths {
  if (ring.length < 3) return { fillPaths: [], strokePaths: [] };

  let totalLngWinding = 0;
  let latSum = 0;
  let hasDatelineCrossing = false;

  for (let i = 0; i < ring.length; i++) {
    const curr = ring[i]!;
    const next = ring[(i + 1) % ring.length]!;
    latSum += curr[1];
    totalLngWinding += shortestLngDelta(curr[0], next[0]);
    if (Math.abs(next[0] - curr[0]) > 180) {
      hasDatelineCrossing = true;
    }
  }

  const avgLat = latSum / ring.length;
  const isPolarCap = Math.abs(totalLngWinding) > 270 && Math.abs(avgLat) >= 50;

  if (!hasDatelineCrossing && !isPolarCap) {
    const segs = ring.map(([lng, lat], idx) => {
      const [x, y] = projectGeoToSvg(lng, lat);
      return `${idx === 0 ? 'M' : 'L'}${x},${y}`;
    });
    const d = `${segs.join(' ')} Z`;
    return { fillPaths: [d], strokePaths: [d] };
  }

  // Split closed ring into continuous longitude chunks with explicit ±180° edge vertices
  interface LimbPoint {
    readonly x: number;
    readonly y: number;
    readonly lat: number;
    readonly edgeLng: 180 | -180 | null;
  }

  const chunks: LimbPoint[][] = [];
  let current: LimbPoint[] = [];

  for (let i = 0; i < ring.length; i++) {
    const curr = ring[i]!;
    const next = ring[(i + 1) % ring.length]!;
    current.push({
      x: toSvgX(curr[0], curr[1]),
      y: toSvgY(curr[1]),
      lat: curr[1],
      edgeLng: null,
    });

    if (Math.abs(next[0] - curr[0]) > 180) {
      const crossLat = interpolateDatelineCrossingLat(curr, next);
      const exitEdge: 180 | -180 = curr[0] >= 0 ? 180 : -180;
      const enterEdge: 180 | -180 = exitEdge === 180 ? -180 : 180;

      current.push({
        x: unnormalizedEdgeX(exitEdge, crossLat),
        y: toSvgY(crossLat),
        lat: crossLat,
        edgeLng: exitEdge,
      });
      chunks.push(current);
      current = [
        {
          x: unnormalizedEdgeX(enterEdge, crossLat),
          y: toSvgY(crossLat),
          lat: crossLat,
          edgeLng: enterEdge,
        },
      ];
    }
  }

  if (current.length > 0) {
    if (chunks.length > 0) {
      chunks[0] = [...current, ...chunks[0]!];
    } else {
      chunks.push(current);
    }
  }

  const fillPaths: string[] = [];
  const strokePaths: string[] = [];

  if (isPolarCap) {
    const poleLat = avgLat < 0 ? -90 : 90;
    const poleY = toSvgY(poleLat);

    for (const chunk of chunks) {
      if (chunk.length < 2) continue;
      const strokeSegs = chunk.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x},${p.y}`);
      strokePaths.push(strokeSegs.join(' '));

      const fillSegs = [...strokeSegs];
      const first = chunk[0]!;
      const last = chunk[chunk.length - 1]!;
      if (last.edgeLng !== null && first.edgeLng !== null && last.edgeLng === first.edgeLng) {
        fillSegs.push(...buildLimbEdgePoints(last.edgeLng, last.lat, first.lat), 'Z');
      } else {
        if (last.edgeLng !== null) {
          fillSegs.push(...buildLimbEdgePoints(last.edgeLng, last.lat, poleLat));
        } else {
          fillSegs.push(`L${last.x},${poleY}`);
        }
        if (first.edgeLng !== null) {
          fillSegs.push(`L${unnormalizedEdgeX(first.edgeLng, poleLat)},${poleY}`);
          fillSegs.push(...buildLimbEdgePoints(first.edgeLng, poleLat, first.lat));
        } else {
          fillSegs.push(`L${first.x},${poleY}`);
        }
        fillSegs.push('Z');
      }
      fillPaths.push(fillSegs.join(' '));
    }

    // If a polar-enclosing ring didn't physically cross ±180°, still fill to pole cleanly
    if (chunks.length === 1 && !hasDatelineCrossing) {
      const only = chunks[0]!;
      const segs = only.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x},${p.y}`);
      fillPaths.length = 0;
      fillPaths.push(`${segs.join(' ')} Z`);
    }

    return { fillPaths, strokePaths };
  }

  // Non-polar dateline-crossing polygon: close each chunk along the limb it exited/entered
  for (const chunk of chunks) {
    if (chunk.length < 2) continue;
    const strokeSegs = chunk.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x},${p.y}`);
    strokePaths.push(strokeSegs.join(' '));

    if (chunk.length >= 3) {
      const fillSegs = [...strokeSegs];
      const first = chunk[0]!;
      const last = chunk[chunk.length - 1]!;
      if (last.edgeLng !== null && first.edgeLng !== null && last.edgeLng === first.edgeLng) {
        fillSegs.push(...buildLimbEdgePoints(last.edgeLng, last.lat, first.lat));
      }
      fillSegs.push('Z');
      fillPaths.push(fillSegs.join(' '));
    }
  }

  return { fillPaths, strokePaths };
}
