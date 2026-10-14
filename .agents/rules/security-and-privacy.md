# Security, Privacy & Observability Rules

## 1. Network Boundary & Content Security Policy

1. **Strict Origin Allowlist**: All runtime network requests are restricted to the `ALLOWED_SCIENTIFIC_HOSTS` set in `src/services/scientificApiClient.ts`:
    1. `paleobiodb.org` (Paleobiology Database Data Service v1.2)
    1. `api.opentreeoflife.org` (Open Tree of Life API v3)
    1. `gws.gplates.org` (GPlates Web Service tectonic reconstructions)
    1. `api.phylopic.org` and `images.phylopic.org` (PhyloPic v2 silhouettes)
    1. `macrostrat.org` (Macrostrat chronostratigraphic intervals)
    1. `api.gbif.org` (GBIF Backbone Taxonomy)
    1. `en.wikipedia.org` and `upload.wikimedia.org` (CC-BY-SA summaries and thumbnails)
1. **Zero Credentials / Zero Tracking**: Do not introduce API keys, cookies, `localStorage` tracking identifiers, or third-party telemetry SDKs.
1. **Request Isolation**: Every `fetch` request in `scientificApiClient.ts` must attach an `AbortSignal.timeout(8000)` guard and sanitize query parameters via `URLSearchParams`.

## 2. Ease of Troubleshooting & Auditability

1. **Provenance Ledger**: Every data fetch must append a `ProvenanceRecord` containing `id`, `sourceApi`, `requestUrl`, `status`, `latencyMs`, `fromCache`, and `timestampIso` to the in-memory audit ring buffer so the user can inspect or export network activity at any time.
1. **Graceful Offline Degradation**: If an external endpoint times out or is unreachable, the client must never throw an unhandled UI crash; it must fall back to local cache or `src/data/canonicalSplits.ts` and surface a clear status badge in the Diagnostics drawer.
