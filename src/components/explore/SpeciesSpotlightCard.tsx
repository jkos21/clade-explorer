import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import type { TaxonNode } from '../../domain/contracts.ts';
import { buildTaxonDossier } from '../../domain/taxonDossier.ts';
import {
  getRankLabel,
  getTaxonShortName,
  sanitizeVernacularCommonName,
} from '../../domain/taxonomyDatabase.ts';
import { DomainBadge } from '../common/DomainBadge.tsx';
import { ExtinctionBadge } from '../common/ExtinctionBadge.tsx';
import { SpotlightMediaGallery } from './SpotlightMediaGallery.tsx';

export interface SpeciesSpotlightCardProps {
  taxon: TaxonNode;
  stepCountToLuca: number;
  directChildrenCount?: number;
  isBookmarked: boolean;
  isLoadingDetails: boolean;
  canNavigateBack: boolean;
  navigationHistory: readonly TaxonNode[];
  onNavigateBack: () => void;
  onSelectFromHistory: (index: number) => void;
  onToggleBookmark: () => void;
  onOpenSearchSheet: () => void;
  onOpenCompareModal: () => void;
  onOpenLineageSheet: () => void;
  onOpenPaleoMapSheet?: () => void;
  onOpenAboutSheet?: () => void;
  onSelectRandomTaxon: () => void;
  onSelectTaxon?: (taxonId: string) => void;
}

