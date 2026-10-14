# Clade Explorer — Declarative Project Rules

## Always-On Constraints

- **TypeScript Strict Mode** MUST remain enabled (`"strict": true` in `tsconfig.json`); never introduce `any` types for scientific API payloads.
- **External Network Requests** MUST go exclusively through `src/services/scientificApiClient.ts` so the hostname allowlist, timeout controller, local cache, and provenance log are never bypassed.
- **Content Security Policy (CSP)** in `index.html` MUST NOT be weakened with `*` wildcards in `connect-src` or `script-src`.
- **Scientific Grounding**: Never invent taxonomic ranks, divergence dates, or fossil coordinates; always source from `src/data/canonicalSplits.ts` or verified responses from Paleobiology Database (`paleobiodb.org`), Open Tree of Life (`api.opentreeoflife.org`), GPlates (`gws.gplates.org`), Macrostrat (`macrostrat.org`), or PhyloPic (`api.phylopic.org`).
- After modifying `src/types/` or `src/services/`, always run the `/dev-verify` workflow (`.agent/workflows/dev-verify.md`).
