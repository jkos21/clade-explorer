import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import type { ScientificProvenanceEntry } from '../../services/contracts.ts';
import {
  clearLastSavedCrashReport,
  copyTextToClipboard,
  getLastSavedCrashReport,
  type CapturedCrashReport,
} from '../../services/crashDiagnostics.ts';
import { ALLOWED_SCIENTIFIC_HOSTS } from '../../services/scientificApiClient.ts';

export interface AboutProvenanceSheetProps {
  provenanceLedger: readonly ScientificProvenanceEntry[];
  allowedHosts?: readonly string[];
  seedTaxonCount: number;
  absorbedTaxonCount: number;
  onRefreshApp?: () => void;
  onClearCache: () => void;
  onDismiss: () => void;
}

export function AboutProvenanceSheet({
  provenanceLedger,
  allowedHosts,
  seedTaxonCount,
  absorbedTaxonCount,
  onRefreshApp,
  onClearCache,
  onDismiss,
}: AboutProvenanceSheetProps): ReactElement {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [savedCrash, setSavedCrash] = useState<CapturedCrashReport | null>(() =>
    getLastSavedCrashReport(),
  );
  const [crashCopyStatus, setCrashCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (typeof dialog.showModal === 'function' && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Ignore in SSR/unsupported DOM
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

    if (!('closedBy' in HTMLDialogElement.prototype)) {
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

  const hostsList = allowedHosts ?? Array.from(ALLOWED_SCIENTIFIC_HOSTS);

  return (
    <dialog
      ref={dialogRef}
      className="pwa-dialog-sheet"
      aria-labelledby={headingId}
      data-testid="about_provenance_sheet"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
      style={{
        padding: 0,
        border: '1px solid var(--bio-outline, #c4d5cc)',
        borderRadius: '22px',
        backgroundColor: 'var(--bio-surface, #ffffff)',
        color: 'var(--bio-on-surface, #131d18)',
        width: 'min(96vw, 820px)',
        maxHeight: '90dvh',
        overflow: 'hidden',
        margin: 'auto',
      }}
    >
      <div
        className="modal-surface"
        style={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '90dvh',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 18px',
            borderBottom: '1px solid var(--bio-outline, #c4d5cc)',
          }}
        >
          <div>
            <h1
              id={headingId}
              style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}
            >
              ℹ️ About, Legal Disclaimers &amp; Scientific Provenance
            </h1>
            <p
              style={{
                margin: '2px 0 0',
                fontSize: '0.78rem',
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              100% static client-side PWA • {seedTaxonCount} curated seed taxa •{' '}
              {absorbedTaxonCount} absorbed online taxa
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close About and Provenance"
            data-testid="close_about_sheet_button"
            style={{
              minWidth: '48px',
              minHeight: '48px',
              borderRadius: '12px',
              border: '1px solid var(--bio-outline, #c4d5cc)',
              backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
              color: 'var(--bio-on-surface, #131d18)',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </header>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '16px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          {/* 1. Educational Use, No Warranty & Wildlife Safety Disclaimers */}
          <section
            aria-label="Educational Use, Warranty, and Wildlife Safety Disclaimer"
            style={{
              backgroundColor: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
              borderRadius: '14px',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800 }}>
              ⚠️ Educational Use, No Warranty &amp; Wildlife Safety Disclaimer
            </h2>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
              Clade Explorer is provided strictly for{' '}
              <strong>educational and informational purposes</strong> on an{' '}
              <strong>&ldquo;as is&rdquo;</strong> basis,{' '}
              <strong>without warranty of any kind</strong> (express or implied).
              There is{' '}
              <strong>
                no guarantee of scientific accuracy, completeness, or current taxonomic consensus
              </strong>
              .
            </p>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
              <strong>Not for safety, medical, or wildlife-identification decisions:</strong>{' '}
              never rely on this application to identify wild organisms.{' '}
              <strong>
                Do not eat, forage, or handle wildlife (including plants, fungi, animals, or microbes) based on this app.
              </strong>
            </p>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
              <strong>Agentic development &amp; verification note:</strong> Built through human-directed, spec-driven agentic software engineering with automated test and Content Security Policy gates. I am not an expert in mathematics, physics, or evolutionary biology, and the formulas, paleogeographic projections, and phylogenetic algorithms used in this app have not been independently verified by domain experts.
            </p>
          </section>

          {/* 2. Privacy & Network Transparency */}
          <section
            aria-label="Privacy and Direct Scientific API Notice"
            style={{
              backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
              borderRadius: '14px',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800 }}>
              🔒 Privacy &amp; Network Transparency
            </h2>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
              This is a 100% static client-side application with{' '}
              <strong>
                zero cookies, zero third-party analytics or tracking scripts, zero user accounts, and zero personal data (PII) collection
              </strong>
              . Discovery progress, bookmarks, and cached taxonomic lookups are stored solely in your browser&apos;s local storage.
            </p>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
              Switching top-level modes may emit a cookieless first-party ping (<code>/_feature/*</code>, deduplicated per page load); details are documented in the{' '}
              <a
                href="https://kosterman.com/privacy.html"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--bio-primary, #1b6b4a)', fontWeight: 600 }}
              >
                kosterman.com Privacy Notice
              </a>
              .
            </p>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
              When you search or resolve taxa online, your browser{' '}
              <strong>contacts the listed public scientific APIs directly</strong>{' '}
              (those external services receive standard HTTP request metadata such as your visitor IP address). Requests honor API timeouts and rate limits via debouncing and local caching.
            </p>
          </section>

          {/* 3. MIT License, Third-Party Content Ownership & Attributions */}
          <section
            aria-label="Licensing and Third-Party Content Attributions"
            style={{
              backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
              borderRadius: '14px',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800 }}>
              ⚖️ Licensing, Third-Party Content Ownership &amp; Attributions
            </h2>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>
              Application source code is licensed under the{' '}
              <strong>MIT License</strong>. All third-party taxonomic records, fossil occurrences, maps, and media remain the property of their respective creators and repositories and are displayed with per-item licenses and attributions:
            </p>
            <ul
              style={{
                margin: 0,
                paddingLeft: '18px',
                fontSize: '0.78rem',
                lineHeight: 1.45,
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              <li>
                <strong>iNaturalist:</strong> Open-licensed photos only (CC0, CC-BY, CC-BY-NC; All-Rights-Reserved photos with null license are excluded).
              </li>
              <li>
                <strong>GBIF Backbone Taxonomy:</strong> Taxonomic hierarchy &amp; nomenclature (CC0 / CC-BY).
              </li>
              <li>
                <strong>Wikipedia &amp; Wikimedia Commons:</strong> Encyclopedic summaries and media with extracted <code>extmetadata</code> artist &amp; license tags (CC BY-SA / Public Domain).
              </li>
              <li>
                <strong>Paleobiology Database (PBDB):</strong> Stratigraphic ranges &amp; fossil paleocoordinates (CC BY 4.0).
              </li>
              <li>
                <strong>Open Tree of Life (OTOL v3):</strong> Synthetic tree MRCA &amp; TNRS verification (CC0).
              </li>
              <li>
                <strong>GPlates Web Service &amp; Macrostrat:</strong> Plate coastline reconstructions &amp; chronostratigraphy (CC BY 4.0).
              </li>
              <li>
                <strong>PhyloPic &amp; Curated Silhouettes:</strong> Organism silhouettes (CC0 / CC-BY / CC0 1.0).
              </li>
              <li>
                <strong>Bundled Featured Taxon Media (<code>/images/taxa/</code>):</strong> Curated open-license Wikimedia Commons photography (Public Domain, CC BY-SA 2.5/3.0/4.0 with per-file artist &amp; license attribution) and original CC0 1.0 Clade Explorer editorial paleoart reconstructions for extinct/microscopic taxa.
              </li>
            </ul>
            <p
              style={{
                margin: 0,
                fontSize: '0.76rem',
                color: 'var(--bio-on-surface-variant, #405349)',
              }}
            >
              Independent open-source project with no Google, Android, or Google Play endorsement or affiliation.
            </p>
          </section>

          {/* 4. Allowlisted Hosts (14 HTTPS Hosts) */}
          <section
            aria-label="Allowlisted Scientific Hosts"
            style={{
              border: '1px solid var(--bio-outline, #c4d5cc)',
              borderRadius: '14px',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <h2 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800 }}>
              🛡️ Strict HTTPS Host Allowlist ({hostsList.length} Hosts)
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {hostsList.map((host) => (
                <code
                  key={host}
                  style={{
                    backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                    borderRadius: '8px',
                    padding: '4px 8px',
                    fontSize: '0.74rem',
                  }}
                >
                  {host}
                </code>
              ))}
            </div>
          </section>

          {/* 5. Last Captured Crash Report (if any) */}
          {savedCrash && (
            <section
              aria-label="Last Captured Crash Report"
              style={{
                border: '1px solid var(--extinct-text, #be123c)',
                borderRadius: '14px',
                padding: '14px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                backgroundColor: 'var(--extinct-bg, rgba(244, 63, 94, 0.08))',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800 }}>
                  🩺 Last Captured Crash Report
                </h2>
                <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                  {savedCrash.payload.ts}
                </span>
              </div>
              <div style={{ fontSize: '0.78rem', wordBreak: 'break-word' }}>
                <strong>{savedCrash.payload.name}:</strong> {savedCrash.payload.message}
              </div>
              <textarea
                aria-label="Last saved Base64 crash report"
                readOnly
                rows={2}
                value={savedCrash.encoded}
                onFocus={(e) => e.currentTarget.select()}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  borderRadius: '8px',
                  border: '1px solid var(--bio-outline, #c4d5cc)',
                  backgroundColor: 'var(--bio-surface, #ffffff)',
                  color: 'var(--bio-on-surface, #131d18)',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: '0.68rem',
                  padding: '6px',
                  resize: 'none',
                  wordBreak: 'break-all',
                }}
              />
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="about_copy_crash_report_button"
                  onClick={() => {
                    void copyTextToClipboard(savedCrash.encoded).then((ok) => {
                      setCrashCopyStatus(ok ? 'copied' : 'failed');
                    });
                  }}
                  style={{
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--bio-primary, #047857)',
                    backgroundColor: 'var(--bio-primary-container, #d1fae5)',
                    color: 'var(--bio-on-primary-container, #064e3b)',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  {crashCopyStatus === 'copied'
                    ? '✓ Copied Crash Report'
                    : crashCopyStatus === 'failed'
                      ? 'Select & Copy Above'
                      : '📋 Copy Crash Report (Base64)'}
                </button>
                <button
                  type="button"
                  data-testid="about_clear_crash_report_button"
                  onClick={() => {
                    clearLastSavedCrashReport();
                    setSavedCrash(null);
                    setCrashCopyStatus('idle');
                  }}
                  style={{
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid var(--bio-outline, #c4d5cc)',
                    backgroundColor: 'transparent',
                    color: 'var(--bio-on-surface, #131d18)',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                  }}
                >
                  Dismiss Report
                </button>
              </div>
            </section>
          )}

          {/* 6. Local Cache Controls & Live Provenance Ledger */}
          <section
            aria-label="Live Scientific Provenance Ledger"
            style={{
              border: '1px solid var(--bio-outline, #c4d5cc)',
              borderRadius: '14px',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '0.94rem', fontWeight: 800 }}>
                  📜 Live Provenance Ledger ({provenanceLedger.length} entries)
                </h2>
                <div
                  style={{
                    fontSize: '0.76rem',
                    color: 'var(--bio-on-surface-variant, #405349)',
                  }}
                >
                  Seed taxa: {seedTaxonCount} • Absorbed online taxa: {absorbedTaxonCount}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    if (onRefreshApp) {
                      onRefreshApp();
                    } else if (typeof window !== 'undefined') {
                      window.location.reload();
                    }
                  }}
                  data-testid="refresh_app_button"
                  style={{
                    minHeight: '48px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--bio-primary, #047857)',
                    backgroundColor: 'var(--bio-primary-container, #d1fae5)',
                    color: 'var(--bio-on-primary-container, #064e3b)',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  ↻ Refresh App
                </button>

                <button
                  type="button"
                  onClick={onClearCache}
                  data-testid="clear_local_cache_button"
                  style={{
                    minHeight: '48px',
                    padding: '0 14px',
                    borderRadius: '12px',
                    border: '1px solid var(--extinct-text, #be123c)',
                    backgroundColor: 'var(--extinct-bg, rgba(244, 63, 94, 0.12))',
                    color: 'var(--extinct-text, #be123c)',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  Clear Local Cache
                </button>
              </div>
            </div>

            {provenanceLedger.length === 0 ? (
              <p
                style={{
                  margin: 0,
                  fontSize: '0.8rem',
                  fontStyle: 'italic',
                  color: 'var(--bio-on-surface-variant, #405349)',
                }}
              >
                No live scientific API requests recorded in this session yet. Running entirely on offline curated seed datasets.
              </p>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                  maxHeight: '240px',
                  overflowY: 'auto',
                }}
              >
                {provenanceLedger.map((entry) => (
                  <div
                    key={entry.id}
                    style={{
                      backgroundColor: 'var(--bio-surface-variant, #e8f1ec)',
                      borderRadius: '10px',
                      padding: '8px 10px',
                      fontSize: '0.74rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                        fontWeight: 700,
                      }}
                    >
                      <span>
                        {entry.sourceApi} • {entry.status.toUpperCase()} •{' '}
                        {entry.fromCache ? 'Cache' : 'Network'} ({entry.latencyMs} ms)
                      </span>
                      <span>{entry.license}</span>
                    </div>
                    <div
                      style={{
                        wordBreak: 'break-all',
                        color: 'var(--bio-on-surface-variant, #405349)',
                      }}
                    >
                      {entry.requestUrl}
                    </div>
                    {entry.notes && (
                      <div style={{ fontStyle: 'italic' }}>{entry.notes}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </dialog>
  );
}
