/**
 * Pure Focal-Point Image Zoom & Pan Clamping Geometry
 * Zero DOM/window dependencies (`node --experimental-strip-types` compatible).
 */

export const MIN_IMAGE_ZOOM = 1;
export const MAX_IMAGE_ZOOM = 5;
export const SNAP_RESET_ZOOM_THRESHOLD = 1.03;

export interface ImagePanOffset {
  readonly panX: number;
  readonly panY: number;
}

export interface ImageZoomTransform {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

export interface FocalZoomInput {
  readonly currentZoom: number;
  readonly currentPanX: number;
  readonly currentPanY: number;
  readonly nextZoomRaw: number;
  readonly focalOffsetX: number;
  readonly focalOffsetY: number;
  readonly baseWidth: number;
  readonly baseHeight: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly maxZoom?: number;
}

export function clampImageZoom(
  rawZoom: number,
  maxZoom = MAX_IMAGE_ZOOM,
): number {
  if (!Number.isFinite(rawZoom) || rawZoom <= MIN_IMAGE_ZOOM) {
    return MIN_IMAGE_ZOOM;
  }
  const safeMax = Number.isFinite(maxZoom) && maxZoom > MIN_IMAGE_ZOOM ? maxZoom : MAX_IMAGE_ZOOM;
  const clamped = Math.min(safeMax, rawZoom);
  return Math.round(clamped * 1000) / 1000;
}

export function clampImagePan(
  panX: number,
  panY: number,
  zoom: number,
  baseWidth: number,
  baseHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): ImagePanOffset {
  if (!Number.isFinite(zoom) || zoom <= MIN_IMAGE_ZOOM) {
    return { panX: 0, panY: 0 };
  }

  const safeVpW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 0;
  const safeVpH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 0;
  const safeBaseW = Number.isFinite(baseWidth) && baseWidth > 0 ? baseWidth : safeVpW;
  const safeBaseH = Number.isFinite(baseHeight) && baseHeight > 0 ? baseHeight : safeVpH;

  const maxPanX = Math.max(
    0,
    (safeBaseW * (zoom - 1)) / 2,
    (safeBaseW * zoom - safeVpW) / 2,
  );
  const maxPanY = Math.max(
    0,
    (safeBaseH * (zoom - 1)) / 2,
    (safeBaseH * zoom - safeVpH) / 2,
  );

  const safePanX = Number.isFinite(panX) ? panX : 0;
  const safePanY = Number.isFinite(panY) ? panY : 0;

  return {
    panX: Math.max(-maxPanX, Math.min(maxPanX, Math.round(safePanX * 100) / 100)),
    panY: Math.max(-maxPanY, Math.min(maxPanY, Math.round(safePanY * 100) / 100)),
  };
}

export function computeFocalZoomTransform(input: FocalZoomInput): ImageZoomTransform {
  const nextZoom = clampImageZoom(input.nextZoomRaw, input.maxZoom);
  if (nextZoom <= MIN_IMAGE_ZOOM) {
    return { zoom: MIN_IMAGE_ZOOM, panX: 0, panY: 0 };
  }

  const safeCurrentZoom =
    Number.isFinite(input.currentZoom) && input.currentZoom > 0 ? input.currentZoom : MIN_IMAGE_ZOOM;
  const safeCurrentPanX = Number.isFinite(input.currentPanX) ? input.currentPanX : 0;
  const safeCurrentPanY = Number.isFinite(input.currentPanY) ? input.currentPanY : 0;
  const safeFocalX = Number.isFinite(input.focalOffsetX) ? input.focalOffsetX : 0;
  const safeFocalY = Number.isFinite(input.focalOffsetY) ? input.focalOffsetY : 0;

  const anchorX = (safeFocalX - safeCurrentPanX) / safeCurrentZoom;
  const anchorY = (safeFocalY - safeCurrentPanY) / safeCurrentZoom;

  const rawPanX = safeFocalX - anchorX * nextZoom;
  const rawPanY = safeFocalY - anchorY * nextZoom;

  const { panX, panY } = clampImagePan(
    rawPanX,
    rawPanY,
    nextZoom,
    input.baseWidth,
    input.baseHeight,
    input.viewportWidth,
    input.viewportHeight,
  );

  return { zoom: nextZoom, panX, panY };
}

export interface WheelGestureDecisionInput {
  readonly deltaX: number;
  readonly deltaY: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly currentZoom: number;
}

/**
 * Determines whether a `wheel` event on the lightbox stage should drive image zoom
 * rather than letting horizontal trackpad swipes scroll the carousel track natively.
 */
export function shouldHandleLightboxWheelZoom(
  input: WheelGestureDecisionInput,
): boolean {
  const absX = Number.isFinite(input.deltaX) ? Math.abs(input.deltaX) : 0;
  const absY = Number.isFinite(input.deltaY) ? Math.abs(input.deltaY) : 0;

  // Browser trackpad pinch gestures synthesize wheel events with ctrlKey/metaKey.
  if (input.ctrlKey || input.metaKey) {
    return absY > 0;
  }

  // While zoomed in, capture all wheel events so horizontal delta cannot scroll the track.
  if (Number.isFinite(input.currentZoom) && input.currentZoom > 1.01) {
    return true;
  }

  // At 1x zoom, let horizontal two-finger trackpad swipes scroll the carousel.
  if (absX > absY) {
    return false;
  }

  // Require a deliberate vertical wheel delta so tiny trackpad jitter does not zoom-lock.
  return absY >= 4;
}
