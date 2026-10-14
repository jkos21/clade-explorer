---
description: Typechecks, validates canonical clade data, and builds the Clade Explorer bundle
---

Run this workflow after modifying TypeScript domain models, canonical seed data, API services, or UI components to verify build and type integrity.

# Steps

1. **Typecheck TypeScript sources**:
// turbo
   - run_command: npm run typecheck

1. **Run unit and domain validation tests**:
// turbo
   - run_command: npm test

1. **Verify production Vite bundle**:
// turbo
   - run_command: npm run build
