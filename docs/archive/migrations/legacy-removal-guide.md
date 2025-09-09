# Legacy Compatibility Removal Plan

This guide documents how to phase out legacy compatibility paths once migrations complete. It pairs with CI checks that block new legacy markers and feature flags to disable old code at runtime/build.

## Scope

- Legacy encryption (CBC/XOR fallbacks)
- Legacy tables/columns and compatibility adapters
- Legacy service shims and original implementations left for reference

## Controls

- CI: `legacy-check` workflow runs `npm run check:legacy` to prevent new markers.
- Feature flags: `NO_LEGACY_*` envs gate runtime access to legacy code.
- Baseline: `.legacy-baseline.json` records current occurrences to avoid noisy CI until cleanup finishes.

## Flags

- `NO_LEGACY_ENCRYPTION=1`: disable legacy decryption/key migration paths; app fails fast if legacy data detected.
- `NO_LEGACY_TABLES=1`: disallow reads/writes against legacy tables; require migrated schema.
- `NO_LEGACY_COMPAT=1`: disable miscellaneous adapters and shims (broad kill switch).

## Rollout Strategy

1. Baseline
   - Commit baseline with current markers: `.legacy-baseline.json`.
   - Keep CI green by ensuring no new markers land.

2. Incremental removal
   - Module-by-module, guard legacy code with feature flags. Example:
     ```ts
     import { NO_LEGACY_ENCRYPTION } from '@utils/featureFlags';
     if (NO_LEGACY_ENCRYPTION) throw new Error('Legacy encryption disabled');
     ```
   - Write migrations and integration tests. Remove guarded branches once traffic proves safe.

3. Enforce
   - Flip flags in CI/staging builds. Monitor logs and error rates.
   - Remove dead code paths and update `.legacy-baseline.json` via `npm run legacy:baseline:update`.

4. Cleanup
   - Delete files under `original/` or with `legacy` adapters.
   - Remove flags that are permanently enforced.

## Developer Commands

- Update baseline after removals:
  ```bash
  npm run legacy:baseline:update
  ```
- Local scan (fail on new):
  ```bash
  npm run check:legacy
  ```

## PR Checklist

- Added/updated migrations; tested up/down.
- Wrapped any remaining legacy branches behind `NO_LEGACY_*` flags.
- No new legacy markers introduced.
- Updated baseline if removals occurred.


