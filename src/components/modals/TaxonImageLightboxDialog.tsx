import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react';
import type { TaxonGalleryMediaItem, TaxonNode } from '../../domain/contracts.ts';
import { getTaxonDisplayName } from '../../domain/taxonomyDatabase.ts';

export interface TaxonImageLightboxDialogProps {
  taxon: TaxonNode;
  slides: readonly TaxonGalleryMediaItem[];
  initialIndex: number;
  onActiveIndexChange?: (index: number) => void;
  onSelectRepresentativeTaxon?: (taxonId: string) => void;
  onDismiss: () => void;
}

interface LightboxSlideImageProps {
  slide: TaxonGalleryMediaItem;
  alt: string;
  isNearActive: boolean;
  isZoomed: boolean;
  onStageClick: () => void;
}

function LightboxSlideImage(props: LightboxSlideImageProps): ReactElement {
  const { slide, alt, isNearActive, isZoomed, onStageClick } = props;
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

  return (
    <div
      className={`taxon-lightbox-image-wrap${isZoomed ? ' is-zoomed' : ''}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isZoomed) {
          onStageClick();
        }
      }}
    >
      <img
        src={activeSrc}
        alt={alt}
        className={`taxon-lightbox-img${
          isSilhouette ? ' taxon-lightbox-img--silhouette' : ''
        }${isZoomed ? ' is-zoomed' : ''}`}
        decoding="async"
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

export function TaxonImageLightboxDialog(
  props: TaxonImageLightboxDialogProps,
): ReactElement {
  const {
    taxon,
    slides,
    initialIndex,
    onActiveIndexChange,
    onSelectRepresentativeTaxon,
    onDismiss,
  } = props;

  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const settleTimerRef = useRef<number | null>(null);
  const pendingTargetRef = useRef<number | null>(null);
  const lastSettledIndexRef = useRef<number>(clampIndex(initialIndex, slides.length));

  const safeInitialIndex = clampIndex(initialIndex, slides.length);
  const [activeIndex, setActiveIndex] = useState<number>(safeInitialIndex);
  const [isZoomed, setIsZoomed] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const activeSlide = slides[activeIndex] ?? slides[0];
  const hasMultipleSlides = slides.length > 1;
  const taxonDisplayName = getTaxonDisplayName(taxon);

  const commitActiveIndex = useCallback(
    (nextIdx: number, announce: boolean): void => {
      const clamped = clampIndex(nextIdx, slides.length);
      setActiveIndex((prev) => (prev === clamped ? prev : clamped));
      setIsZoomed(false);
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
    [onActiveIndexChange, slides],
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
    if (!track || track.clientWidth <= 0) return activeIndex;
    return clampIndex(Math.round(track.scrollLeft / track.clientWidth), slides.length);
  }, [activeIndex, slides.length]);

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
      const settledIdx = computeNearestSlideIndex();
      pendingTargetRef.current = null;
      commitActiveIndex(settledIdx, true);
    };

    const hasScrollEnd = 'onscrollend' in track;

    const handleScroll = (): void => {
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
      setIsZoomed((prev) => !prev);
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
              onClick={() => setIsZoomed((prev) => !prev)}
            >
              <span>{isZoomed ? '1×' : '2×'}</span>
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
          className="taxon-lightbox-stage"
          role={hasMultipleSlides ? 'region' : undefined}
          aria-roledescription={hasMultipleSlides ? 'carousel' : undefined}
          aria-label={
            hasMultipleSlides ? `${taxonDisplayName} full-screen gallery` : undefined
          }
        >
          {hasMultipleSlides ? (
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
            className="taxon-lightbox-track"
            tabIndex={0}
            role="group"
            aria-label="Full-screen images"
            data-gesture-ignore-pull="true"
          >
            {slides.map((slide, idx) => {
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
                    isNearActive={isNearActive}
                    isZoomed={isZoomed && idx === activeIndex}
                    onStageClick={onDismiss}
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
