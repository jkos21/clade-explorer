import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type ReactElement,
} from 'react';
import type { TaxonGalleryMediaItem, TaxonNode } from '../../domain/contracts.ts';
import { getTaxonDisplayName } from '../../domain/taxonomyDatabase.ts';
import {
  fetchTaxonGallery,
  getImmediateTaxonGallery,
} from '../../services/taxonGalleryService.ts';
import { getImmediateTaxonMedia } from '../../services/thumbnailService.ts';
import { TaxonImageLightboxDialog } from '../modals/TaxonImageLightboxDialog.tsx';

export interface SpotlightMediaGalleryProps {
  taxon: TaxonNode;
  onSelectRepresentativeTaxon?: (taxonId: string) => void;
}

const DRAG_CLICK_GUARD_PX = 10;

function scrollTrackInstantly(track: HTMLElement, targetLeft: number): void {
  const maxLeft = Math.max(0, track.scrollWidth - track.clientWidth);
  const clampedLeft = Math.max(0, Math.min(targetLeft, maxLeft));
  const prevBehavior = track.style.scrollBehavior;
  track.style.scrollBehavior = 'auto';
  track.scrollLeft = clampedLeft;
  if (Math.abs(track.scrollLeft - clampedLeft) > 1 && typeof track.scrollTo === 'function') {
    try {
      track.scrollTo({ left: clampedLeft, behavior: 'instant' });
    } catch {
      track.scrollLeft = clampedLeft;
    }
  }
  track.style.scrollBehavior = prevBehavior;
}

function buildSilhouetteSlide(taxon: TaxonNode): TaxonGalleryMediaItem {
  const bareTaxon: TaxonNode = {
    ...taxon,
    imageUrl: null,
    media: undefined,
  };
  const fallback = getImmediateTaxonMedia(bareTaxon, taxon.ancestorPathIds);
  return {
    ...fallback,
    id: `fallback:${taxon.id}`,
  };
}

