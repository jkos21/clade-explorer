import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
} from 'react';
import type { TaxonGalleryMediaItem, TaxonNode } from '../../domain/contracts.ts';
import {
  clampImagePan,
  clampImageZoom,
  computeFocalZoomTransform,
  MAX_IMAGE_ZOOM,
  MIN_IMAGE_ZOOM,
  SNAP_RESET_ZOOM_THRESHOLD,
  type ImageZoomTransform,
} from '../../domain/imageZoomGeometry.ts';
import { getTaxonDisplayName } from '../../domain/taxonomyDatabase.ts';

export interface TaxonImageLightboxDialogProps {
  taxon: TaxonNode;
  slides: readonly TaxonGalleryMediaItem[];
  initialIndex: number;
  initialZoom?: number;
  onActiveIndexChange?: (index: number) => void;
  onSelectRepresentativeTaxon?: (taxonId: string) => void;
  onDismiss: () => void;
}

const RESET_TRANSFORM: ImageZoomTransform = { zoom: MIN_IMAGE_ZOOM, panX: 0, panY: 0 };

interface LightboxSlideImageProps {
  slide: TaxonGalleryMediaItem;
  alt: string;
  isActive: boolean;
  isNearActive: boolean;
  zoomTransform: ImageZoomTransform;
  isGestureActive: boolean;
  onImgRef: (el: HTMLImageElement | null) => void;
  onDoubleClick: (e: MouseEvent<HTMLImageElement>) => void;
  onStageClick: () => void;
}

