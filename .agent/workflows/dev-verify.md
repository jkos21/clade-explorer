---
description: Typechecks, validates canonical clade data, and builds the Clade Explorer bundle
---

Run this workflow after modifying TypeScript domain models, canonical seed data, API services, or UI components to verify build and type integrity.

# Steps

1. **Typecheck, run `node:test` suite, and build the Vite bundle in one step** (output is terse on success; failures print the failing test name and assertion):
// turbo
   - run_command: npm run verify

1. **If a test fails**, rerun with full per-test output to locate it:
   - run_command: npm run test:spec
