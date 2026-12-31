# Security, Privacy & Observability Rules

## 1. Network Boundary & Content Security Policy

1. **Strict Origin Allowlist (14 HTTPS Hosts)**: All runtime network requests are restricted to the `ALLOWED_SCIENTIFIC_HOSTS` set in `src/services/scientificApiClient.ts` (9 JSON API hosts + 5 media CDN hosts):
    1. `api.inaturalist.org` (iNaturalist Taxa & Observations API, CC0/CC-BY/CC-BY-NC photos with `license_code != null`)
    1. `api.gbif.org` (GBIF Backbone Taxonomy)
    1. `en.wikipedia.org` (MediaWiki Action API `pageimages` with `pilicense=free` and `origin=*`)
    1. `commons.wikimedia.org` (Wikimedia Commons search & `extmetadata` license/artist tags with `origin=*`)
    1. `paleobiodb.org` (Paleobiology Database Data Service v1.2)
    1. `api.opentreeoflife.org` (Open Tree of Life API v3 TNRS & MRCA)
    1. `gws.gplates.org` (GPlates Web Service tectonic reconstructions)
    1. `api.phylopic.org` (PhyloPic v2 silhouettes API)
    1. `macrostrat.org` (Macrostrat chronostratigraphic intervals)
    1. `upload.wikimedia.org` (Wikimedia Commons media CDN)
    1. `thumb.wikimedia.org` (Allowlisted Wikimedia thumbnail host; rewrite runtime `<img>` URLs to `upload.wikimedia.org` via `normalizeWikimediaImageUrl` while CloudFront's HTTP CSP header lacks it)
    1. `images.phylopic.org` (PhyloPic silhouettes CDN)
    1. `inaturalist-open-data.s3.amazonaws.com` (iNaturalist open-data media CDN)
    1. `static.inaturalist.org` (iNaturalist static media CDN)
1. **HTTP CSP Header vs. `<meta>` CSP Intersection**: Browsers enforce the *intersection* of CloudFront's HTTP `Content-Security-Policy` response header and `index.html`'s `<meta>` CSP. Never rely on a host appearing only in `index.html`—either update CloudFront's Response Headers Policy first or canonicalize runtime URLs to hosts permitted by both.
1. **Strict Open-License Media Only**: Never include ARR or unlicensed media. Require `pilicense=free` on MediaWiki `pageimages` calls, `license_code != null` on iNaturalist photos, verified CC/PD `extmetadata` on Commons files, and visible per-item license/attribution captions.
1. **Zero Credentials / Zero Third-Party Tracking**: Zero cookies, zero third-party analytics/tracking scripts. Do not introduce API keys, cookies, `localStorage` tracking identifiers, or third-party telemetry SDKs (only cookieless, per-page-load deduplicated first-party `/_feature/*` mode pings via `src/services/featurePing.ts` are permitted). Never send custom `User-Agent` headers in browser `fetch()` requests.
1. **Request Isolation**: Every `fetch` request in `scientificApiClient.ts` must attach an `AbortSignal.timeout` guard (8,000 ms default, 10,000 ms for GPlates/OTOL) and sanitize query parameters via `URLSearchParams`.

## 2. Ease of Troubleshooting & Auditability

1. **Provenance Ledger**: Every data fetch must append a `ScientificProvenanceEntry` containing `id`, `sourceApi`, `requestUrl`, `status`, `latencyMs`, `fromCache`, `license`, and `timestampIso` to the bounded in-memory audit ring buffer so the user can inspect or clear cached activity at any time inside `AboutProvenanceSheet` (`?sheet=about`).
1. **Graceful Offline Degradation**: If an external endpoint times out or is unreachable, the client must never throw an unhandled UI crash; it must fall back to local cache or `src/data/seedTaxa/` + `src/data/canonicalSplits.ts` and surface clear status inside `AboutProvenanceSheet`.
