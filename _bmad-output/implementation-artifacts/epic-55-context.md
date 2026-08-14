# Epic 55 Context: Freshness Cockpit

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Today PersonalFLOW has no way to tell a user which contacts have gone stale: there's no real "last verified" signal, the reconnect-suggestions UI calls a backend that doesn't exist, the contact list's "sort by last interaction" hardcodes NULL, and job changes are invisible until the user notices manually. Epic 55 makes staleness visible and actionable: a genuine `last_verified_at` timestamp distinct from `updated_at`, a working ranked reconnect-suggestions backend, staleness surfaced in the list/dashboard/re-check queue, real Gmail/Calendar-derived interaction timestamps, and job-change hints from sender-domain mismatches. Every signal produces an actionable suggestion — never a silent field edit. Parallel-eligible any time after Epic 50 (its value doesn't depend on Epic 52/53/54 sync infrastructure).

## Stories

- Story 55.1: `last_verified_at` — a real verification timestamp, independent of `updated_at`
- Story 55.2: Reconnect Suggestions — wire a real backend to the existing dead `EngagementSuggestionsTab` UI
- Story 55.3: Staleness surfaced in contact list sort/filter, dashboard tile, and a re-check queue
- Story 55.4: Interaction timestamps incrementally derived from Gmail scans and Calendar sync
- Story 55.5: `contact_list_cache`'s hardcoded `last_interaction_date` becomes real, sortable data
- Story 55.6: Job-change hints from sender-domain mismatches, routed into the Review Inbox

## Requirements & Constraints

- `last_verified_at` must update only on genuine verification events (embedded LinkedIn tab check — change applied or no-change, extension capture, explicit user "verified" mark) — never on note/tag/unrelated-field edits. A regression test must prove `updated_at` and `last_verified_at` move independently.
- Existing `linkedin_diff_checked_at` / `linkedin_diff_applied` observations backfill initial `last_verified_at` values via the story's migration.
- Reconnect-suggestion ranking reuses the existing exponential recency decay (`SuggestionScoringService`, 90-day half-life) over verification + interaction recency; ranking must degrade gracefully to verification-only when interaction data (55.4) isn't yet present — no hard dependency ordering between 55.2 and 55.4.
- Staleness sort/filter must render in <200ms at 5k contacts (NFR-AR5); blocking/index-backed, no full-table scans.
- The outdated-info insight (`InsightsService`) must key off `last_verified_at`, not `updated_at`.
- Interaction-timestamp writes (55.4) must be incremental — no full-cache invalidation per message — and idempotent (re-scanning the same period must not regress a timestamp). Each write carries source provenance (`gmail`/`calendar`).
- `last_interaction_date` sort must place never-interacted contacts last, not first.
- Job-change hints never auto-edit: free-mail domains (gmail, outlook, etc.) and known-alias domains never trigger a hint; duplicate hints for the same contact+domain coalesce; dismissing a hint writes a suppression; accepting routes into the 55.3 re-check queue.
- All new IPC surfaces: snake_case backend / camelCase frontend transform (NFR-AR6); i18n keys for all user-facing strings; a11y checklist (staleness must never be conveyed by color alone).
- Every new `kg:*` IPC channel updates both the contract-integrity snapshot and the handler-count test in the same PR (MEMORY.md rule, called out explicitly for 55.2).
- Local-first/privacy (NFR-AR1): Gmail/Calendar interaction-derived data stays on-device by default, same as the rest of the KG.

## Technical Decisions

- Job-change hints and reconnect/re-check actions are actionable **events**, not silent writes — they land in the existing unified Review Inbox / Activity Center (Epic 15 surface) as typed accept/reject cards (UX-DR7). No epic, including this one, introduces a new bespoke inbox.
- `EngagementSuggestionsTab` and `getEngagementSuggestions` already exist in the frontend calling a non-existent backend — 55.2 is "build the missing backend for a dead UI," not new UI work.
- `ContactListService.ts:121-122` currently hardcodes `NULL as last_interaction_date` in `contact_list_cache` — 55.5 replaces that with real data from 55.4, updated incrementally.
- Job-change detection (55.6) compares sender email domain against the KG's current company record for the matched contact; evidence (sender domain, current company) is attached to the suggestion, never used to auto-edit the record.

## Cross-Story Dependencies

- 55.1 is the foundation: 55.2 and 55.3 both consume `last_verified_at`.
- 55.4 feeds 55.5 (cache population) and strengthens 55.2's ranking once available, but 55.2 must ship functional without it.
- 55.6 depends on 55.4's Gmail-scan pipeline (sender-domain signal) and completes into 55.3's re-check queue on accept.
- Soft-depends on Epic 50: extension verify events and embedded-tab check timestamps that 55.1 consumes already exist from Epic 50.
- Complementary to Epic 47 (cloud/VIP job-change monitoring via Parallel) — distinct mechanism and consent surface, but both feed the same `works_at` rotation and suggestion inbox; keep them separate.
- Feeds Epic 49: the `stale_interaction` gap signal in Profile Gap Analysis is a consumer of this epic's `last_verified_at`/interaction data — share definitions rather than duplicating them.
- Complementary to Epic 59 (LinkedIn DMA connector): 59's snapshot-diff job-change events and 55.6's email-domain hints are coalesced into the same event surface, not competing mechanisms.
