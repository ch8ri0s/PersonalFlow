# ADR-0066: Hidden sources are a build-time list enforced at every startup site

**Status:** Accepted
**Date:** 2026-12-08
**PR:** #1144

## Context

The Contact-Focused Release hides Gmail, the LinkedIn extension, calendar and Outlook for every user (AD-31, FR-L7, FR-L8). Until now these started on every launch: plugins ran `onLoad` (schedulers, OAuth routes, IPC channels), core handler groups registered, and startup backfills and scans touched them. `PluginRegistry` decided from a per-plugin `plugin.<name>.enabled` setting that defaults to enabled, so a stored `enabled=true` could bring a hidden source back.

## Decision

- One constant, `HIDDEN_SOURCES` in `src/shared/hiddenSources.ts` (gmail, linkedin, calendar, outlook), is the only source of truth. It is pure (no node or electron imports), so the renderer can read it too. It is not a user setting.
- `PluginRegistry` takes a `{ hidden }` constructor option from the composition root (`integration-services.ts`). It checks the list before building a `PluginContext` and before reading the `enabled` setting. A hidden plugin stays registered with the new status `hidden` and gets no health row.
- Core handler groups for hidden sources (`kg:linkedin-tab:*`, `kg:workflow:runEmailTagExtraction`) are not registered. Provenance and strength handlers stay.
- Other startup sites read the same list: external connector loading (connectors named after a hidden source or with `sourceType: 'calendar'`), the deep Gmail pre-scan, the consent backfill (no Gmail grandfathering) and the shared OAuth callback server (port 8080).
- `OAuthRedirectHandler` is resolved lazily on first OAuth use, so the custom OAuth scheme and `open-url` listener are not registered while every OAuth plugin is hidden.
- Hidden code stays in the tree. No migration, and no data is touched.
- Release gate (AD-20): `tests/unit/architecture/hidden-sources-boot.test.ts` boots the real handler registration and the real `PluginRegistry`, enumerates channels, and asserts that no hidden family is registered, with a negative control that mocks the list empty.

## Consequences

- A hidden source cannot be re-enabled by settings. Bringing one back is a code change to the list.
- `PluginStatus` gains `'hidden'`, so exhaustive switches must handle it and consumers that treat any non-`loaded` status as a failure must skip it. Consumers that check `getPlugin('gmail')?.status === 'loaded'` keep working, because hidden plugins stay registered.
- Existing suites that pin Gmail, LinkedIn or calendar behaviour must run with the list switched off (`tests/helpers/hiddenSourcesMock.ts`).
- The renderer still calls some unregistered channels until stories 89.2 and 89.3 land. The `pflow` CLI `detectMode()` reports `standalone` because it pings a LinkedIn route that no longer answers.
- Withdrawing consent and credentials for already-connected hidden sources is left to the upgrade runner (AD-32).

## Alternatives considered

- Keep the per-plugin `enabled` setting and default it to false: rejected, because a stored value can override it.
- Remove the hidden code: rejected, because the product must be able to bring these sources back later.
