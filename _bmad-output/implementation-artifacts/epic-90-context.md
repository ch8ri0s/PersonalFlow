# Epic 90 Context: Contacts in and found without any AI

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Make PersonalFLOW useful with no AI model and no hidden source (Gmail, LinkedIn, calendar, Outlook) connected. Users bring contacts in through vCard as well as CSV from `/import-contacts`, with export steps for Windows users who have no contact sync. They find any contact by name, email or phone number (in any formatting) in under one second on 10,000 contacts, and assistants get the same results through MCP. The graph and contacts list work with only imported contacts, and when there are no contacts they offer the ways to add some instead of a dead end. The epic also ships the shared setup building blocks (tokens, `status-mark`, `choice-row`, `setup-row`) that the onboarding epics reuse.

## Stories

- Story 90.1: Import vCard files from the contacts page
- Story 90.2: Windows export steps on the import page
- Story 90.3: Find a contact by name or email with no model
- Story 90.4: Find a contact by phone, whatever the formatting
- Story 90.5: Search results first, AI beside them
- Story 90.6: Assistants find the same contacts as search
- Story 90.7: Shared setup building blocks
- Story 90.8: The graph and contacts list with nothing set up

## Requirements & Constraints

- **vCard import:** many contacts per file and many files at once. Versions 2.1, 3.0 and 4.0 are supported. Names, phones, emails, organisation, job title, postal addresses and notes are carried over. Photos and groups are not imported, and the report says so. The report gives added, merged and skipped counts and names every entry that could not be represented; nothing is dropped silently. The import page accepts one CSV file or one or more vCard files. The existing CSV mapping, validation and duplicate flow must not change.
- **Windows:** there is no contact sync on Windows. The import screen explains how to export from Outlook, Outlook.com, Google or iCloud as CSV or vCard. These hints are the one allowed exception to the rule that no screen names a hidden source: the apps are named only as places to export from, never as sources to connect.
- **Deterministic search (contacts table search box and command palette):** name, full or partial email, and phone lookups work with no model installed or running, and the deterministic results make no AI call. Phone matching ignores spaces, dashes, brackets, a leading `+` or `00`, and extensions. It matches with or without a country code. A partial number of four or more digits matches every number that contains it; three digits or fewer run no phone match. Name matching ignores accents and case.
- **Performance:** each lookup returns in under one second on a 10,000-contact graph with no model, even for broad queries (results are capped, with a "more results" hint).
- **Release gate:** the no-model lookup checks (name, phone, email) run as an automated pass/fail test that can be rerun at release.
- **AI never blocks:** deterministic results render first. A plain-language interpretation, when local AI is available, is added in its own group and never delays or replaces them. With no model, the user sees results with no AI error, toast or endless spinner.
- **Assistant parity:** MCP name, phone and email lookups return the same contact IDs as in-app search, apart from contacts out of the assistant's scope. Sensitive-contact, scope and redaction rules still apply. The lookups work with only imported contacts and no model.
- **Graph standalone:** `/network` draws imported contacts and relations, including contacts with no relations, and has no control that leads to a hidden feature.
- **No data loss:** hiding sources and upgrading delete no graph data.
- **Accessibility and i18n:** WCAG 2.1 AA on every new screen. Every new string in `en` and `fr` through `useTranslation()`, with plural-aware counts that follow the French rules for 0 and 1, and no sentences built from fragments. The file-chooser and "no results" strings move to translation keys.

## Technical Decisions