function LightboxSlideImage(props: LightboxSlideImageProps): ReactElement {
  const {
    slide,
    alt,
    isActive,
    isNearActive,
    zoomTransform,
    isGestureActive,
    onImgRef,
    onDoubleClick,
    onStageClick,
  } = props;
  const [loadedFullUrl, setLoadedFullUrl] = useState<string | null>(null);
  const [failedFullUrl, setFailedFullUrl] = useState<string | null>(null);

  const candidateFullUrl =
    slide.fullImageUrl && slide.fullImageUrl !== slide.imageUrl
      ? slide.fullImageUrl
      : null;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.Image !== 'function') {
      return;
    }
    if (!isNearActive || !candidateFullUrl) {
      return;
    }
    if (loadedFullUrl === candidateFullUrl || failedFullUrl === candidateFullUrl) {
      return;
    }

    let active = true;
    const preloader = new window.Image();
    preloader.onload = () => {
      if (active) setLoadedFullUrl(candidateFullUrl);
    };
    preloader.onerror = () => {
      if (active) setFailedFullUrl(candidateFullUrl);
    };
    preloader.src = candidateFullUrl;

    return () => {
      active = false;
    };
  }, [isNearActive, candidateFullUrl, loadedFullUrl, failedFullUrl]);

  const isSilhouette = Boolean(
    slide.isSilhouette || slide.imageUrl.startsWith('data:image/svg+xml'),
  );
  const activeSrc =
    candidateFullUrl && loadedFullUrl === candidateFullUrl
      ? candidateFullUrl
      : slide.imageUrl;

  const isZoomed = isActive && zoomTransform.zoom > 1.01;
  const imgStyle = isZoomed
    ? {
        transform: `translate3d(${zoomTransform.panX}px, ${zoomTransform.panY}px, 0) scale(${zoomTransform.zoom})`,
      }
    : undefined;

  return (
    <div
      className={`taxon-lightbox-image-wrap${isZoomed ? ' is-zoomed' : ''}${
        isZoomed && isGestureActive ? ' is-dragging' : ''
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isZoomed) {
          onStageClick();
        }
      }}
    >
      <img
        ref={isActive ? onImgRef : undefined}
        src={activeSrc}
        alt={alt}
        draggable={false}
        className={`taxon-lightbox-img${
          isSilhouette ? ' taxon-lightbox-img--silhouette' : ''
        }${isZoomed ? ' is-zoomed' : ''}${
          isActive && isGestureActive ? ' is-gesture-active' : ''
        }`}
        style={imgStyle}
        decoding="async"
        onDoubleClick={isActive ? onDoubleClick : undefined}
        onError={() => {
          if (candidateFullUrl && activeSrc === candidateFullUrl) {
            setFailedFullUrl(candidateFullUrl);
            setLoadedFullUrl(null);
          }
        }}
      />
    </div>
  );
}

function clampIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(index, length - 1));
}

function formatZoomBadgeLabel(zoom: number): string {
  const rounded = Math.round(zoom * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text}× ↺`;
}

export function TaxonImageLightboxDialog(
  props: TaxonImageLightboxDialogProps,
): ReactElement {
  const {
    taxon,
    slides,
    initialIndex,
    initialZoom = 1,
    onActiveIndexChange,
    onSelectRepresentativeTaxon,
    onDismiss,
  } = props;

  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activeImgElRef = useRef<HTMLImageElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const pendingTargetRef = useRef<number | null>(null);

  const safeInitialIndex = clampIndex(initialIndex, slides.length);
  const safeInitialZoom = clampImageZoom(initialZoom);

  const [activeIndex, setActiveIndex] = useState<number>(safeInitialIndex);
  const [zoomTransform, setZoomTransform] = useState<ImageZoomTransform>(() => ({
    zoom: safeInitialZoom,
    panX: 0,
    panY: 0,
  }));
  const [isGestureActive, setIsGestureActive] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const activeIndexRef = useRef<number>(safeInitialIndex);
  activeIndexRef.current = activeIndex;
  const zoomTransformRef = useRef<ImageZoomTransform>(zoomTransform);
  zoomTransformRef.current = zoomTransform;
  const lastSettledIndexRef = useRef<number>(safeInitialIndex);

  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);

  const panTouchRef = useRef<{
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);

  const tapCandidateRef = useRef<{
    startX: number;
    startY: number;
    hadMultiTouch: boolean;
    travel: number;
  } | null>(null);

  const lastTapRef = useRef<{ ts: number; x: number; y: number } | null>(null);
  const mousePanRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const suppressStageDismissRef = useRef<boolean>(false);

  const activeSlide = slides[activeIndex] ?? slides[0];
  const hasMultipleSlides = slides.length > 1;
  const isZoomed = zoomTransform.zoom > 1.01;
  const isTrackZoomLocked = isZoomed || isGestureActive;
  const taxonDisplayName = getTaxonDisplayName(taxon);

  const handleActiveImgRef = useCallback((el: HTMLImageElement | null): void => {
    activeImgElRef.current = el;
  }, []);

  const getStageMetrics = useCallback(() => {
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect() ?? null;
    const imgEl = activeImgElRef.current;
    const viewportWidth = rect?.width ?? 0;
    const viewportHeight = rect?.height ?? 0;
    const baseWidth = imgEl && imgEl.clientWidth > 0 ? imgEl.clientWidth : viewportWidth;
    const baseHeight = imgEl && imgEl.clientHeight > 0 ? imgEl.clientHeight : viewportHeight;
    const centerX = rect ? rect.left + rect.width / 2 : 0;
    const centerY = rect ? rect.top + rect.height / 2 : 0;
    return { viewportWidth, viewportHeight, baseWidth, baseHeight, centerX, centerY };
  }, []);

  const applyZoomAtClientPoint = useCallback(
    (nextZoomRaw: number, clientX?: number, clientY?: number): void => {
      const m = getStageMetrics();
      const focalOffsetX = clientX !== undefined ? clientX - m.centerX : 0;
      const focalOffsetY = clientY !== undefined ? clientY - m.centerY : 0;
      const current = zoomTransformRef.current;
      const next = computeFocalZoomTransform({
        currentZoom: current.zoom,
        currentPanX: current.panX,
        currentPanY: current.panY,
        nextZoomRaw,
        focalOffsetX,
        focalOffsetY,
        baseWidth: m.baseWidth,
        baseHeight: m.baseHeight,
        viewportWidth: m.viewportWidth,
        viewportHeight: m.viewportHeight,
        maxZoom: MAX_IMAGE_ZOOM,
      });
      zoomTransformRef.current = next;
      setZoomTransform(next);
    },
    [getStageMetrics],
  );

  const resetZoom = useCallback((): void => {
    zoomTransformRef.current = RESET_TRANSFORM;
    setZoomTransform(RESET_TRANSFORM);
    setIsGestureActive(false);
  }, []);

  const commitActiveIndex = useCallback(
    (nextIdx: number, announce: boolean): void => {
      const clamped = clampIndex(nextIdx, slides.length);
      const changed = clamped !== activeIndexRef.current;
      setActiveIndex((prev) => (prev === clamped ? prev : clamped));
      if (changed) {
        resetZoom();
      }
      onActiveIndexChange?.(clamped);
      if (announce && lastSettledIndexRef.current !== clamped) {
        lastSettledIndexRef.current = clamped;
        const slide = slides[clamped];
        const repLabel = slide?.representativeTaxon
          ? ` — Representative: ${slide.representativeTaxon.scientificName}`
          : '';
        setStatusMessage(`Image ${clamped + 1} of ${slides.length}${repLabel}`);
      }
    },
    [onActiveIndexChange, resetZoom, slides],
  );

  // Open native modal dialog + light-dismiss fallback for browsers lacking `closedby`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (typeof dialog.showModal === 'function' && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Ignore in SSR or unsupported DOM
      }
    }

    let pressedOutside = false;
    const isOutside = (e: PointerEvent): boolean => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const handlePointerDown = (e: PointerEvent): void => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent): void => {
      if (pressedOutside && isOutside(e)) {
        onDismiss();
      }
      pressedOutside = false;
    };

    const hasNativeClosedBy =
      typeof HTMLDialogElement !== 'undefined' &&
      'closedBy' in HTMLDialogElement.prototype;

    if (!hasNativeClosedBy) {
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
      if (dialog.open && typeof dialog.close === 'function') {
        dialog.close();
      }
    };
  }, [onDismiss]);

  // Prevent browser viewport pinch-zoom everywhere inside the dialog (iOS Safari + Android + trackpad)
  useEffect(() => {
    const dialog = dialogRef.current;
    const stage = stageRef.current;
    if (!dialog || !stage) return;

    const preventWebkitGesture = (e: Event): void => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    const handleTouchStart = (e: TouchEvent): void => {
      if (e.touches.length === 1) {
        suppressStageDismissRef.current = false;
        const t = e.touches[0]!;
        tapCandidateRef.current = {
          startX: t.clientX,
          startY: t.clientY,
          hadMultiTouch: false,
          travel: 0,
        };
        if (zoomTransformRef.current.zoom > 1.01) {
          panTouchRef.current = {
            startX: t.clientX,
            startY: t.clientY,
            startPanX: zoomTransformRef.current.panX,
            startPanY: zoomTransformRef.current.panY,
          };
          setIsGestureActive(true);
        }
      } else if (e.touches.length >= 2) {
        if (e.cancelable) {
          e.preventDefault();
        }
        suppressStageDismissRef.current = true;
        if (tapCandidateRef.current) {
          tapCandidateRef.current.hadMultiTouch = true;
        }
        panTouchRef.current = null;
        const t0 = e.touches[0]!;
        const t1 = e.touches[1]!;
        const startDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        if (startDist > 4) {
          const cur = zoomTransformRef.current;
          pinchRef.current = {
            startDist,
            startZoom: cur.zoom,
            startPanX: cur.panX,
            startPanY: cur.panY,
            startMidX: (t0.clientX + t1.clientX) / 2,
            startMidY: (t0.clientY + t1.clientY) / 2,
          };
          setIsGestureActive(true);
        }
      }
    };

    const handleTouchMove = (e: TouchEvent): void => {
      if (e.touches.length >= 2) {
        if (e.cancelable) {
          e.preventDefault();
        }
        const pinch = pinchRef.current;
        if (!pinch) return;
        const t0 = e.touches[0]!;
        const t1 = e.touches[1]!;
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        if (dist <= 4 || pinch.startDist <= 4) return;

        const m = getStageMetrics();
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const startFocalX = pinch.startMidX - m.centerX;
        const startFocalY = pinch.startMidY - m.centerY;
        const anchorX = (startFocalX - pinch.startPanX) / pinch.startZoom;
        const anchorY = (startFocalY - pinch.startPanY) / pinch.startZoom;

        const nextZoom = clampImageZoom(
          pinch.startZoom * (dist / pinch.startDist),
          MAX_IMAGE_ZOOM,
        );
        if (nextZoom <= MIN_IMAGE_ZOOM) {
          zoomTransformRef.current = RESET_TRANSFORM;
          setZoomTransform(RESET_TRANSFORM);
          return;
        }

        const rawPanX = (midX - m.centerX) - anchorX * nextZoom;
        const rawPanY = (midY - m.centerY) - anchorY * nextZoom;
        const { panX, panY } = clampImagePan(
          rawPanX,
          rawPanY,
          nextZoom,
          m.baseWidth,
          m.baseHeight,
          m.viewportWidth,
          m.viewportHeight,
        );
        const next: ImageZoomTransform = { zoom: nextZoom, panX, panY };
        zoomTransformRef.current = next;
        setZoomTransform(next);
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0]!;
        if (tapCandidateRef.current) {
          const dist = Math.hypot(
            t.clientX - tapCandidateRef.current.startX,
            t.clientY - tapCandidateRef.current.startY,
          );
          tapCandidateRef.current.travel = Math.max(tapCandidateRef.current.travel, dist);
        }

        const pan = panTouchRef.current;
        const curZoom = zoomTransformRef.current.zoom;
        if (pan && curZoom > 1.01) {
          if (e.cancelable) {
            e.preventDefault();
          }
          const dx = t.clientX - pan.startX;
          const dy = t.clientY - pan.startY;
          if (Math.hypot(dx, dy) > 6) {
            suppressStageDismissRef.current = true;
          }
          const m = getStageMetrics();
          const { panX, panY } = clampImagePan(
            pan.startPanX + dx,
            pan.startPanY + dy,
            curZoom,
            m.baseWidth,
            m.baseHeight,
            m.viewportWidth,
            m.viewportHeight,
          );
          const next: ImageZoomTransform = { zoom: curZoom, panX, panY };
          zoomTransformRef.current = next;
          setZoomTransform(next);
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent): void => {
      if (e.touches.length >= 2) {
        return;
      }

      if (e.touches.length === 1) {
        pinchRef.current = null;
        if (zoomTransformRef.current.zoom > 1.01) {
          const rem = e.touches[0]!;
          panTouchRef.current = {
            startX: rem.clientX,
            startY: rem.clientY,
            startPanX: zoomTransformRef.current.panX,
            startPanY: zoomTransformRef.current.panY,
          };
          setIsGestureActive(true);
        }
        return;
      }

      // All fingers lifted
      pinchRef.current = null;
      panTouchRef.current = null;
      setIsGestureActive(false);

      if (
        e.type === 'touchend' &&
        tapCandidateRef.current &&
        !tapCandidateRef.current.hadMultiTouch &&
        tapCandidateRef.current.travel < 10
      ) {
        const now = Date.now();
        const prev = lastTapRef.current;
        const tap = tapCandidateRef.current;
        if (
          prev &&
          now - prev.ts < 280 &&
          Math.hypot(tap.startX - prev.x, tap.startY - prev.y) < 24
        ) {
          lastTapRef.current = null;
          suppressStageDismissRef.current = true;
          const targetZoom = zoomTransformRef.current.zoom < 1.8 ? 2.5 : 1;
          applyZoomAtClientPoint(targetZoom, tap.startX, tap.startY);
        } else {
          lastTapRef.current = { ts: now, x: tap.startX, y: tap.startY };
        }
      }
      tapCandidateRef.current = null;

      if (zoomTransformRef.current.zoom < SNAP_RESET_ZOOM_THRESHOLD) {
        zoomTransformRef.current = RESET_TRANSFORM;
        setZoomTransform(RESET_TRANSFORM);
      }
    };

    const handleWheel = (e: WheelEvent): void => {
      if (e.cancelable) {
        e.preventDefault();
      }
      const factor = Math.exp(-e.deltaY * 0.0035);
      const rawNext = zoomTransformRef.current.zoom * factor;
      const target = rawNext < 1.02 ? 1 : rawNext;
      applyZoomAtClientPoint(target, e.clientX, e.clientY);
    };

    dialog.addEventListener('gesturestart', preventWebkitGesture, { passive: false });
    dialog.addEventListener('gesturechange', preventWebkitGesture, { passive: false });
    stage.addEventListener('touchstart', handleTouchStart, { passive: false });
    stage.addEventListener('touchmove', handleTouchMove, { passive: false });
    stage.addEventListener('touchend', handleTouchEnd, { passive: false });
    stage.addEventListener('touchcancel', handleTouchEnd, { passive: false });
    stage.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      dialog.removeEventListener('gesturestart', preventWebkitGesture);
      dialog.removeEventListener('gesturechange', preventWebkitGesture);
      stage.removeEventListener('touchstart', handleTouchStart);
      stage.removeEventListener('touchmove', handleTouchMove);
      stage.removeEventListener('touchend', handleTouchEnd);
      stage.removeEventListener('touchcancel', handleTouchEnd);
      stage.removeEventListener('wheel', handleWheel);
    };
  }, [applyZoomAtClientPoint, getStageMetrics]);

  // Position scroll-snap track to `initialIndex` immediately on mount
  useEffect(() => {
    const track = trackRef.current;
    if (!track || safeInitialIndex === 0) return;
    const width = track.clientWidth;
    if (width > 0) {
      track.scrollTo({ left: safeInitialIndex * width, behavior: 'auto' });
    }
  }, [safeInitialIndex]);

  // Manage focus handoff when a boundary button becomes disabled
  useEffect(() => {
    if (!hasMultipleSlides || typeof document === 'undefined') return;
    if (activeIndex === 0 && document.activeElement === prevBtnRef.current) {
      nextBtnRef.current?.focus();
    } else if (
      activeIndex === slides.length - 1 &&
      document.activeElement === nextBtnRef.current
    ) {
      prevBtnRef.current?.focus();
    }
  }, [activeIndex, hasMultipleSlides, slides.length]);

  const computeNearestSlideIndex = useCallback((): number => {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return activeIndexRef.current;
    return clampIndex(Math.round(track.scrollLeft / track.clientWidth), slides.length);
  }, [slides.length]);

  const scrollToSlide = useCallback(
    (targetIdx: number): void => {
      const clamped = clampIndex(targetIdx, slides.length);
      pendingTargetRef.current = clamped;
      commitActiveIndex(clamped, false);

      const track = trackRef.current;
      if (!track || track.clientWidth <= 0) {
        pendingTargetRef.current = null;
        return;
      }
      const targetLeft = clamped * track.clientWidth;
      if (Math.abs(track.scrollLeft - targetLeft) < 2) {
        pendingTargetRef.current = null;
        return;
      }
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      track.scrollTo({
        left: targetLeft,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    },
    [commitActiveIndex, slides.length],
  );

  // Sync scroll-snap events (`scrollend` with debounced `scroll` fallback)
  useEffect(() => {
    const track = trackRef.current;
    if (!track || !hasMultipleSlides) return;

    const handleSettled = (): void => {
      if (zoomTransformRef.current.zoom > 1.01) return;
      const settledIdx = computeNearestSlideIndex();
      pendingTargetRef.current = null;
      commitActiveIndex(settledIdx, true);
    };

    const hasScrollEnd = 'onscrollend' in track;

    const handleScroll = (): void => {
      if (zoomTransformRef.current.zoom > 1.01) return;
      if (pendingTargetRef.current !== null) {
        if (!hasScrollEnd) {
          if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
          settleTimerRef.current = window.setTimeout(handleSettled, 140);
        }
        return;
      }

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          const nearest = computeNearestSlideIndex();
          setActiveIndex((prev) => (prev === nearest ? prev : nearest));
        });
      }

      if (!hasScrollEnd) {
        if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = window.setTimeout(handleSettled, 140);
      }
    };

    track.addEventListener('scroll', handleScroll, { passive: true });
    if (hasScrollEnd) {
      track.addEventListener('scrollend', handleSettled);
    }

    return () => {
      track.removeEventListener('scroll', handleScroll);
      if (hasScrollEnd) {
        track.removeEventListener('scrollend', handleSettled);
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, [commitActiveIndex, computeNearestSlideIndex, hasMultipleSlides]);

  // Desktop mouse drag panning when zoomed
  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    suppressStageDismissRef.current = false;
    if (zoomTransformRef.current.zoom <= 1.01) return;
    mousePanRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: zoomTransformRef.current.panX,
      startPanY: zoomTransformRef.current.panY,
    };
    setIsGestureActive(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors
    }
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const pan = mousePanRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    const dx = e.clientX - pan.startX;
    const dy = e.clientY - pan.startY;
    if (Math.hypot(dx, dy) > 4) {
      suppressStageDismissRef.current = true;
    }
    const m = getStageMetrics();
    const curZoom = zoomTransformRef.current.zoom;
    const { panX, panY } = clampImagePan(
      pan.startPanX + dx,
      pan.startPanY + dy,
      curZoom,
      m.baseWidth,
      m.baseHeight,
      m.viewportWidth,
      m.viewportHeight,
    );
    const next: ImageZoomTransform = { zoom: curZoom, panX, panY };
    zoomTransformRef.current = next;
    setZoomTransform(next);
  };

  const handleStagePointerUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (mousePanRef.current && mousePanRef.current.pointerId === e.pointerId) {
      mousePanRef.current = null;
      setIsGestureActive(false);
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore capture release errors
      }
    }
  };

  const handleImageDoubleClick = (e: MouseEvent<HTMLImageElement>): void => {
    const targetZoom = zoomTransformRef.current.zoom < 1.8 ? 2.5 : 1;
    applyZoomAtClientPoint(targetZoom, e.clientX, e.clientY);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>): void => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }
    if (event.key === 'ArrowLeft' && hasMultipleSlides && activeIndex > 0) {
      event.preventDefault();
      scrollToSlide(activeIndex - 1);
    } else if (
      event.key === 'ArrowRight' &&
      hasMultipleSlides &&
      activeIndex < slides.length - 1
    ) {
      event.preventDefault();
      scrollToSlide(activeIndex + 1);
    } else if (event.key === 'z' || event.key === 'Z') {
      event.preventDefault();
      if (zoomTransformRef.current.zoom > 1.01) {
        resetZoom();
      } else {
        applyZoomAtClientPoint(2);
      }
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      applyZoomAtClientPoint(zoomTransformRef.current.zoom * 1.4);
    } else if (event.key === '-') {
      event.preventDefault();
      const next = zoomTransformRef.current.zoom / 1.4;
      applyZoomAtClientPoint(next < 1.05 ? 1 : next);
    } else if (event.key === '0') {
      event.preventDefault();
      resetZoom();
    }
  };

  if (!activeSlide) {
    return <dialog ref={dialogRef} className="taxon-lightbox-dialog" />;
  }

  const representative = activeSlide.representativeTaxon;
  const repDisplayName = representative?.commonName?.trim()
    ? `${representative.commonName.trim()} (${representative.scientificName})`
    : representative?.scientificName ?? '';

  return (
    <dialog
      ref={dialogRef}
      className="taxon-lightbox-dialog"
      data-testid="taxon_image_lightbox_dialog"
      data-gesture-ignore-pull="true"
      aria-labelledby={headingId}
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      onKeyDown={handleKeyDown}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="taxon-lightbox-shell">
        <header className="taxon-lightbox-header">
          <div className="taxon-lightbox-title-group">
            <h1 id={headingId} className="taxon-lightbox-title">
              {taxonDisplayName}
            </h1>
            <div className="taxon-lightbox-meta-row">
              <span
                className="taxon-lightbox-counter"
                data-testid="lightbox_slide_counter"
              >
                {activeIndex + 1} / {slides.length}
              </span>
              {representative ? (
                <span className="taxon-lightbox-rep-pill">
                  <span>Rep: {repDisplayName}</span>
                  {representative.id && onSelectRepresentativeTaxon ? (
                    <button
                      type="button"
                      className="taxon-lightbox-rep-link"
                      data-testid="lightbox_explore_representative_button"
                      onClick={() => {
                        onDismiss();
                        onSelectRepresentativeTaxon(representative.id!);
                      }}
                    >
                      Explore →
                    </button>
                  ) : null}
                </span>
              ) : null}
            </div>
          </div>

          <div className="taxon-lightbox-header-actions">
            <button
              type="button"
              className={`taxon-lightbox-icon-btn${isZoomed ? ' is-active' : ''}`}
              data-testid="lightbox_zoom_toggle_button"
              aria-pressed={isZoomed}
              aria-label={isZoomed ? 'Reset image zoom to 1x' : 'Zoom image to 2x'}
              onClick={() => {
                if (isZoomed) {
                  resetZoom();
                } else {
                  applyZoomAtClientPoint(2);
                }
              }}
            >
              <span>{isZoomed ? formatZoomBadgeLabel(zoomTransform.zoom) : '2×'}</span>
            </button>

            <button
              type="button"
              className="taxon-lightbox-icon-btn taxon-lightbox-close-btn"
              data-testid="close_lightbox_button"
              aria-label="Close full-screen image viewer"
              autoFocus
              onClick={onDismiss}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </header>

        <div
          ref={stageRef}
          className="taxon-lightbox-stage"
          role={hasMultipleSlides ? 'region' : undefined}
          aria-roledescription={hasMultipleSlides ? 'carousel' : undefined}
          aria-label={
            hasMultipleSlides ? `${taxonDisplayName} full-screen gallery` : undefined
          }
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
        >
          {hasMultipleSlides && !isZoomed ? (
            <div className="taxon-lightbox-nav-layer">
              <button
                ref={prevBtnRef}
                type="button"
                className="taxon-lightbox-nav-btn taxon-lightbox-nav-btn--prev"
                data-testid="lightbox_prev_button"
                aria-label="Previous image"
                disabled={activeIndex === 0}
                onClick={() => scrollToSlide(activeIndex - 1)}
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>

              <button
                ref={nextBtnRef}
                type="button"
                className="taxon-lightbox-nav-btn taxon-lightbox-nav-btn--next"
                data-testid="lightbox_next_button"
                aria-label="Next image"
                disabled={activeIndex === slides.length - 1}
                onClick={() => scrollToSlide(activeIndex + 1)}
              >
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>
          ) : null}

          <div
            ref={trackRef}
            className={`taxon-lightbox-track${isTrackZoomLocked ? ' is-zoom-locked' : ''}`}
            tabIndex={0}
            role="group"
            aria-label="Full-screen images"
            data-gesture-ignore-pull="true"
          >
            {slides.map((slide, idx) => {
              const isActive = idx === activeIndex;
              const isNearActive = Math.abs(idx - activeIndex) <= 1;
              const slideAlt = slide.representativeTaxon
                ? `Representative image of ${slide.representativeTaxon.scientificName} for ${taxonDisplayName}`
                : slide.caption
                  ? `${taxonDisplayName}: ${slide.caption}`
                  : `Image ${idx + 1} of ${taxonDisplayName}`;

              return (
                <div
                  key={slide.id}
                  className="taxon-lightbox-slide"
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${idx + 1} of ${slides.length}`}
                >
                  <LightboxSlideImage
                    slide={slide}
                    alt={slideAlt}
                    isActive={isActive}
                    isNearActive={isNearActive}
                    zoomTransform={isActive ? zoomTransform : RESET_TRANSFORM}
                    isGestureActive={isActive && isGestureActive}
                    onImgRef={handleActiveImgRef}
                    onDoubleClick={handleImageDoubleClick}
                    onStageClick={() => {
                      if (!suppressStageDismissRef.current && zoomTransformRef.current.zoom <= 1.01) {
                        onDismiss();
                      }
                    }}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <p className="visually-hidden" role="status" aria-live="polite">
          {statusMessage}
        </p>

        <footer className="taxon-lightbox-footer">
          {hasMultipleSlides ? (
            <nav
              className="taxon-lightbox-markers"
              aria-label="Choose full-screen image"
            >
              {slides.map((slide, idx) => {
                const isCurrent = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    className={`gallery-dot-btn${isCurrent ? ' is-active' : ''}`}
                    aria-label={`Go to image ${idx + 1} of ${slides.length}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => scrollToSlide(idx)}
                  >
                    <span className="gallery-dot-shape" aria-hidden="true" />
                  </button>
                );
              })}
            </nav>
          ) : null}

          <div className="taxon-lightbox-caption-bar">
            {activeSlide.caption ? (
              <p className="taxon-lightbox-caption">{activeSlide.caption}</p>
            ) : null}
            <div className="taxon-lightbox-attribution">
              <span className="species-image-license-tag">
                {activeSlide.license}
              </span>
              <span className="taxon-lightbox-credit">
                {activeSlide.attribution}
              </span>
              {activeSlide.sourcePageUrl ? (
                <a
                  href={activeSlide.sourcePageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="taxon-lightbox-source-link"
                >
                  Source ↗
                </a>
              ) : null}
            </div>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