export function SpeciesSpotlightCard(props: SpeciesSpotlightCardProps): ReactElement {
  const {
    taxon,
    stepCountToLuca,
    directChildrenCount,
    isBookmarked,
    isLoadingDetails,
    canNavigateBack,
    navigationHistory,
    onNavigateBack,
    onSelectFromHistory,
    onToggleBookmark,
    onOpenSearchSheet,
    onOpenCompareModal,
    onOpenLineageSheet,
    onOpenPaleoMapSheet,
    onOpenAboutSheet,
    onSelectRandomTaxon,
    onSelectTaxon,
  } = props;

  const [showHistoryTrail, setShowHistoryTrail] = useState(false);

  const dossier = useMemo(() => buildTaxonDossier(taxon), [taxon]);

  const previousTaxon =
    navigationHistory.length >= 2
      ? navigationHistory[navigationHistory.length - 2]
      : null;

  const eraParts = [taxon.geologicalPeriod, taxon.temporalRange]
    .map((part) => part.trim())
    .filter(Boolean);
  const eraText = eraParts.join(' • ');

  const leadSummary = dossier.leadSummary;
  const resolvedChildrenCount = directChildrenCount ?? taxon.childrenIds.length;
  const cleanCommonName = sanitizeVernacularCommonName(taxon.commonName);
  const showDistinctCommonName =
    cleanCommonName !== null &&
    cleanCommonName.toLowerCase() !== taxon.scientificName.trim().toLowerCase();

  return (
    <article
      className="spotlight-card"
      data-testid="selected_taxon_overview_banner"
    >
      <div className="spotlight-hero-stage">
        <div className="spotlight-hero-media">
          <SpotlightMediaGallery
            taxon={taxon}
            onSelectRepresentativeTaxon={onSelectTaxon}
          />

          <div className="spotlight-hero-scrim" aria-hidden="true" />

          <div className="spotlight-top-glass-bar">
            <div className="spotlight-top-glass-row">
              <div className="spotlight-top-left">
                {canNavigateBack ? (
                  <>
                    <button
                      type="button"
                      className="glass-pill-btn"
                      data-testid="nav_history_back_button"
                      aria-label="Navigate back"
                      onClick={onNavigateBack}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m15 18-6-6 6-6" />
                      </svg>
                      {previousTaxon ? (
                        <span className="glass-pill-label">
                          {getTaxonShortName(previousTaxon)}
                        </span>
                      ) : null}
                    </button>

                    {navigationHistory.length > 2 ? (
                      <button
                        type="button"
                        className={`glass-circle-btn${showHistoryTrail ? ' is-bookmarked' : ''}`}
                        aria-label="Toggle history trail"
                        aria-expanded={showHistoryTrail}
                        onClick={() => setShowHistoryTrail((prev) => !prev)}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                          <path d="M3 3v5h5" />
                          <path d="M12 7v5l3 2" />
                        </svg>
                      </button>
                    ) : null}
                  </>
                ) : null}

                <button
                  type="button"
                  className="glass-pill-btn"
                  data-testid="open_lineage_sheet_button"
                  onClick={onOpenLineageSheet}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 18h4l4-10 4 6 4-8h2" />
                  </svg>
                  <span>
                    {taxon.id === 'luca' || stepCountToLuca === 0
                      ? 'Origin at LUCA'
                      : `${stepCountToLuca} ${stepCountToLuca === 1 ? 'step' : 'steps'} from LUCA`}
                  </span>
                </button>
              </div>

              <div className="spotlight-top-right">
                <button
                  type="button"
                  className="glass-circle-btn"
                  data-testid="open_search_sheet_button"
                  aria-label="Search species and clades"
                  onClick={onOpenSearchSheet}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="glass-circle-btn"
                  data-testid="open_mrca_compare_button"
                  aria-label="Compare MRCA"
                  onClick={onOpenCompareModal}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m16 3 4 4-4 4" />
                    <path d="M20 7H4" />
                    <path d="m8 21-4-4 4-4" />
                    <path d="M4 17h16" />
                  </svg>
                </button>

                <button
                  type="button"
                  className="glass-circle-btn"
                  data-testid="random_clade_fab"
                  aria-label="Random Clade"
                  onClick={onSelectRandomTaxon}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="4" />
                    <circle cx="8.5" cy="8.5" r="1.2" fill="currentColor" />
                    <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" />
                    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
                    <circle cx="8.5" cy="15.5" r="1.2" fill="currentColor" />
                    <circle cx="15.5" cy="15.5" r="1.2" fill="currentColor" />
                  </svg>
                </button>

                <button
                  type="button"
                  className={`glass-circle-btn${isBookmarked ? ' is-bookmarked' : ''}`}
                  data-testid={`bookmark_button_${taxon.id}`}
                  aria-label={isBookmarked ? 'Remove Bookmark' : 'Bookmark Clade'}
                  aria-pressed={isBookmarked}
                  onClick={onToggleBookmark}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill={isBookmarked ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
                  </svg>
                </button>

                {onOpenAboutSheet ? (
                  <button
                    type="button"
                    className="glass-circle-btn"
                    data-testid="spotlight_about_button"
                    aria-label="About and Provenance"
                    onClick={onOpenAboutSheet}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M12 16v-4m0-4h.01" />
                    </svg>
                  </button>
                ) : null}
              </div>
            </div>

            {showHistoryTrail && navigationHistory.length > 1 ? (
              <div className="spotlight-history-trail" role="navigation" aria-label="Navigation history">
                {navigationHistory.map((historyNode, idx) => {
                  const isCurrent = idx === navigationHistory.length - 1;
                  return (
                    <button
                      key={`${historyNode.id}-${idx}`}
                      type="button"
                      disabled={isCurrent}
                      className={`history-crumb-btn${isCurrent ? ' is-current' : ''}`}
                      onClick={() => {
                        onSelectFromHistory(idx);
                        setShowHistoryTrail(false);
                      }}
                    >
                      {idx + 1}. {getTaxonShortName(historyNode)}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="spotlight-hero-bottom">
            <div className="spotlight-badge-strip">
              <DomainBadge domain={taxon.domain} />
              <span className="rank-pill">{getRankLabel(taxon.rank).toUpperCase()}</span>
              <ExtinctionBadge
                isExtinct={taxon.isExtinct}
                extinctionTime={taxon.extinctionTime}
              />
              {onOpenPaleoMapSheet ? (
                <button
                  type="button"
                  className="paleomap-launch-pill"
                  data-testid="open_paleomap_sheet_button"
                  onClick={onOpenPaleoMapSheet}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
                  </svg>
                  <span>
                    {taxon.geologicalPeriod.trim()
                      ? `PaleoMap • ${taxon.geologicalPeriod.replace(/\s*\([^)]*\)/g, '').trim()}`
                      : 'Open PaleoMap'}
                  </span>
                </button>
              ) : null}
            </div>

            <h1 className="spotlight-sci-name">{taxon.scientificName}</h1>
            {showDistinctCommonName ? (
              <p className="spotlight-common-name">{cleanCommonName}</p>
            ) : null}
          </div>
        </div>
      </div>

      {isLoadingDetails ? (
        <div className="spotlight-loading-banner" role="status" aria-live="polite">
          <span>Tracing online phylogeny &amp; biodiversity images...</span>
          <div className="spotlight-progress-track" aria-hidden="true">
            <div className="spotlight-progress-bar" />
          </div>
        </div>
      ) : null}

      {taxon.synapomorphy.trim().length > 0 ? (
        <section className="synapomorphy-callout" aria-label="Key evolutionary leap">
          <div className="synapomorphy-icon-box" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
              <path d="m12 2 2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z" />
            </svg>
          </div>
          <div>
            <div className="synapomorphy-kicker">KEY EVOLUTIONARY LEAP / SYNAPOMORPHY</div>
            <p className="synapomorphy-text">{taxon.synapomorphy}</p>
          </div>
        </section>
      ) : null}

      {(eraText || taxon.habitat.trim() || taxon.dietOrMetabolism.trim() || taxon.fossilOrDiscoveryLocation?.trim()) ? (
        <div className="vital-pills-row">
          {eraText ? (
            <span className="vital-pill">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              <span>{eraText}</span>
            </span>
          ) : null}
          {taxon.habitat.trim() ? (
            <span className="vital-pill">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3a14 14 0 0 1 0 18" />
              </svg>
              <span>{taxon.habitat}</span>
            </span>
          ) : null}
          {taxon.dietOrMetabolism.trim() ? (
            <span className="vital-pill">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M4 3v7a4 4 0 0 0 4 4v7M8 3v7M16 3v18M16 3c2.5 0 4 2.2 4 5s-1.5 5-4 5" />
              </svg>
              <span>{taxon.dietOrMetabolism}</span>
            </span>
          ) : null}
          {taxon.fossilOrDiscoveryLocation && taxon.fossilOrDiscoveryLocation.trim() ? (
            <span className="vital-pill">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M12 21s-6-5.4-6-10.5a6 6 0 1 1 12 0C18 15.6 12 21 12 21z" />
                <circle cx="12" cy="10.5" r="2" />
              </svg>
              <span>{taxon.fossilOrDiscoveryLocation}</span>
            </span>
          ) : null}
        </div>
      ) : null}

      {leadSummary.length > 0 ? (
        <section className="natural-history-card" aria-label="Natural history and ecology">
          <div className="natural-history-header">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 16v-4m0-4h.01" />
            </svg>
            <span>NATURAL HISTORY &amp; ECOLOGY</span>
          </div>
          <p className="natural-history-body">{leadSummary}</p>
        </section>
      ) : null}

      {(dossier.extendedOverview ||
        dossier.deepTime ||
        dossier.traitsAndBiodiversity ||
        dossier.externalLinks.length > 0) ? (
        <div
          key={taxon.id}
          className="spotlight-details-accordion"
          role="group"
          aria-label="In-depth taxon details"
          data-testid="spotlight_details_accordion"
        >
          {dossier.extendedOverview ? (
            <details
              className="spotlight-detail-disclosure"
              data-testid="spotlight_accordion_overview"
            >
              <summary className="spotlight-detail-summary">
                <span className="spotlight-detail-summary-label">
                  Extended Overview &amp; Context
                </span>
                <span className="spotlight-detail-summary-badge">
                  {dossier.extendedOverview.wikiExtract
                    ? 'Wikipedia'
                    : dossier.extendedOverview.leap
                      ? 'Leap'
                      : 'Field Note'}
                </span>
              </summary>
              <div className="spotlight-detail-body">
                {dossier.extendedOverview.extraDescription ? (
                  <p className="dossier-prose">{dossier.extendedOverview.extraDescription}</p>
                ) : null}

                {dossier.extendedOverview.wikiExtract ? (
                  <div className="dossier-subcard">
                    <div className="dossier-subkicker">Wikipedia Summary (CC BY-SA)</div>
                    <p className="dossier-prose">{dossier.extendedOverview.wikiExtract}</p>
                  </div>
                ) : null}

                {dossier.extendedOverview.leap ? (
                  <div className="dossier-subcard dossier-subcard--accent">
                    <div className="dossier-subkicker">
                      Evolutionary Leap · {dossier.extendedOverview.leap.timeAgo}
                    </div>
                    <p className="dossier-strong-line">{dossier.extendedOverview.leap.title}</p>
                    <p className="dossier-prose">{dossier.extendedOverview.leap.summary}</p>
                    <p className="dossier-prose-muted">
                      <strong>Impact:</strong> {dossier.extendedOverview.leap.impactOnLife}
                    </p>
                  </div>
                ) : null}

                {dossier.extendedOverview.journeyNotes.map((note, idx) => (
                  <div key={`${note.journeyTitle}-${idx}`} className="dossier-subcard">
                    <div className="dossier-subkicker">
                      Journey · {note.journeyTitle}
                    </div>
                    <p className="dossier-strong-line">{note.stopTitle}</p>
                    <p className="dossier-prose">{note.narrative}</p>
                    {note.highlightQuestion ? (
                      <p className="dossier-prose-muted">{note.highlightQuestion}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </details>
          ) : null}

          {dossier.deepTime ? (
            <details
              className="spotlight-detail-disclosure"
              data-testid="spotlight_accordion_stratigraphy"
            >
              <summary className="spotlight-detail-summary">
                <span className="spotlight-detail-summary-label">
                  Deep-Time &amp; Fossil Record
                </span>
                <span className="spotlight-detail-summary-badge">
                  {dossier.deepTime.stratigraphy?.stage ||
                    dossier.deepTime.ageSpanLabel ||
                    'Stratigraphy'}
                </span>
              </summary>
              <div className="spotlight-detail-body">
                {dossier.deepTime.stratigraphy ? (
                  <div className="ics-strat-card">
                    <span
                      className="ics-strat-swatch"
                      style={{ backgroundColor: dossier.deepTime.stratigraphy.icsColorHex }}
                      aria-hidden="true"
                    />
                    <div className="ics-strat-meta">
                      <div className="dossier-subkicker">ICS Chronostratigraphy</div>
                      <p className="dossier-strong-line">
                        {[
                          dossier.deepTime.stratigraphy.era,
                          dossier.deepTime.stratigraphy.period,
                          dossier.deepTime.stratigraphy.epoch,
                          dossier.deepTime.stratigraphy.stage,
                        ]
                          .filter((part, idx, arr) => part && arr.indexOf(part) === idx)
                          .join(' · ')}
                      </p>
                      {dossier.deepTime.ageSpanLabel ? (
                        <p className="dossier-prose-muted">{dossier.deepTime.ageSpanLabel}</p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {(dossier.deepTime.pbdbOccurrenceCount !== null ||
                  dossier.deepTime.pbdbChildTaxaCount !== null ||
                  dossier.deepTime.pbdbIntervalSpan !== null) ? (
                  <div className="dossier-stat-grid">
                    {dossier.deepTime.pbdbOccurrenceCount !== null ? (
                      <div className="dossier-stat-tile">
                        <span className="dossier-stat-value">
                          {dossier.deepTime.pbdbOccurrenceCount.toLocaleString('en-US')}
                        </span>
                        <span className="dossier-stat-label">PBDB Occurrences</span>
                      </div>
                    ) : null}
                    {dossier.deepTime.pbdbChildTaxaCount !== null ? (
                      <div className="dossier-stat-tile">
                        <span className="dossier-stat-value">
                          {dossier.deepTime.pbdbChildTaxaCount.toLocaleString('en-US')}
                        </span>
                        <span className="dossier-stat-label">PBDB Subclades</span>
                      </div>
                    ) : null}
                    {dossier.deepTime.pbdbIntervalSpan ? (
                      <div className="dossier-stat-tile">
                        <span className="dossier-stat-value dossier-stat-value--text">
                          {dossier.deepTime.pbdbIntervalSpan}
                        </span>
                        <span className="dossier-stat-label">PBDB Interval Span</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {dossier.deepTime.extinctionTime ? (
                  <div className="dossier-subcard">
                    <div className="dossier-subkicker">Extinction Horizon</div>
                    <p className="dossier-prose">{dossier.deepTime.extinctionTime}</p>
                  </div>
                ) : null}

                {dossier.deepTime.paleogeographySummary ? (
                  <div className="dossier-subcard">
                    <div className="dossier-subkicker">Paleogeographic Range</div>
                    <p className="dossier-prose">{dossier.deepTime.paleogeographySummary}</p>
                  </div>
                ) : null}

                {dossier.deepTime.discoveryLocation ? (
                  <div className="dossier-subcard">
                    <div className="dossier-subkicker">Key Fossil Regions</div>
                    <p className="dossier-prose">{dossier.deepTime.discoveryLocation}</p>
                  </div>
                ) : null}

                {dossier.deepTime.localities.length > 0 ? (
                  <div className="dossier-subcard">
                    <div className="dossier-subkicker">Reference Fossil Formations</div>
                    <ul className="dossier-trait-list">
                      {dossier.deepTime.localities.map((loc) => (
                        <li key={`${loc.formation}-${loc.ageMa}`}>
                          <strong>{loc.formation}</strong>
                          {loc.paleoContinent ? ` · ${loc.paleoContinent}` : ''}
                          {loc.ageMa > 0 ? ` (~${loc.ageMa >= 100 ? Math.round(loc.ageMa) : loc.ageMa} Ma)` : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {onOpenPaleoMapSheet ? (
                  <button
                    type="button"
                    className="dossier-action-btn"
                    onClick={onOpenPaleoMapSheet}
                  >
                    Open in PaleoMap
                  </button>
                ) : null}
              </div>
            </details>
          ) : null}

          {dossier.traitsAndBiodiversity ? (
            <details
              className="spotlight-detail-disclosure"
              data-testid="spotlight_accordion_traits"
            >
              <summary className="spotlight-detail-summary">
                <span className="spotlight-detail-summary-label">
                  Traits, Ecology &amp; Biodiversity
                </span>
                <span className="spotlight-detail-summary-badge">
                  {dossier.traitsAndBiodiversity.diagnosticTraits.length > 0
                    ? `${dossier.traitsAndBiodiversity.diagnosticTraits.length} ${
                        dossier.traitsAndBiodiversity.diagnosticTraits.length === 1 ? 'trait' : 'traits'
                      }`
                    : 'Metrics'}
                </span>
              </summary>
              <div className="spotlight-detail-body">
                {dossier.traitsAndBiodiversity.diagnosticTraits.length > 0 ? (
                  <div className="dossier-subcard">
                    <div className="dossier-subkicker">Additional Diagnostic Traits</div>
                    <ul className="dossier-trait-list">
                      {dossier.traitsAndBiodiversity.diagnosticTraits.map((trait) => (
                        <li key={trait}>{trait}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {dossier.traitsAndBiodiversity.splitContext ? (
                  <div className="dossier-subcard">
                    <div className="dossier-subkicker">
                      Major Evolutionary Fork · ~{dossier.traitsAndBiodiversity.splitContext.divergenceAgeMa} Ma
                    </div>
                    <p className="dossier-strong-line">
                      {dossier.traitsAndBiodiversity.splitContext.title}
                    </p>
                    <p className="dossier-prose">
                      {dossier.traitsAndBiodiversity.splitContext.geologicalContext}
                    </p>
                    <p className="dossier-prose-muted">
                      <strong>Living descendants:</strong>{' '}
                      {dossier.traitsAndBiodiversity.splitContext.livingDescendants}
                    </p>
                  </div>
                ) : null}

                <div className="dossier-stat-grid">
                  <div className="dossier-stat-tile">
                    <span className="dossier-stat-value">
                      {taxon.id === 'luca' || stepCountToLuca === 0 ? '0' : stepCountToLuca}
                    </span>
                    <span className="dossier-stat-label">Steps from LUCA</span>
                  </div>
                  <div className="dossier-stat-tile">
                    <span className="dossier-stat-value">{resolvedChildrenCount}</span>
                    <span className="dossier-stat-label">Immediate Subclades</span>
                  </div>
                  {dossier.traitsAndBiodiversity.gbifDescendantCount !== null ? (
                    <div className="dossier-stat-tile">
                      <span className="dossier-stat-value">
                        {dossier.traitsAndBiodiversity.gbifDescendantCount.toLocaleString('en-US')}
                      </span>
                      <span className="dossier-stat-label">GBIF Cataloged Taxa</span>
                    </div>
                  ) : null}
                  {dossier.traitsAndBiodiversity.inatObservationCount !== null ? (
                    <div className="dossier-stat-tile">
                      <span className="dossier-stat-value">
                        {dossier.traitsAndBiodiversity.inatObservationCount.toLocaleString('en-US')}
                      </span>
                      <span className="dossier-stat-label">iNaturalist Observations</span>
                    </div>
                  ) : null}
                </div>

                {(dossier.traitsAndBiodiversity.threatStatusLabels.length > 0 ||
                  dossier.traitsAndBiodiversity.habitatBiomes.length > 0) ? (
                  <div className="dossier-chip-row">
                    {dossier.traitsAndBiodiversity.threatStatusLabels.map((status) => (
                      <span key={status} className="dossier-info-chip dossier-info-chip--status">
                        {status}
                      </span>
                    ))}
                    {dossier.traitsAndBiodiversity.habitatBiomes.map((biome) => (
                      <span key={biome} className="dossier-info-chip">
                        {biome}
                      </span>
                    ))}
                  </div>
                ) : null}

                <button
                  type="button"
                  className="dossier-action-btn"
                  onClick={onOpenLineageSheet}
                >
                  View Full LUCA Cladogram
                </button>
              </div>
            </details>
          ) : null}

          {dossier.externalLinks.length > 0 ? (
            <details
              className="spotlight-detail-disclosure"
              data-testid="spotlight_accordion_sources"
            >
              <summary className="spotlight-detail-summary">
                <span className="spotlight-detail-summary-label">
                  Scientific Sources &amp; Databases
                </span>
                <span className="spotlight-detail-summary-badge">
                  {dossier.externalLinks.length}{' '}
                  {dossier.externalLinks.length === 1 ? 'link' : 'links'}
                </span>
              </summary>
              <div className="spotlight-detail-body">
                <div className="dossier-source-links">
                  {dossier.externalLinks.map((link) => (
                    <a
                      key={link.id}
                      className="dossier-source-link-card"
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span className="dossier-source-link-text">
                        <strong>{link.label}</strong>
                        <span>{link.subtitle}</span>
                      </span>
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M15 3h6v6" />
                        <path d="M10 14 21 3" />
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                      </svg>
                    </a>
                  ))}
                </div>
              </div>
            </details>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