export function SpotlightMediaGallery(
  props: SpotlightMediaGalleryProps,
): ReactElement {
  const { taxon, onSelectRepresentativeTaxon } = props;

  const taxonRef = useRef(taxon);
  taxonRef.current = taxon;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const userInteractedRef = useRef<boolean>(false);
  const inlinePinchStartRef = useRef<{
    startDist: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);
  const inlinePinchScaleRef = useRef<number>(1);
  const clampedActiveIndexRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const pendingTargetRef = useRef<number | null>(null);
  const lastSettledIndexRef = useRef<number>(0);

  const immediateSlides = useMemo(
    () => getImmediateTaxonGallery(taxonRef.current),
    [
      taxon.id,
      taxon.scientificName,
      taxon.domain,
      taxon.rank,
      taxon.isExtinct,
      taxon.imageUrl,
      taxon.media?.imageUrl,
      taxon.media?.isSilhouette,
      taxon.media?.license,
      taxon.media?.attribution,
      taxon.media?.objectPosition,
      taxon.media?.heroObjectPosition,
    ],
  );

  const [hydratedSlides, setHydratedSlides] = useState<
    readonly TaxonGalleryMediaItem[] | null
  >(null);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxInitialZoom, setLightboxInitialZoom] = useState<number>(1);
  const [inlinePinch, setInlinePinch] = useState<{
    scale: number;
    tx: number;
    ty: number;
  } | null>(null);
  const [failedUrls, setFailedUrls] = useState<ReadonlySet<string>>(() => new Set());
  const [statusMessage, setStatusMessage] = useState<string>('');

  // Reset carousel, lightbox, and error state when focal taxon changes
  useEffect(() => {
    setHydratedSlides(null);
    setActiveIndex(0);
    setLightboxIndex(null);
    setLightboxInitialZoom(1);
    setInlinePinch(null);
    inlinePinchStartRef.current = null;
    inlinePinchScaleRef.current = 1;
    setFailedUrls(new Set());
    setStatusMessage('');
    lastSettledIndexRef.current = 0;
    pendingTargetRef.current = null;
    userInteractedRef.current = false;
    if (trackRef.current) {
      trackRef.current.scrollLeft = 0;
    }
  }, [taxon.id]);

  // Keep slide 0 pinned when asynchronous gallery slides prepend/hydrate before any user swipe
  useEffect(() => {
    if (!hydratedSlides || userInteractedRef.current) return;
    if (trackRef.current && Math.abs(trackRef.current.scrollLeft) > 1) {
      scrollTrackInstantly(trackRef.current, 0);
    }
    setActiveIndex(0);
    lastSettledIndexRef.current = 0;
  }, [hydratedSlides]);

  // Hydrate multi-image open-license gallery asynchronously
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const controller = new AbortController();
    let active = true;

    void fetchTaxonGallery(taxonRef.current, { signal: controller.signal })
      .then((resolved) => {
        if (!active || controller.signal.aborted || resolved.length === 0) {
          return;
        }
        setHydratedSlides(resolved);
      })
      .catch(() => {
        // Retain offline immediate slides on cancellation or network error
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [taxon.id]);

  const rawSlides =
    hydratedSlides && hydratedSlides.length > 0 ? hydratedSlides : immediateSlides;

  const slides = useMemo(() => {
    const filtered = rawSlides.filter((item) => {
      const isSil =
        Boolean(item.isSilhouette) || item.imageUrl.startsWith('data:image/svg+xml');
      return isSil || !failedUrls.has(item.imageUrl);
    });
    if (filtered.length > 0) return filtered;
    return [buildSilhouetteSlide(taxon)];
  }, [failedUrls, rawSlides, taxon]);

  const clampedActiveIndex = Math.max(0, Math.min(activeIndex, slides.length - 1));
  clampedActiveIndexRef.current = clampedActiveIndex;
  const activeSlide = slides[clampedActiveIndex] ?? slides[0]!;
  const hasMultipleSlides = slides.length > 1;
  const taxonDisplayName = getTaxonDisplayName(taxon);

  useEffect(() => {
    if (activeIndex !== clampedActiveIndex) {
      setActiveIndex(clampedActiveIndex);
    }
  }, [activeIndex, clampedActiveIndex]);

  // Manage focus handoff when boundary prev/next becomes disabled
  useEffect(() => {
    if (!hasMultipleSlides || typeof document === 'undefined') return;
    if (clampedActiveIndex === 0 && document.activeElement === prevBtnRef.current) {
      nextBtnRef.current?.focus();
    } else if (
      clampedActiveIndex === slides.length - 1 &&
      document.activeElement === nextBtnRef.current
    ) {
      prevBtnRef.current?.focus();
    }
  }, [clampedActiveIndex, hasMultipleSlides, slides.length]);

  const computeNearestSlideIndex = useCallback((): number => {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return 0;
    return Math.max(
      0,
      Math.min(Math.round(track.scrollLeft / track.clientWidth), slides.length - 1),
    );
  }, [slides.length]);

  const announceSettled = useCallback(
    (idx: number): void => {
      if (lastSettledIndexRef.current === idx) return;
      lastSettledIndexRef.current = idx;
      const slide = slides[idx];
      const repSuffix = slide?.representativeTaxon
        ? `, representative ${slide.representativeTaxon.scientificName}`
        : '';
      setStatusMessage(`Slide ${idx + 1} of ${slides.length}${repSuffix}`);
    },
    [slides],
  );

  const scrollToSlide = useCallback(
    (targetIdx: number, instant = false): void => {
      userInteractedRef.current = true;
      const clamped = Math.max(0, Math.min(targetIdx, slides.length - 1));
      if (settleTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      setActiveIndex(clamped);

      const track = trackRef.current;
      if (!track || track.clientWidth <= 0) {
        pendingTargetRef.current = null;
        return;
      }

      const maxLeft = Math.max(0, track.scrollWidth - track.clientWidth);
      const targetLeft = Math.max(0, Math.min(clamped * track.clientWidth, maxLeft));
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (instant || prefersReduced || Math.abs(track.scrollLeft - targetLeft) < 2) {
        pendingTargetRef.current = null;
        scrollTrackInstantly(track, targetLeft);
        lastSettledIndexRef.current = clamped;
        return;
      }

      pendingTargetRef.current = clamped;
      track.scrollTo({
        left: targetLeft,
        behavior: 'smooth',
      });

      if (typeof window !== 'undefined') {
        const hasScrollEnd = 'onscrollend' in track;
        settleTimerRef.current = window.setTimeout(() => {
          settleTimerRef.current = null;
          const nearest = computeNearestSlideIndex();
          pendingTargetRef.current = null;
          setActiveIndex((prev) => (prev === nearest ? prev : nearest));
          announceSettled(nearest);
        }, hasScrollEnd ? 480 : 140);
      }
    },
    [announceSettled, computeNearestSlideIndex, slides.length],
  );

  const handleLightboxActiveIndexChange = useCallback(
    (idx: number): void => {
      setActiveIndex(idx);
      scrollToSlide(idx, true);
    },
    [scrollToSlide],
  );

  const handleLightboxDismiss = useCallback((): void => {
    setLightboxIndex(null);
    setLightboxInitialZoom(1);
  }, []);

  // Sync active marker & settled announcement on native scroll
  useEffect(() => {
    const track = trackRef.current;
    if (!track || !hasMultipleSlides) return;

    const handleSettled = (): void => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      const nearest = computeNearestSlideIndex();
      pendingTargetRef.current = null;
      setActiveIndex((prev) => (prev === nearest ? prev : nearest));
      announceSettled(nearest);
    };

    const hasScrollEnd = 'onscrollend' in track;

    const handleScroll = (): void => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
      settleTimerRef.current = window.setTimeout(handleSettled, hasScrollEnd ? 320 : 140);

      if (pendingTargetRef.current !== null) {
        return;
      }

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          const nearest = computeNearestSlideIndex();
          if (nearest > 0) {
            userInteractedRef.current = true;
          }
          setActiveIndex((prev) => (prev === nearest ? prev : nearest));
        });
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
  }, [announceSettled, computeNearestSlideIndex, hasMultipleSlides]);

  const handleSlidePointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    pointerDownPosRef.current = { x: event.clientX, y: event.clientY };
    suppressNextClickRef.current = false;
  };

  const handleSlidePointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
    const start = pointerDownPosRef.current;
    if (!start) return;
    const dx = Math.abs(event.clientX - start.x);
    const dy = Math.abs(event.clientY - start.y);
    if (dx > DRAG_CLICK_GUARD_PX || dy > DRAG_CLICK_GUARD_PX) {
      suppressNextClickRef.current = true;
    }
  };

  const handleSlidePointerUp = (): void => {
    pointerDownPosRef.current = null;
  };

  // Prevent whole-page pinch-zoom on the inline hero gallery and hand off to zoomed full-screen lightbox
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const preventWebkitGesture = (e: Event): void => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    const handleTouchStart = (e: TouchEvent): void => {
      if (e.touches.length < 2) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      suppressNextClickRef.current = true;
      const t0 = e.touches[0]!;
      const t1 = e.touches[1]!;
      const startDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      if (startDist > 4) {
        inlinePinchStartRef.current = {
          startDist,
          startMidX: (t0.clientX + t1.clientX) / 2,
          startMidY: (t0.clientY + t1.clientY) / 2,
        };
        inlinePinchScaleRef.current = 1;
      }
    };

    const handleTouchMove = (e: TouchEvent): void => {
      if (e.touches.length < 2) return;
      if (e.cancelable) {
        e.preventDefault();
      }
      const start = inlinePinchStartRef.current;
      if (!start || start.startDist <= 4) return;
      const t0 = e.touches[0]!;
      const t1 = e.touches[1]!;
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const scale = Math.max(1, Math.min(3, dist / start.startDist));
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      inlinePinchScaleRef.current = scale;
      setInlinePinch({
        scale,
        tx: midX - start.startMidX,
        ty: midY - start.startMidY,
      });
    };

    const handleTouchEnd = (e: TouchEvent): void => {
      if (e.touches.length > 0) return;
      if (!inlinePinchStartRef.current) return;
      const finalScale = inlinePinchScaleRef.current;
      inlinePinchStartRef.current = null;
      inlinePinchScaleRef.current = 1;
      setInlinePinch(null);
      if (finalScale >= 1.18) {
        setLightboxInitialZoom(Math.min(4, Math.round(finalScale * 100) / 100));
        setLightboxIndex(clampedActiveIndexRef.current);
      }
    };

    viewport.addEventListener('gesturestart', preventWebkitGesture, { passive: false });
    viewport.addEventListener('gesturechange', preventWebkitGesture, { passive: false });
    viewport.addEventListener('touchstart', handleTouchStart, { passive: false });
    viewport.addEventListener('touchmove', handleTouchMove, { passive: false });
    viewport.addEventListener('touchend', handleTouchEnd, { passive: false });
    viewport.addEventListener('touchcancel', handleTouchEnd, { passive: false });

    return () => {
      viewport.removeEventListener('gesturestart', preventWebkitGesture);
      viewport.removeEventListener('gesturechange', preventWebkitGesture);
      viewport.removeEventListener('touchstart', handleTouchStart);
      viewport.removeEventListener('touchmove', handleTouchMove);
      viewport.removeEventListener('touchend', handleTouchEnd);
      viewport.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, []);

  const handleSlideClick = (idx: number): void => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    setActiveIndex(idx);
    setLightboxInitialZoom(1);
    setLightboxIndex(idx);
  };

  const handleImageError = (failedUrl: string, isSilhouette: boolean): void => {
    if (isSilhouette) return;
    setFailedUrls((prev) => {
      if (prev.has(failedUrl)) return prev;
      const next = new Set(prev);
      next.add(failedUrl);
      return next;
    });
  };

  const activeRep = activeSlide.representativeTaxon;

  return (
    <>
      <div
        ref={viewportRef}
        className="spotlight-gallery-viewport"
        data-gesture-ignore-pull="true"
        data-testid="spotlight_media_gallery"
        role={hasMultipleSlides ? 'region' : undefined}
        aria-roledescription={hasMultipleSlides ? 'carousel' : undefined}
        aria-label={
          hasMultipleSlides ? `${taxonDisplayName} image gallery` : undefined
        }
      >
        {hasMultipleSlides ? (
          <div className="spotlight-gallery-nav-layer">
            <button
              ref={prevBtnRef}
              type="button"
              className="spotlight-gallery-nav-btn spotlight-gallery-nav-btn--prev"
              data-testid="spotlight_gallery_prev_button"
              aria-label="Previous image"
              disabled={clampedActiveIndex === 0}
              onClick={() => scrollToSlide((pendingTargetRef.current ?? clampedActiveIndex) - 1)}
            >
              <svg
                width="18"
                height="18"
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
              className="spotlight-gallery-nav-btn spotlight-gallery-nav-btn--next"
              data-testid="spotlight_gallery_next_button"
              aria-label="Next image"
              disabled={clampedActiveIndex === slides.length - 1}
              onClick={() => scrollToSlide((pendingTargetRef.current ?? clampedActiveIndex) + 1)}
            >
              <svg
                width="18"
                height="18"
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
          className="spotlight-gallery-track"
          tabIndex={0}
          role="group"
          aria-label="Slides"
        >
          {slides.map((slide, idx) => {
            const isSilhouette = Boolean(
              slide.isSilhouette ||
                slide.imageUrl.startsWith('data:image/svg+xml'),
            );
            const focalPos = slide.heroObjectPosition ?? slide.objectPosition;
            const pinchTransformStyle =
              idx === clampedActiveIndex && inlinePinch && inlinePinch.scale > 1.01
                ? {
                    transform: `translate3d(${inlinePinch.tx}px, ${inlinePinch.ty}px, 0) scale(${inlinePinch.scale})`,
                    transition: 'none',
                  }
                : undefined;
            const imgStyle =
              !isSilhouette && focalPos
                ? { objectPosition: focalPos, ...pinchTransformStyle }
                : pinchTransformStyle;
            const slideAlt = slide.representativeTaxon
              ? `Representative image of ${slide.representativeTaxon.scientificName} for ${taxonDisplayName}`
              : `Illustration of ${taxonDisplayName}`;

            return (
              <div
                key={slide.id}
                className="spotlight-gallery-slide"
                role="group"
                aria-roledescription="slide"
                aria-label={`${idx + 1} of ${slides.length}`}
              >
                <button
                  type="button"
                  className="spotlight-slide-trigger"
                  data-testid={`spotlight_slide_trigger_${idx}`}
                  aria-label={`View ${slideAlt} full screen`}
                  onPointerDown={handleSlidePointerDown}
                  onPointerMove={handleSlidePointerMove}
                  onPointerUp={handleSlidePointerUp}
                  onPointerCancel={handleSlidePointerUp}
                  onClick={() => handleSlideClick(idx)}
                >
                  {idx === 0 ? (
                    <img
                      src={slide.imageUrl}
                      alt={slideAlt}
                      width={800}
                      height={500}
                      loading="eager"
                      fetchPriority="high"
                      className={`species-image-el${
                        isSilhouette ? ' species-image-el--silhouette' : ''
                      }`}
                      style={imgStyle}
                      onError={() => handleImageError(slide.imageUrl, isSilhouette)}
                    />
                  ) : (
                    <img
                      src={slide.imageUrl}
                      alt={slideAlt}
                      width={800}
                      height={500}
                      loading="lazy"
                      decoding="async"
                      className={`species-image-el${
                        isSilhouette ? ' species-image-el--silhouette' : ''
                      }`}
                      style={imgStyle}
                      onError={() => handleImageError(slide.imageUrl, isSilhouette)}
                    />
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="spotlight-expand-pill"
          data-testid="spotlight_fullscreen_button"
          aria-label={
            hasMultipleSlides
              ? `Open full-screen gallery (${clampedActiveIndex + 1} of ${slides.length})`
              : 'View image full screen'
          }
          onClick={() => {
            setLightboxInitialZoom(1);
            setLightboxIndex(clampedActiveIndex);
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
          <span>
            {hasMultipleSlides
              ? `${clampedActiveIndex + 1} / ${slides.length}`
              : 'Full screen'}
          </span>
        </button>

        <p className="visually-hidden" role="status" aria-live="polite">
          {statusMessage}
        </p>
      </div>

      <div className="spotlight-gallery-footer">
        {hasMultipleSlides ? (
          <nav
            className="spotlight-gallery-markers"
            aria-label="Choose gallery image"
          >
            {slides.map((slide, idx) => {
              const isCurrent = idx === clampedActiveIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  className={`gallery-dot-btn${isCurrent ? ' is-active' : ''}`}
                  data-testid={`spotlight_gallery_dot_${idx}`}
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

        <div className="species-image-attribution">
          <div className="spotlight-attribution-tags">
            <span className="species-image-license-tag">
              {activeSlide.license}
            </span>
            {activeRep ? (
              <span
                className="spotlight-rep-pill"
                data-testid="spotlight_representative_label"
              >
                Rep: {activeRep.scientificName}
              </span>
            ) : null}
          </div>
          <span>
            {activeSlide.sourcePageUrl ? (
              <a
                href={activeSlide.sourcePageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="species-image-attribution-link"
              >
                {activeSlide.attribution}
              </a>
            ) : (
              activeSlide.attribution
            )}
          </span>
        </div>
      </div>

      {lightboxIndex !== null ? (
        <TaxonImageLightboxDialog
          taxon={taxon}
          slides={slides}
          initialIndex={lightboxIndex}
          initialZoom={lightboxInitialZoom}
          onActiveIndexChange={handleLightboxActiveIndexChange}
          onSelectRepresentativeTaxon={onSelectRepresentativeTaxon}
          onDismiss={handleLightboxDismiss}
        />
      ) : null}
    </>
  );
}
