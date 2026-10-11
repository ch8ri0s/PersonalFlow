# Story 46.7: Per-Tag Opt-Out, Denylist, and Confidence Floor Settings

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want to control which of my tags participate in email-metadata inference, ignore specific subject patterns, and tune the confidence floor,
so that I can keep precision high for my taste and stop the workflow from suggesting tags I don't care about.

**Epic context:** Stories 46.3–46.6 ship a working workflow with hardcoded defaults. Story 46.7 surfaces the **user-facing controls** so the precision/recall trade-off is in the user's hands. Three surfaces:

1. Per-`Tag` toggle "Infer from email metadata" on the tag's edit view (the `inferFromEmail` property already read by Story 46.2).
2. A new settings panel for global denylist + thresholds + confidence floor.
3. Live validation of regex denylist entries.

**Audience:** Mostly frontend, with a small backend surface for the settings reads/writes (existing `kg:settings:*` channels are sufficient — no new IPC channels in this story).

**Privacy boundary:** Settings live in the existing settings store. No new data leaves the local machine. The denylist regex is evaluated locally inside the workflow; user input is treated as untrusted (catastrophic-regex protection per AC8).

## Acceptance Criteria

1. **AC1 — Per-tag `inferFromEmail` toggle on Tag edit view.** The existing Tag edit view (search `src/renderer/src/components/` for `TagModal`, `TagEdit`, or `EditTag`) gets a new toggle labeled i18n key `tagEdit.inferFromEmail.label` ("Infer from email metadata"). Default state: `true` (matches the workflow's default-inclusive behavior in Story 46.2 AC6). The toggle writes `properties.inferFromEmail: boolean` via the existing `kg:entity:update` channel.

2. **AC2 — Toggle takes effect on next workflow run.** Toggling does NOT trigger a workflow re-run, retroactive cleanup of existing suggestions for that tag, or any other side effect beyond the property write. The next `runBatch` snapshots eligible tags fresh (Story 46.2 AC6) and the change applies cleanly.

3. **AC3 — Existing pending suggestions for opted-out tag are preserved.** When the user toggles a tag from `inferFromEmail: true` to `false`, the pending suggestions referencing that tag (per-participant `tag_link` and `tag_link_cluster` rows) STAY in the inbox until the user explicitly clears them. No surprise auto-deletion. AC1 of the toggle handler MUST explicitly verify this by NOT calling any suggestion-clear method.

4. **AC4 — Settings panel route.** A new section "Email tag inference" is added to the existing Settings page (search `src/renderer/src/pages/Settings.tsx` or `src/renderer/src/components/settings/`). Section contains four controls:
   - Textarea: "Subject patterns to ignore" — one regex per line, live-validated.
   - Number input: "Confidence floor" — range 0.50–0.95, step 0.01, default 0.70.
   - Number input: "Max suggestions per batch" — range 10–500, step 10, default 50.
   - Button: "Reset to defaults" — restores all four controls' values without saving.

5. **AC5 — Live regex validation.** Each line in the denylist textarea is parsed as a regex on every keystroke (debounced 300ms). Invalid lines are flagged inline with a small red indicator and tooltip showing the JS regex error message. The "Save" button is DISABLED while any line is invalid.

6. **AC6 — Confidence-floor warning at extreme values.** Setting confidence floor below 0.50 OR above 0.95 displays a non-blocking warning (i18n key `settings.emailTagInference.confidenceFloorWarning`) explaining the trade-off ("Below 0.50: high recall, low precision. Above 0.95: misses many true matches."). Save still proceeds — these are power-user values. Default range remains [0.50, 0.95] as a soft visual range; values outside are accepted via a "show advanced" toggle.

7. **AC7 — Settings keys + persistence.** Settings keys (all under `email_metadata_workflow.*` to group):
   - `email_metadata_workflow.denylist_patterns` (string — JSON-encoded `string[]`)
   - `email_metadata_workflow.confidence_floor` (string — decimal, parsed as Number on read)
   - `email_metadata_workflow.max_suggestions_per_batch` (string — integer, parsed as Number on read)
   - `email_metadata_workflow.cluster_min_contacts` (Story 46.4 — surface in same panel under "Advanced")
   - `email_metadata_workflow.cluster_min_messages`
   - `email_metadata_workflow.cluster_dismiss_cooldown_days`
   - `email_metadata_workflow.new_tag_min_recurrence`
   - `email_metadata_workflow.new_tag_min_clusters`
   - `email_metadata_workflow.new_tag_confidence_floor`
   - `email_metadata_workflow.new_tag_dismiss_cooldown_days`
     All persisted via the existing `kg:settings:set` channel. Reads via `kg:settings:get`.

8. **AC8 — Catastrophic-regex protection.** Each denylist regex is validated for catastrophic backtracking risk before saving (per security guidance — use a small embedded check; do NOT depend on `safe-regex` as a new dep yet, see Dev Notes). Validation rejects any regex containing nested quantifiers (`(a+)+`, `(a*)*`) with a precise error message. Save is blocked. This guards against a user pasting a malicious or accidentally-pathological regex that would freeze the workflow.

9. **AC9 — Save persists immediately + applies on next run.** Save button writes all changed settings via parallel `kg:settings:set` calls. No app restart required. The workflow snapshots settings at the start of each `runBatch` (Story 46.2 AC6) so the next scheduled or manual run picks up the new values.

10. **AC10 — Reset to defaults.** Clicking "Reset to defaults" populates the form with the documented defaults (matches the values in Stories 46.2/46.3/46.4/46.5) but does NOT save automatically — the user must click Save afterward. This is a UX safety: accidental Reset doesn't destroy careful tuning.

11. **AC11 — i18n parity.** New strings under `settings.emailTagInference.*` namespace exist in `en.json` AND `fr.json`. The denylist regex error messages from the JS engine are NOT translated (they're standard `SyntaxError` messages); but the wrapper labels around them ARE.

12. **AC12 — Advanced section collapsibility.** Cluster + new-tag promotion settings (the 7 keys after the basic 3 in AC7) live inside a collapsed `<Collapsible>` labeled "Advanced". Defaults are visible at-a-glance via inline placeholder/helper text so the user can verify them without changing.

13. **AC13 — Telemetry-conscious copy.** The settings panel's helper text explains the privacy model: "PersonalFLOW scans only email subject lines and recipient lists from connected mail accounts — never message bodies or attachments." This is a CLAIM the architecture enforces (Story 46.1 envelope contract) so the copy can stand confidently.

## Tasks / Subtasks

- [ ] **Task 1 — Tag edit view toggle** (AC: 1, 2, 3)
  - [ ] 1.1 Find the existing Tag edit component (search `src/renderer/src/components/intelligence/TagRecommendationPanel*` or `TagModal`). Confirm it can edit a Tag entity's properties via the existing `kg:entity:update` channel.
  - [ ] 1.2 Add a `<Switch>` (shadcn) toggle bound to `properties.inferFromEmail`. Default value when property is absent: `true`.
  - [ ] 1.3 No explicit "save" — toggling triggers an immediate write per existing toggle behavior in the same component if such a pattern exists; otherwise the toggle is debounced 500ms and writes through.
  - [ ] 1.4 Add a small helper line under the toggle (i18n key `tagEdit.inferFromEmail.helper`): "Suggestions for this tag from email subject/recipient scans." The string mentions ONLY headers — privacy claim.

- [ ] **Task 2 — Settings page section scaffold** (AC: 4, 12, 13)
  - [ ] 2.1 Open the Settings page (verify path; likely `src/renderer/src/pages/Settings.tsx`). Add a new section after the existing AI/integrations sections.
  - [ ] 2.2 Section uses the existing settings-section layout primitive (Card or similar wrapper).
  - [ ] 2.3 Section structure: a top description, then 3 basic controls, then a collapsed "Advanced" with the 7 cluster/promotion settings.

- [ ] **Task 3 — Denylist textarea with live validation** (AC: 5, 8)
  - [ ] 3.1 Component: `src/renderer/src/components/settings/EmailTagDenylistEditor.tsx`.
  - [ ] 3.2 Controlled textarea (`<Textarea>` from shadcn). On every change, run `validateDenylist(text)` (Task 4) with a 300ms debounce.
  - [ ] 3.3 Per-line error indicators: render each line in a separate row beneath the textarea with the line number + error message; OR render the textarea normally and show ONE consolidated error block above it listing all invalid lines (the consolidated approach is simpler and matches the rest of the project's settings UI — pick this).
  - [ ] 3.4 The Save button at the section level disables when any validation error exists.

- [ ] **Task 4 — `validateDenylist` utility** (AC: 5, 8)
  - [ ] 4.1 New file `src/renderer/src/utils/validateDenylist.ts`. Exports `validateDenylist(text: string): { line: number; pattern: string; error?: string }[]`.
  - [ ] 4.2 Splits on `\n`, trims, drops empty lines.
  - [ ] 4.3 For each non-empty line:
    - Try `new RegExp(line, 'i')` — catch `SyntaxError`.
    - Run `hasCatastrophicPattern(line)` (Task 5) — return its error if true.
  - [ ] 4.4 Returns the per-line array (line numbers 1-indexed). Empty array = all valid.

- [ ] **Task 5 — Catastrophic-pattern check** (AC: 8)
  - [ ] 5.1 New file `src/renderer/src/utils/hasCatastrophicPattern.ts`. Exports `hasCatastrophicPattern(pattern: string): { catastrophic: true; reason: string } | { catastrophic: false }`.
  - [ ] 5.2 Heuristic check: look for nested quantifiers `(.+)+`, `(.*)+`, `(.+)*`, `(.*)*` via a simple regex over the pattern source: `/\([^)]*[+*][^)]*\)[+*]/`. This catches the most common catastrophic shapes without depending on a library.
  - [ ] 5.3 Doc-comment note: "This is a best-effort check, not a complete ReDoS detector. The Story 46.7 follow-up could replace this with `safe-regex` if richer detection is needed."
  - [ ] 5.4 Returns the reason string for the UI to surface.

- [ ] **Task 6 — Confidence-floor + threshold inputs** (AC: 4, 6, 10)
  - [ ] 6.1 `<Input type="number">` for each numeric setting, with `min` / `max` / `step` attributes as specified.
  - [ ] 6.2 Show warning (AC6) when value is outside the soft range. Warning is a `<p>` with subdued styling — non-blocking.
  - [ ] 6.3 Helper text for each input gives the default value and a one-line explanation.

- [ ] **Task 7 — Reset to defaults** (AC: 10)
  - [ ] 7.1 Plain button that calls a `resetToDefaults()` form-state function. Hardcoded defaults map at the top of the settings component:
    ```ts
    const DEFAULTS = {
      denylistPatterns: [
        '^automated\\s+notification:',
        '^do[- ]not[- ]reply',
        '^undelivered\\s+mail\\s+returned',
      ],
      confidenceFloor: 0.7,
      maxSuggestionsPerBatch: 50,
      clusterMinContacts: 3,
      clusterMinMessages: 3,
      clusterDismissCooldownDays: 30,
      newTagMinRecurrence: 5,
      newTagMinClusters: 3,
      newTagConfidenceFloor: 0.85,
      newTagDismissCooldownDays: 90,
    };
    ```
  - [ ] 7.2 Reset does NOT auto-save (AC10).

- [ ] **Task 8 — Save button + parallel settings writes** (AC: 9)
  - [ ] 8.1 On Save click: compute diff against the last-saved snapshot. Skip unchanged keys.
  - [ ] 8.2 Issue parallel `Promise.all` of `settingsClient.set(key, value)` calls.
  - [ ] 8.3 On any rejection, show an error toast and DO NOT update the last-saved snapshot. On full success, show a success toast and update the snapshot.

- [ ] **Task 9 — Unit tests** (AC: all)
  - [ ] 9.1 `tests/unit/renderer/utils/validateDenylist.test.ts` — 12 tests: empty input, all-valid input, single invalid regex, multiple invalid regexes line numbers correct, catastrophic pattern caught, trimming, empty lines skipped, comment lines skipped (or not — TBD per UX), Unicode regex valid.
  - [ ] 9.2 `tests/unit/renderer/utils/hasCatastrophicPattern.test.ts` — 10 tests: simple safe patterns, `(.+)+`, `(.*)+`, `(.+)*`, `(.*)*`, nested groups inside a quantifier, no-quantifier-no-issue, false-positive-ish patterns acknowledged.
  - [ ] 9.3 `tests/unit/renderer/components/settings/EmailTagDenylistEditor.test.tsx` — 8 tests: render, valid input no errors, invalid input shows error block, Save disabled when errors, debounce, reset clears errors, controlled state.
  - [ ] 9.4 `tests/unit/renderer/pages/SettingsEmailTagInference.test.tsx` — 12 tests: section renders, defaults loaded from settings, save writes only changed keys, advanced collapsible toggles, confidence floor warning shown at extremes, reset populates defaults without saving, all numeric inputs accept their min/max range, toast on save success, toast on save failure, per-tag toggle write integration mocked.
  - [ ] 9.5 `tests/unit/renderer/components/intelligence/TagEditInferFromEmail.test.tsx` — 4 tests for the per-tag toggle on the Tag edit view.

- [ ] **Task 10 — i18n parity** (AC: 11)
  - [ ] 10.1 Add `settings.emailTagInference.*` + `tagEdit.inferFromEmail.*` keys to `en.json` AND `fr.json`. Required keys:
    ```
    settings.emailTagInference.sectionTitle
    settings.emailTagInference.sectionDescription
    settings.emailTagInference.denylistLabel
    settings.emailTagInference.denylistHelper
    settings.emailTagInference.denylistError ({{lineNumber}}, {{message}})
    settings.emailTagInference.confidenceFloorLabel
    settings.emailTagInference.confidenceFloorHelper ({{defaultValue}})
    settings.emailTagInference.confidenceFloorWarning
    settings.emailTagInference.maxSuggestionsLabel
    settings.emailTagInference.maxSuggestionsHelper
    settings.emailTagInference.advancedSection
    settings.emailTagInference.clusterMinContactsLabel
    settings.emailTagInference.clusterMinMessagesLabel
    settings.emailTagInference.clusterDismissCooldownLabel
    settings.emailTagInference.newTagMinRecurrenceLabel
    settings.emailTagInference.newTagMinClustersLabel
    settings.emailTagInference.newTagConfidenceFloorLabel
    settings.emailTagInference.newTagDismissCooldownLabel
    settings.emailTagInference.resetButton
    settings.emailTagInference.saveButton
    settings.emailTagInference.privacyClaim
    tagEdit.inferFromEmail.label
    tagEdit.inferFromEmail.helper
    ```

## Dev Notes

### Why catastrophic-regex protection matters

The workflow runs every regex from the denylist against every incoming email subject. A pathological regex like `^(a+)+$` against a 50-char subject can take seconds to milliseconds depending on input. Multiplied by 1000 envelopes per batch, a single bad regex could freeze the workflow for minutes. The catastrophic check is non-blocking for the workflow runtime (the bad regex would have to be saved first), but blocking it at save time is the cleanest defense.

The embedded heuristic is intentionally crude. A real ReDoS detector requires either a regex AST (V8 doesn't expose) or `safe-regex` (an npm dep). Embedding `safe-regex` is a 1-line `package.json` change but adds a maintenance dep for an edge-case settings UI — defer to a follow-up if signal is needed. The crude heuristic catches the textbook `(a+)+` family, which is the realistic threat model for a user-edited settings field.

### Settings architecture

The existing `SettingsService` and `kg:settings:*` channels store values as strings. JSON-encoded arrays for the denylist, decimal-as-string for the confidence floor. Reads parse on demand. This is verbose but matches the rest of the project — don't invent a new "typed settings" layer in this story.

The 10-key spread is intentional. Grouping them under one prefix (`email_metadata_workflow.*`) keeps SettingsService queries cheap (one `LIKE 'email_metadata_workflow.%'` lookup loads everything for the workflow at runBatch start).

### Privacy copy

The privacy claim line ("PersonalFLOW scans only email subject lines and recipient lists…") is enforced by Story 46.1's envelope contract. The user-facing copy can lean on this confidently. If a future epic ever changes the contract to include body data, this copy needs revision — the type system would force the change at the contract boundary first, making the copy update visible.

### Existing patterns to mirror

- **Settings section layout:** Search `src/renderer/src/pages/Settings.tsx` for an existing AI / integrations section as a template. Copy its Card+spacing structure.
- **Toggle component:** shadcn `<Switch>` is the project's standard — verify by looking at any existing settings toggle.
- **Tag edit view:** look at `src/renderer/src/components/intelligence/TagRecommendationPanel*` first; if the tag-property editor lives elsewhere (e.g., a TagModal), find it via `Tag` + `Modal` / `Edit` search.

### Library/version notes

- No new deps. `safe-regex` is the alternative path noted in Task 5; don't add unless reviewers push for it.
- Native `RegExp` syntax check via `try { new RegExp(line) } catch (e) { ... }` is enough for AC5.

### Testing strategy

- Pure component + utility tests. No backend integration needed — the IPC writes are already covered by existing settings test infra.
- Snapshot test on the Settings section rendered at defaults is a low-cost regression guard.

### What this story does NOT do

- ❌ No backend changes beyond settings reads (which the workflow already does in 46.3+).
- ❌ No new IPC channels.
- ❌ No automatic workflow trigger on save — user runs the workflow via Activity Center or the existing manual trigger.
- ❌ No regex playground / test-against-subject affordance — deferred to a follow-up if user testing shows demand.
- ❌ No per-user export of settings — covered by the existing settings export pattern if any.

### Project Structure Notes

Files to CREATE:

- `src/renderer/src/components/settings/EmailTagDenylistEditor.tsx`
- `src/renderer/src/utils/validateDenylist.ts`
- `src/renderer/src/utils/hasCatastrophicPattern.ts`
- Tests under `tests/unit/renderer/utils/` and `tests/unit/renderer/components/settings/`

Files to UPDATE:

- `src/renderer/src/pages/Settings.tsx` (or wherever the settings page lives) — add the section.
- The Tag edit view component — add the toggle.
- `src/renderer/src/i18n/locales/en.json` AND `fr.json` — new keys.

### Previous Story Intelligence

- The `properties.inferFromEmail` property on Tag entities was introduced in Story 46.2 AC6 (defaulted `true` when absent). This story makes it user-editable.
- The denylist + confidence floor + max-suggestions settings keys were declared in Stories 46.2 / 46.3 / 46.5 with defaults. This story surfaces them all in one place.
- The "no app restart required" claim from Story 46.3 AC9 / 46.5 Task 5 hinges on the workflow re-reading settings at runBatch start — verify that's still the case during integration.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.7"
- Existing settings infra: `src/renderer/src/pages/Settings.tsx`, `src/services/kg/SettingsService.ts`
- Existing tag edit (if exists): `src/renderer/src/components/intelligence/*`
- Project security guidance (loaded into the conversation context): Safe-regex / ReDoS pattern detection
- MEMORY.md → "Validator layer empty-input semantics" — informs how empty-line handling in the denylist editor should behave

## Open Questions for UX/Frontend Lead

1. **Per-line error display vs. consolidated block.** Story chose consolidated block (Task 3.3). UX reviewer confirms?
2. **Catastrophic-regex detector** — embedded heuristic or `safe-regex` dependency? Story chose embedded; security reviewer may push for `safe-regex`.
3. **"Reset to defaults" UX** — does the project's existing settings UX show a confirmation dialog before reset, or is it instant? Match existing convention.
4. **Tag edit view location.** Verify where the user actually edits Tag properties. If there's no dedicated Tag editor today (Tags are managed only via `TagRecommendationPanel` chip workflows), the toggle may need a small new modal — flag scope creep.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
