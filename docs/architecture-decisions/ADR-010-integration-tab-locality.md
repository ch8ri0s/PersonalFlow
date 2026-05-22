# ADR-010: Integration Tab Locality — Per-Integration Sub-Directory

**Status:** Accepted
**Date:** 2026-05-18
**PR:** TBD (this PR)
**Related:** ADR-006 (Data Connector Architecture) · ADR-007 (Host-Governed Connector Runtime)

## Context

Story 44 (LinkedIn Tab) ships an in-app browsing surface for a specific integration: an embedded `WebContentsView` with chrome (URL indicator, Save URL, Sign out), a "Check for updates" diff panel, and lifecycle plumbing for attach/detach/resize/sign-in detection.

By 2026-05-17, that surface had fanned out across six files in `src/renderer/src/components/ContactDetail/tabs/`:

| File | Role | Size |
| --- | --- | --- |
| `LinkedInTab.tsx` | Component shell | 14 KB |
| `LinkedInTabCheckUpdatesPanel.tsx` | Diff preview UI | 10 KB |
| `useLinkedInTabController.ts` | Composing controller hook | 16 KB |
| `useLinkedInTabCheckUpdates.ts` | Check-updates sub-hook | 8 KB |
| `useLinkedInTabSaveAndSearch.ts` | Save-URL / search sub-hook | 6 KB |
| `linkedinProfileUrlPattern.ts` | URL pattern constant | 454 B |

Compare: `ContactInfoTab.tsx` is one 4.6 KB file. The split was forced by ESLint's `max-lines-per-function: 150` / `max-lines` limits during Stories 44.2 / 44.3 / 44.4 — each sub-hook file documents in its header that it was extracted to keep the parent under budget.

ADR-006 names Gmail, Outlook, HubSpot, and Salesforce as in-scope integrations. Each will likely warrant an in-app tab with comparable shell + chrome + diff plumbing. Without a convention, the temptation will be to copy LinkedIn's six-file split into `tabs/GmailTab.tsx`, `tabs/useGmailTabController.ts`, etc. — pushing the six-files-per-integration pattern into the flat `tabs/` directory N times.

Two concrete problems show up first:

1. **Discoverability** — a bug in "the LinkedIn diff flow" has six possible homes scattered alphabetically alongside `ContactInfoTab.tsx` and `CompanyTab.tsx`. Tab vs. plumbing vs. URL pattern aren't visually grouped.
2. **Replication friction** — when a second integration tab arrives, the author must re-derive the file split. Without a template, expect drift (different naming, different sub-hook decomposition).

## Decision

**Colocate per-integration tab files into `tabs/<integration>/` sub-directories.**

```
src/renderer/src/components/ContactDetail/tabs/
├── ContactInfoTab.tsx          ← simple, integration-agnostic tab
├── linkedin/                   ← all LinkedIn-specific surface
│   ├── LinkedInTab.tsx
│   ├── LinkedInTabCheckUpdatesPanel.tsx
│   ├── useLinkedInTabController.ts
│   ├── useLinkedInTabCheckUpdates.ts
│   ├── useLinkedInTabSaveAndSearch.ts
│   └── linkedinProfileUrlPattern.ts
└── gmail/                      ← future
    └── ...
```

### Rules

1. **One sub-directory per integration.** Folder name = lowercase, kebab-case if multi-word (`mac-contacts`, not `macContacts`).
2. **The tab component is the public surface.** `tabs/<integration>/<Integration>Tab.tsx` exports the React component imported by `ContactDetail/index.ts`.
3. **Everything else is private to the directory.** Hooks, panels, URL patterns, types — all internal. Other tabs / integrations MUST NOT import across sibling integration directories.
4. **Tests mirror the production layout.** `tests/unit/renderer/components/ContactDetail/<integration>/` for unit tests scoped to one integration.

### What this ADR does NOT mandate

- **The internal file split.** LinkedIn's six-file decomposition was a forced consequence of the project's line budgets. Future tabs may need fewer or more files. This ADR cares only about the *boundary* (the integration directory), not its contents.
- **A "one composing hook" pattern.** A single `useLinkedInTab()` composing the three sub-hooks would be cleaner, but reaching it requires either relaxing line budgets or extracting pure helpers — out of scope. Revisit when the second integration tab gives us a real N=2.
- **Cross-process layout.** The renderer's `ipc/operations/linkedinTabOperations.ts` and the main-process `electron/handlers/migrated/linkedinTabHandlers.ts` stay where they are — the convention is renderer-only because that's where the fan-out happens.

## Consequences

### Positive

- **Locality.** A LinkedIn-only change touches one folder. New contributors find the right file by integration name, not by file-type alphabetisation.
- **Replication template.** "Add a new integration tab" = create `tabs/<integration>/`, put the public component at the top. No re-deciding the layout.
- **Signals an integration boundary.** Future code review can flag cross-integration imports (`tabs/gmail/` importing `tabs/linkedin/`) as anomalies — these should route through `ipc/operations/` or a shared util, not through a sibling tab.

### Negative

- **One-time churn.** Moving six files breaks every external import path. Mitigated by the small import surface (one tab export + two test imports).
- **Doesn't reduce file count.** This ADR is about cohesion, not count. The "single composing hook" structural critique is acknowledged but deferred.

### Neutral

- **No automation.** This convention is documented and enforced by review, not by ESLint. A future `no-restricted-imports` rule could ban cross-integration imports if it becomes a real problem.

## Follow-ups

When the second integration tab ships (likely Gmail), revisit:

- Whether a `<integration>/index.ts` barrel makes sense (currently the tab component is the only public export — barrel is overkill).
- Whether the LinkedIn five-hook fan-out points to a `useIntegrationTab()` composition pattern, or whether each integration's specifics resist a common shape (Gmail OAuth flow ≠ LinkedIn cookie session).
- Whether to lift `linkedinProfileUrlPattern.ts`-style constants out of the renderer-only directory if they get reused on the main-process side.

## References

- [[feedback_bounds-ref-hoist-parent]] — example of a cross-hook lifecycle bug from the current LinkedIn fan-out
- ADR-006 — Data Connector Architecture (names the integrations that will replicate this pattern)
- Story 44 family (44.1 → 44.4) — files in scope for the inaugural move
