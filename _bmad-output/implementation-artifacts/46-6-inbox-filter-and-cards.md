# Story 46.6: Review in the Suggestions Inbox (with Dedicated Filter)

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want email-metadata tag suggestions to appear in the existing Suggestions Inbox with a dedicated "Email tags" filter and clear provenance,
so that I can triage them in the same flow I already use for Gmail company suggestions and duplicate-contact suggestions — no separate screen, no context switch.

**Epic context:** Stories 46.1–46.5 produced data: pending `ai_suggestions` rows with three discriminated payload kinds (`tag_link`, `tag_link_cluster`, `tag_link_new_tag`), all with `source_context='email_metadata_v1'`. Story 46.6 is the **first renderer-touching story** of Epic 46. It:

1. Adds the "Email tags" filter chip to the Suggestions Inbox.
2. Renders three distinct card components for the three payload kinds.
3. Wires Approve / Dismiss / Defer to the backend handlers from 46.3 + 46.4 + 46.5.
4. Renders provenance (subject excerpts, message count, dates) with strict redaction (no body, truncate at 80 chars).
5. Supports keyboard-navigable bulk approve with isolated per-item failure (matches Epic 5.4 batch pattern).

**Audience:** Frontend-focused. The single backend addition is the existing `kg:suggestion:approve` (already present) extended to handle the new payload kinds — verify whether the existing approval handler dispatches by `suggestion_type` or `payload.kind` and add the missing branches.

**Privacy boundary:** Subject excerpts are TRUNCATED at 80 chars with ellipsis on display. The full subject is in the payload (came from `EmailHeaderEnvelope.subject`, header-only — Story 46.1). NO message bodies anywhere. NO full thread context. Evidence cards show date + truncated subject excerpt + nothing else.

## Acceptance Criteria

1. **AC1 — "Email tags" filter chip in Suggestions Inbox.** The existing `SuggestionsInbox.tsx` adds a new filter chip alongside its existing chips. Chip label: i18n key `suggestionsInbox.filters.emailTags` (e.g., "Email tags"). Chip count badge shows the number of `pending` suggestions with `source_context='email_metadata_v1'`. Clicking the chip toggles a filter that hides all other suggestions.

2. **AC2 — Filter is additive, not exclusive.** The Inbox already supports filter chip combinations (verify with the existing `useSuggestionsInbox.ts` hook). The new chip joins the existing combination logic — selecting it alongside "Duplicates" shows both. Selecting NO chips shows everything. Empty filter result shows the existing inbox empty state.

3. **AC3 — Three distinct card variants.** `SuggestionCard.tsx` dispatches on `payload.kind`:
   - `tag_link` → `<TagLinkSuggestionCard>` (contact avatar + name → tag chip)
   - `tag_link_cluster` → `<TagLinkClusterSuggestionCard>` (contact avatar stack + "+N more" overflow + anchor tag)
   - `tag_link_new_tag` → `<TagLinkNewTagSuggestionCard>` (contact avatar stack + "new tag" badge + proposed-name + preview color swatch)
     Other payload kinds (Gmail company, duplicate, etc.) render the existing card unchanged — the dispatch is a switch on `payload.kind` with `default → existingCard`.

4. **AC4 — `TagLinkSuggestionCard` layout.** Required elements: contact avatar (32px), contact display name, right-arrow visual (`→`), tag chip rendered in the tag's color (use the existing tag chip component — verify in `src/renderer/src/components/intelligence/`), confidence percentage (`Math.round(confidence * 100)%`), Approve / Dismiss / Defer button row. Below: collapsible "Evidence" affordance (closed by default) that, when opened, shows a max-5-line list of `{ truncated subject (80 chars max) — relative date }`. Each evidence row is a `<li>` for accessibility.

5. **AC5 — `TagLinkClusterSuggestionCard` layout.** Required elements: avatar stack (max 4 visible, the rest as "+N more" overlay), the anchor tag chip, an "N contacts • M messages" stat line, the Approve / Dismiss / Defer button row. "Expand" affordance reveals the full participant list (as a vertical list) AND the per-message evidence. Approving from the collapsed view = approving the entire cluster (Story 46.4 AC6 cascade).

