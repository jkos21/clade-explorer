import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { TaxonMediaAttribution, TaxonNode } from '../../domain/contracts.ts';
import { getTaxonDisplayName } from '../../domain/taxonomyDatabase.ts';
import { fetchTaxonMedia, getImmediateTaxonMedia } from '../../services/thumbnailService.ts';

export interface SpeciesImageProps {
  taxon: TaxonNode;
  variant?: 'hero' | 'card' | 'thumb';
  showAttribution?: boolean;
  className?: string;
  alt?: string;
}

const DIMENSIONS_BY_VARIANT: Readonly<
  Record<'hero' | 'card' | 'thumb', { readonly width: number; readonly height: number }>
> = {
  hero: { width: 800, height: 500 },
  card: { width: 400, height: 300 },
  thumb: { width: 64, height: 64 },
};

function buildSilhouetteFallback(taxon: TaxonNode): TaxonMediaAttribution {
  const bareTaxon: TaxonNode = {
    ...taxon,
    imageUrl: null,
    media: undefined,
  };
  return getImmediateTaxonMedia(bareTaxon, taxon.ancestorPathIds);
}

export function SpeciesImage(props: SpeciesImageProps): ReactElement {
  const {
    taxon,
    variant = 'card',
    showAttribution = false,
    className,
    alt,
  } = props;

  const taxonRef = useRef(taxon);
  taxonRef.current = taxon;

  const immediateMedia = useMemo(
    () => getImmediateTaxonMedia(taxonRef.current, taxonRef.current.ancestorPathIds),
    // Depend on stable media-relevant primitives so unrelated topologyRevision object clones
    // do not restart hydration or flash silhouettes.
    [
      taxon.id,
      taxon.scientificName,
      taxon.domain,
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

  const [hydratedMedia, setHydratedMedia] = useState<TaxonMediaAttribution | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    setHydratedMedia((prev) =>
      prev && prev.imageUrl === immediateMedia.imageUrl ? prev : null,
    );
    setFailedUrl(null);
  }, [taxon.id, immediateMedia.imageUrl]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const shouldFetch =
      immediateMedia.isSilhouette === true || failedUrl === immediateMedia.imageUrl;

    if (!shouldFetch) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    void fetchTaxonMedia(taxonRef.current, controller.signal)
      .then((resolved) => {
        if (!active || controller.signal.aborted) return;
        if (!resolved.imageUrl || resolved.imageUrl === failedUrl) return;

        if (resolved.isSilhouette || typeof window.Image !== 'function') {
          setHydratedMedia(resolved);
          return;
        }

        const preloader = new window.Image();
        preloader.onload = () => {
          if (active && !controller.signal.aborted) {
            setHydratedMedia(resolved);
          }
        };
        preloader.onerror = () => {
          if (active && !controller.signal.aborted) {
            setHydratedMedia(buildSilhouetteFallback(taxonRef.current));
          }
        };
        preloader.src = resolved.imageUrl;
      })
      .catch(() => {
        // Keep immediate CC0 SVG silhouette fallback on network cancellation or failure
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [taxon.id, immediateMedia.imageUrl, immediateMedia.isSilhouette, failedUrl]);

  const candidateMedia = hydratedMedia ?? immediateMedia;
  const activeMedia =
    failedUrl !== null && candidateMedia.imageUrl === failedUrl
      ? buildSilhouetteFallback(taxon)
      : candidateMedia;

  const isSilhouette = Boolean(
    activeMedia.isSilhouette || activeMedia.imageUrl.startsWith('data:image/svg+xml'),
  );
  const { width, height } = DIMENSIONS_BY_VARIANT[variant];
  const resolvedAlt = alt ?? `Illustration of ${getTaxonDisplayName(taxon)}`;

  const frameClasses = [
    'species-image-frame',
    `species-image-frame--${variant}`,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const imgClasses = [
    'species-image-el',
    isSilhouette ? 'species-image-el--silhouette' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const focalPos =
    variant === 'hero'
      ? (activeMedia.heroObjectPosition ?? activeMedia.objectPosition)
      : activeMedia.objectPosition;
  const imgStyle = !isSilhouette && focalPos ? { objectPosition: focalPos } : undefined;

  const imageElement =
    variant === 'hero' ? (
      <img
        src={activeMedia.imageUrl}
        alt={resolvedAlt}
        width={width}
        height={height}
        loading="eager"
        fetchPriority="high"
        className={imgClasses}
        style={imgStyle}
        onError={() => {
          if (!isSilhouette) {
            setFailedUrl(activeMedia.imageUrl);
          }
        }}
      />
    ) : (
      <img
        src={activeMedia.imageUrl}
        alt={resolvedAlt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        className={imgClasses}
        style={imgStyle}
        onError={() => {
          if (!isSilhouette) {
            setFailedUrl(activeMedia.imageUrl);
          }
        }}
      />
    );

  if (!showAttribution) {
    return <span className={frameClasses}>{imageElement}</span>;
  }

  return (
    <figure className={frameClasses} style={{ margin: 0 }}>
      {imageElement}
      <figcaption className="species-image-attribution">
        <span className="species-image-license-tag">{activeMedia.license}</span>
        <span>
          {activeMedia.sourcePageUrl ? (
            <a
              href={activeMedia.sourcePageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="species-image-attribution-link"
            >
              {activeMedia.attribution}
            </a>
          ) : (
            activeMedia.attribution
          )}
        </span>
      </figcaption>
    </figure>
  );
}