- **KG landing:** vCard imports land as entities and relations, like the other imports. Phones are stored in E.164 like existing Phone entities. Duplicates are merged or skipped through the existing dedup rules, with thresholds from `DeduplicationConfig`.
- **Graph change events:** every import commit emits `kg:change` through `GraphChangePort` after the commit, so open graph views update.
- **Schema changes ship as forward migrations.** For phone search, add a digits index only if performance needs it, and add nothing else. Phones that the earlier E.164 migration left unparsed must still match on their digits.
- **One matcher:** the contacts search box, the command palette and the `find-contacts` MCP tool (and its catalog entry) use the same deterministic matcher. Today `find-contacts` calls `AgentReadService.searchContacts`, and in-app search goes through `useContactTextSearch`, semantic search and an NL heuristic.
- **AI availability:** until Epic 91 lands, AI availability comes from the existing check. Epic 91 then replaces it with the single Ollama status read.
- **IPC and layering:** file I/O stays in the main process. Any new channel goes through `IPCHandlerFactory` with Zod validation, and the allowlist, preload and contract snapshot are updated in the same change (`npm run validate:ipc`). Services throw and handlers return `ServiceResult`. Data is snake_case behind the bridge and camelCase in typed clients.
- **Hidden sources:** surfaces must not link to hidden features. A build-time hidden-source list (Epic 89) is the reference.
- **Design tokens:** colour tokens come with dark twins and map to the existing CSS variables (no new colour family). Graph mark tokens apply 55% opacity in light and 40% in dark, in code. The typography is Rethink Sans on the 14px root, with nothing below 11px and no truncation. The radius, spacing and elevation scales are part of the same token set. A contrast test checks every pair in the contrast table, light and dark: 4.5:1 for text and 3:1 for marks and the focus ring.

## UX & Interaction Patterns

- **Import page:** a real "Choose files" button plus drag and drop. Drag and drop is never the only way. A wrong file type gets an announced inline message. For vCard, the page lists the chosen files, then shows the duplicate options. Progress is announced at most every 25%. A partly unreadable file names every skipped entry, and unrepresentable entries are shown in a real list. A failed import shows the reason and "Try again", announced assertively. An empty file reports "no contacts found" for that file.
- **Export hints:** on Windows they are shown at the top of the page. On macOS they sit behind a collapsed "Exporting from another app" link. The block is its own component, so the onboarding import dialog can reuse it. Strings go under `import.exportHints.*`.
- **Controls:** every control shows a 2px `focus-ring` with a 2px offset. Decorative parts are `aria-hidden`, nothing is hover-only, and hit targets are at least 24×24. A screen has at most one primary (orange) button, and orange is never used for text or status.
- **`status-mark`:** six states (Done, In progress, Waiting, Needs attention, Failed, Not available). Each state has a shape as well as a colour and a name from `onboarding.status.*`. The mark itself is `aria-hidden`, and the ring does not turn under reduced motion.
- **`choice-row`:** a card container, not a button. Its slots are a primary button (44px tile, title, detail, chevron), a status, one 32px outline action and a note. It is rendered as a `ul`/`li` with `aria-describedby`. Unavailable rows use `aria-disabled`, never `disabled`, and rows in progress set `aria-busy`. All rows have equal weight, and none is preselected.
- **`setup-row`:** rendered inside an `ol`, with `aria-current="step"` on the row in progress. Rows update in place and never reorder. Only Needs attention shows a visible chip; the other states use `sr-only` prefixes.
- **`empty-choices`:** the compact form of `choice-row` (36px tile, no shadow, at most 480px wide, centred). It is shown on `/contacts` and `/network` only when no contact exists. It offers Apple Contacts sync (macOS only), Import a file (goes to `/import-contacts`) and Create a contact, with no hidden-source link. Strings go under `emptyChoices.*`. A search with no results keeps its own message, and the table's hard-coded "no results" text becomes a translation key.

## Cross-Story Dependencies

- Story 90.4 builds on the matcher from Story 90.3. Stories 90.5 and 90.6 consume both, and 90.6 asserts parity with them.
- Story 90.8's `empty-choices` is the compact form of Story 90.7's `choice-row`. The tokens and components from 90.7 are reused unforked by 90.8, 91.9, 92.4 and Epic 93.
- Epic 93's onboarding import dialog reuses the import engine from Story 90.1 and the export-hints component from Story 90.2.
- Story 90.5 uses the existing AI availability check now. Epic 91 swaps in the Ollama status read later.
- Epic 89 owns the hidden-source list and removes hidden-source text from the MCP tools and catalog. Story 90.6 covers only lookup parity.