6. **AC6 — `TagLinkNewTagSuggestionCard` layout.** Required elements: avatar stack (same as cluster card), a small "New tag" badge (i18n key `suggestionsInbox.cards.newTagBadge`), the proposed tag name rendered in `proposedColor` (preview only — the actual Tag entity doesn't exist yet), the AI-cleaning indicator if `llmCleaned: true` (subtle icon + tooltip "Name cleaned by AI"), confidence percentage, Approve / Dismiss / Defer button row. Approve creates the Tag + relations atomically (Story 46.5 AC7).

7. **AC7 — i18n parity across all locales.** Every new string lives under `suggestionsInbox.emailTags.*` namespace in `en.json` AND `fr.json` (the project's locale parity rule per MEMORY.md / CLAUDE.md). Strings: chip label, three card variant titles, Approve/Dismiss/Defer (reuse existing keys if present — search `src/renderer/src/i18n/locales/en.json` for `actions.approve`), evidence section heading, "Expand" affordance, "+N more" overlay text, "New tag" badge, AI-cleaning tooltip, error toast on per-item failure, success toast.

8. **AC8 — Keyboard navigation + DOM-order focus.** Per epic AC NFR-EM4, Tab lands on Approve → Dismiss → Defer in DOM order. The avatar stack is NOT focusable (decorative). The "Expand" affordance IS focusable and toggles with Space/Enter. The card itself has `role="article"` and an `aria-labelledby` pointing at the visible title element. Bulk-selection checkboxes (if the existing Inbox has them) are integrated with the new cards via the existing selection state.

9. **AC9 — Bulk approve with isolated per-item failure.** Existing inbox bulk-approve pattern from Epic 5.4 is preserved. When the user bulk-approves a mixed selection (e.g., 3 `tag_link` + 1 `tag_link_cluster` + 2 Gmail-company), each suggestion is approved through its own backend handler with its own try/catch. Failures do NOT abort the batch. Summary toast: i18n key `suggestionsInbox.bulkApprove.summary` with interpolation `{{ approved }} approved, {{ failed }} failed`. (Verify the existing toast key — extend if needed.)

10. **AC10 — `kg:change` listener invalidates inbox cache.** The renderer side already listens for `kg:change { entityType: 'aiSuggestion' }` via the existing `UnifiedDataFacade` / `useSuggestionsInbox` hook. Verify that listener handles `operation: 'created'` AND `operation: 'updated'` — both are emitted by 46.3 and 46.4/46.5 respectively. If only one is handled, extend.

11. **AC11 — Empty-state handling per filter.** When the "Email tags" chip is selected and zero pending email-metadata suggestions exist, show a friendly empty state: i18n key `suggestionsInbox.emailTags.emptyState` ("No email-tag suggestions right now. The workflow scans your synced email headers and surfaces matches here."). Do NOT show a "Run scan now" CTA in 46.6 — that's exposed via the Activity Center (Epic 15) or settings (Story 46.7).

12. **AC12 — Provenance card variant for already-approved suggestions.** When a suggestion's `status='approved'` and the user navigates back to the inbox with the "Show resolved" filter (existing feature — verify), the card variant renders in a read-only "Approved on {date}" form with the same Evidence section. This makes audit-trail review possible without leaving the inbox. Dismissed and deferred follow the same read-only pattern (existing inbox behavior).

13. **AC13 — Defer affordance.** Defer for any of the three card variants writes `status='deferred'` via the existing `kg:suggestion:defer` channel (no backend changes needed). Deferred items disappear from the Pending view, appear under a "Deferred" sub-filter (existing). Deferring does NOT extend any cooldown (epic AC).

## Tasks / Subtasks

- [ ] **Task 1 — Locale strings + namespace** (AC: 7, 11)
  - [ ] 1.1 Add `suggestionsInbox.emailTags.*` namespace to `src/renderer/src/i18n/locales/en.json` AND `fr.json`. Required keys:
    ```
    chipLabel
    cards.tagLinkTitle
    cards.tagLinkClusterTitle
    cards.tagLinkNewTagTitle
    cards.newTagBadge
    cards.aiCleanedTooltip
    cards.evidenceHeading
    cards.expandAffordance
    cards.collapseAffordance
    cards.moreOverflow ({{count}})
    cards.statLine ({{contacts}} contacts • {{messages}} messages)
    cards.confidenceFormat ({{percent}}%)
    emptyState
    bulkApprove.summary ({{approved}}, {{failed}})
    errors.approveFailed ({{name}})
    errors.dismissFailed ({{name}})
    success.singleApproved
    ```
  - [ ] 1.2 Verify the project's i18n key naming convention from `en.json` examples — match existing dot-namespace shape.

- [ ] **Task 2 — `SuggestionCard.tsx` dispatcher extension** (AC: 3)
  - [ ] 2.1 Read existing `src/renderer/src/components/suggestions/SuggestionCard.tsx` to confirm the current dispatch shape. Likely a switch on `suggestion.suggestionType` or props-shape. Extend to dispatch on `suggestion.payload.kind` when `suggestionType==='relationship'` AND `source_context==='email_metadata_v1'`.
  - [ ] 2.2 Default branch unchanged — keeps non-email suggestion types working.

- [ ] **Task 3 — `TagLinkSuggestionCard` component** (AC: 4, 7, 8, 12, 13)
  - [ ] 3.1 New file `src/renderer/src/components/suggestions/cards/TagLinkSuggestionCard.tsx`.
  - [ ] 3.2 Props: `{ suggestion: AISuggestionView; onApprove: () => void; onDismiss: () => void; onDefer: () => void; }` — match the existing card's prop shape (verify).
  - [ ] 3.3 Use shadcn/ui primitives: `<Card>`, `<Avatar>`, `<Button variant="default" />`, `<Button variant="outline" />`. Confidence renders as a small badge.
  - [ ] 3.4 Evidence section: `<Collapsible>` with `<ul>` of `<li>` items. Subject text passes through a `truncateExcerpt` utility (new — see Task 6) capping at 80 chars + ellipsis. Date rendered as relative via existing `formatRelativeDate` helper.
  - [ ] 3.5 If `suggestion.status !== 'pending'`, render the read-only variant (AC12).

- [ ] **Task 4 — `TagLinkClusterSuggestionCard` component** (AC: 5, 7, 8, 12, 13)
  - [ ] 4.1 New file `src/renderer/src/components/suggestions/cards/TagLinkClusterSuggestionCard.tsx`.
  - [ ] 4.2 Avatar stack uses the existing avatar-stack component if one exists (verify in `src/renderer/src/components/`), else build inline with absolute-positioning + z-index per Tailwind precedent. Max 4 visible.
  - [ ] 4.3 "+N more" overlay is its own `<span>` with `aria-label` exposing the full count.
  - [ ] 4.4 "Expand" affordance toggles between collapsed (stat-line only) and expanded (full participant list + per-message evidence). State local to the card via `useState`.
  - [ ] 4.5 Approve dispatches `kg:suggestion:approve-cluster` (Story 46.4 channel) — wrap with the existing operations layer pattern (`src/renderer/src/ipc/operations/`).

- [ ] **Task 5 — `TagLinkNewTagSuggestionCard` component** (AC: 6, 7, 8, 12, 13)
  - [ ] 5.1 New file `src/renderer/src/components/suggestions/cards/TagLinkNewTagSuggestionCard.tsx`.
  - [ ] 5.2 Proposed tag-name preview: render in the `proposedColor` from the payload. Use the existing tag chip component with the color override prop (verify it supports an inline color).
  - [ ] 5.3 "New tag" badge: shadcn `<Badge>` with subtle styling — distinguishable from a confidence badge.
  - [ ] 5.4 AI-cleaning indicator: only renders when `payload.llmCleaned === true`. Small icon (e.g., `Sparkles` from lucide-react) with a `<Tooltip>` exposing the i18n key.
  - [ ] 5.5 Approve dispatches `kg:suggestion:approve-new-tag` (Story 46.5 channel).

- [ ] **Task 6 — `truncateExcerpt` utility** (AC: 4, 5, 6)
  - [ ] 6.1 New file `src/renderer/src/utils/truncateExcerpt.ts`. Exports `truncateExcerpt(text: string, maxLen = 80): string`.
  - [ ] 6.2 Truncate on word boundary when possible (use `text.lastIndexOf(' ', maxLen)`), fall back to hard truncate. Append `…` (U+2026).
  - [ ] 6.3 Empty input → empty string. Input shorter than maxLen → unchanged.
  - [ ] 6.4 Unit tests covering each branch.

- [ ] **Task 7 — IPC operations wrappers** (AC: 9, 13)
  - [ ] 7.1 Extend `src/renderer/src/ipc/operations/suggestionOperations.ts` (or create if non-existent — search first) with: `approveTagLinkCluster(suggestionId)`, `dismissTagLinkCluster(suggestionId)`, `approveNewTagSuggestion(suggestionId)`, `dismissNewTagSuggestion(suggestionId)`.
  - [ ] 7.2 Per-participant `tag_link` Approve/Dismiss reuses the existing generic `approveSuggestion(suggestionId)` / `dismissSuggestion(suggestionId)` channels (verify they accept any suggestion type — they should, based on existing inbox behavior).
  - [ ] 7.3 Each wrapper handles the IPC error envelope; on failure returns `{ ok: false, error }` for the bulk-approve caller to count.

- [ ] **Task 8 — `useSuggestionsInbox` hook extension** (AC: 1, 2, 10, 11)
  - [ ] 8.1 Read `src/renderer/src/components/suggestions/useSuggestionsInbox.ts` to confirm current filter / `kg:change` listener / count-badge shape.
  - [ ] 8.2 Add the "Email tags" filter key. Extend the count query to include `source_context='email_metadata_v1'` rows.
  - [ ] 8.3 Confirm the existing `kg:change` listener handles `entityType: 'aiSuggestion'` for both `created` and `updated` operations. If only `created`, extend.

- [ ] **Task 9 — Backend approval-handler extension (if needed)** (AC: 9)
  - [ ] 9.1 Check `src/electron/handlers/migrated/` for the existing generic `kg:suggestion:approve` handler. If it dispatches purely on `suggestion_type`, our new payload kinds (`tag_link`, `tag_link_cluster`, `tag_link_new_tag`) need to be wired to the right service methods:
    - `tag_link` (per-participant) → simple `tagged_with` relation create (NEW backend action; mirrors Story 46.4 Task 5.2 step "for each contactId" but for a single contactId)
    - `tag_link_cluster` → `EmailMetadataTagWorkflow.approveClusterSuggestion` (Story 46.4 Task 5)
    - `tag_link_new_tag` → `EmailMetadataTagWorkflow.approveNewTagSuggestion` (Story 46.5 Task 7)
  - [ ] 9.2 The generic handler can keep its existing routing for non-email suggestions and add a new branch:
    ```ts
    if (suggestion.source_context === 'email_metadata_v1') {
      switch (suggestion.payload.kind) {
        case 'tag_link':
          return workflow.approveTagLinkSuggestion(suggestion.id, userId);
        case 'tag_link_cluster':
          return workflow.approveClusterSuggestion(suggestion.id, userId);
        case 'tag_link_new_tag':
          return workflow.approveNewTagSuggestion(suggestion.id, userId);
      }
    }
    ```
  - [ ] 9.3 Add `approveTagLinkSuggestion(suggestionId, userId)` to `EmailMetadataTagWorkflow` (new method, mirrors approveCluster but for a single contactId). Writes the `tagged_with` relation with `source='email_metadata_v1'` observation, marks suggestion approved, audit row, kg:change. Inside a single transaction.

- [ ] **Task 10 — Unit + integration tests** (AC: all)
  - [ ] 10.1 `tests/unit/renderer/components/suggestions/cards/TagLinkSuggestionCard.test.tsx` — 12 tests covering all card states (pending/approved/dismissed/deferred), keyboard navigation order, Evidence collapsible toggle, excerpt truncation, color rendering, confidence percentage, Approve/Dismiss/Defer click handlers, accessibility (role="article", aria-labelledby), i18n missing-key fallback.
  - [ ] 10.2 Similar test files for cluster + new-tag cards. 14 tests each.
  - [ ] 10.3 `tests/unit/renderer/utils/truncateExcerpt.test.ts` — 8 tests.
  - [ ] 10.4 `tests/unit/renderer/components/suggestions/useSuggestionsInbox.test.ts` — extend existing test (if present) with: "Email tags" filter chip count includes only `source_context='email_metadata_v1'` pending rows, kg:change with `entityType: 'aiSuggestion', operation: 'updated'` triggers refetch, filter combination logic with the new chip works alongside existing chips.
  - [ ] 10.5 `tests/integration/electron/email-metadata-tag-approve.integration.test.ts` — seed a per-participant suggestion, dispatch approve via the generic IPC, assert `tagged_with` relation written with provenance observation, suggestion status=approved.

- [ ] **Task 11 — i18n parity assertion** (AC: 7)
  - [ ] 11.1 If the project has an i18n-key-parity test (search `tests/` for "i18n", "locale", "parity"), it should auto-cover this. Otherwise add a snapshot test asserting `Object.keys(en.suggestionsInbox.emailTags)` matches `Object.keys(fr.suggestionsInbox.emailTags)`.

## Dev Notes

### Why the dispatcher lives in `SuggestionCard.tsx`

The Inbox is heterogeneous — duplicates, Gmail companies, future kinds. Centralizing dispatch in `SuggestionCard.tsx` keeps the inbox grid simple and lets each card variant own its layout. The alternative — three new card components imported and conditionally rendered in `SuggestionsInbox.tsx` — pollutes the inbox component and forces it to know about every payload shape.

The dispatch on `(suggestion_type, source_context, payload.kind)` is intentionally narrow. Non-email `'relationship'` suggestions (if any exist) keep their existing rendering. Only `email_metadata_v1` triggers the new variant routing.

### Existing inbox state architecture

Before writing any card code, read:

- `src/renderer/src/components/suggestions/SuggestionsInbox.tsx`
- `src/renderer/src/components/suggestions/useSuggestionsInbox.ts`
- `src/renderer/src/components/suggestions/SuggestionCard.tsx`
- `src/renderer/src/pages/Suggestions.tsx`

These define the existing filter-chip pattern, the bulk-selection state, the kg:change listener, and the per-item action plumbing. Story 46.6 must integrate with all of them without forking. If any of these files looks like it would need invasive change to accept the new filter / new cards, STOP and align with frontend lead — the design intent is additive.

### Provenance display discipline (privacy)

Subject excerpts ARE shown. But:

- Maxlen 80 chars + ellipsis.
- No body. No snippet. No attachment names.
- For cluster suggestions, the per-message evidence shows ONE excerpt per message (deduped if multiple suggestions share evidence). Total visible excerpt lines capped at 10 (max-height + scroll inside the collapsible).

A reviewer seeing the card should NOT be able to read the user's email beyond the subject lines they themselves would have typed.

### Accessibility detail (NFR-EM4 + project a11y rules)

The project has hard a11y rules per CLAUDE.md:

- Dialogs need `DialogDescription` (cards aren't dialogs, so N/A).
- Icon-only buttons need `aria-label` — the AI-cleaning indicator's icon needs one.
- Stable IDs for `key` — use `suggestion.id`, NEVER index.
- aria-current, aria-expanded — the "Expand" affordance uses `aria-expanded` bound to the collapsible state.
- Avatar stack is decorative — `aria-hidden="true"` AND a parallel hidden text alternative ("Contacts: Alice, Bob, Carol and 2 more") inside an `<span class="sr-only">` for screen readers.

### Existing shadcn primitives to use

Verify what's available in `src/renderer/src/components/ui/`:

- `Card`, `Badge`, `Button`, `Tooltip`, `Collapsible`, `Avatar`, `Sparkles` (lucide).
- The tag chip component — search `tagChip|TagChip|TagBadge` for the existing one.

### `kg:change` integration

Per MEMORY.md "kg:change payload field typos are silently discarded" — confirm the renderer's listener uses `entityType: 'aiSuggestion'` exactly. The hook should already handle this, but verify.

### Bulk approve isolation pattern

Epic 5.4 (Gmail batch approve) is the precedent. Reuse the existing bulk-approve loop in `useSuggestionsInbox`. Each suggestion ID dispatches to its own backend route via the dispatcher in Task 9. The bulk loop catches per-call errors and tallies `approved/failed`. Show ONE summary toast at the end, NOT N per-item toasts.

### Library/version notes

- React 19 + Tailwind 4 — no new deps.
- shadcn/ui primitives are project-pinned. Use `<Collapsible>` from `@radix-ui/react-collapsible` if it's the shadcn wrapper in use.
- lucide-react icons — confirm `Sparkles` is exported (it has been for ages).

### What this story does NOT do

- ❌ No settings UI — Story 46.7.
- ❌ No undo toast / 30-second window — Story 46.8.
- ❌ No new backend payloads — payloads are produced by 46.3/46.4/46.5.
- ❌ No re-architecture of the existing Inbox — additive only.
- ❌ No new pages or routes — the Inbox stays where it is.

### Project Structure Notes

Files to CREATE:

- `src/renderer/src/components/suggestions/cards/TagLinkSuggestionCard.tsx`
- `src/renderer/src/components/suggestions/cards/TagLinkClusterSuggestionCard.tsx`
- `src/renderer/src/components/suggestions/cards/TagLinkNewTagSuggestionCard.tsx`
- `src/renderer/src/utils/truncateExcerpt.ts`
- Tests under `tests/unit/renderer/components/suggestions/cards/` and `tests/integration/electron/`

Files to UPDATE:

- `src/renderer/src/components/suggestions/SuggestionCard.tsx` — dispatcher extension.
- `src/renderer/src/components/suggestions/useSuggestionsInbox.ts` — filter + count + listener.
- `src/renderer/src/ipc/operations/suggestionOperations.ts` — four new wrappers (verify file exists).
- `src/renderer/src/i18n/locales/en.json` AND `fr.json` — new namespace.
- Possibly `src/electron/handlers/migrated/suggestionHandlers.ts` (or wherever the generic `kg:suggestion:approve` lives) — dispatch branch.
- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` — add `approveTagLinkSuggestion` method.

### Previous Story Intelligence

- The `kg:change` discipline (entityType: 'aiSuggestion' exact, operation: 'created' or 'updated') is enforced backend-side by Stories 46.3 + 46.4 + 46.5. The renderer just needs to react.
- Confidence values are `0..1` floats — render as percentage at the card level. Don't display raw 0.85 numbers.
- `proposedColor` in 46.5 payload is the precomputed deterministic color — render it directly without recomputing.
- Cluster `payload.contactIds` is sorted (46.4 AC2). The avatar stack can iterate as-is without re-sorting.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.6"
- Existing inbox: `src/renderer/src/components/suggestions/SuggestionsInbox.tsx`, `useSuggestionsInbox.ts`, `SuggestionCard.tsx`, `src/renderer/src/pages/Suggestions.tsx`
- Existing inbox precedent (Gmail batch): Story 5.4 inbox flow — see `_bmad-output/implementation-artifacts/5-4-review-gmail-suggestions.md`
- Project a11y checklist: CLAUDE.md → "Accessibility" section
- MEMORY.md → "kg:change payload field typos are silently discarded"
- MEMORY.md → "aria-label on non-interactive span requires tabIndex" (relevant for avatar stack labels)

## Open Questions for Architect / Frontend Lead

1. **Card dispatch location** — dispatcher in `SuggestionCard.tsx` (chosen) vs. in the Inbox grid. Confirm convention.
2. **Tag chip component** — locate the existing tag chip and verify it accepts an inline color prop. If not, the new-tag preview card needs an inline style fallback.
3. **Bulk approve loop** — confirm whether the existing loop in `useSuggestionsInbox.ts` already routes each suggestion through a generic backend handler that we can extend (Task 9.1) or whether each card variant needs its own bulk-action wiring.
4. **`approveTagLinkSuggestion` placement** — does this method belong on `EmailMetadataTagWorkflow` or on a more generic `AISuggestionApprovalService`? Both are defensible. Story chooses the workflow service for cohesion with 46.4/46.5.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
