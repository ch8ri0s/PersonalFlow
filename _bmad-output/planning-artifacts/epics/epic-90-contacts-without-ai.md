---
epicNumber: 90
title: 'Contacts in and found without any AI'
status: 'validated'
program: 'contact-focused-release'
programFile: './program-contact-focused-release.md'
dependencies: []
sourceFile: '_bmad-output/planning-artifacts/epics/program-contact-focused-release.md (pre-shard, 2026-12-07)'
shardedAt: '2026-12-07'
---

## Epic 90: Contacts in and found without any AI

Users import vCards as well as CSV, from the contacts page with Windows export hints, and find any contact by name, phone in any formatting, or email within one second on 10,000 contacts. The graph and its empty state work with no model.

**Covers:** FR-L3 (engine), FR-L5 (`/import-contacts`), FR-L12, FR-L13, FR-L14, FR-L15, FR-L16, FR-L23 (lookups), FR-L26; NFR-CF1, NFR-CF3, NFR-CF7 and NFR-CF8 (part); AD-1, AD-15, AD-16/AD-28, AD-17; UX-DR1–UX-DR6, UX-DR20, UX-DR21, UX-DR23, UX-DR24, UX-DR28, UX-DR54, UX-DR55, UX-DR57, UX-DR63, UX-DR67 (`import.exportHints.*`, `emptyChoices.*`), UX-DR69 (export-hint exception). Code anchors from `origin/dev` on 2026-12-07: CSV import in `components/BulkImport/*` and `handlers/migrated/bulkImport/*` (`CSVUploadZone.tsx` is CSV-only; vCard exists only as an export format); phones are Phone entities in E.164 (migration `20260424120000`); search runs in the contacts table box and the command palette (`useContactTextSearch`, semantic search, NL heuristic); `find-contacts` calls `AgentReadService.searchContacts`.

### Story 90.1: Import vCard files from the contacts page

As a user,
I want to import one or more `.vcf` files at `/import-contacts`,
So that I can bring in contacts exported from any address book.

**Acceptance Criteria:**

**Given** `/import-contacts`
**When** I choose files with a real "Choose files" button or by drag and drop
**Then** it accepts one CSV file, or one or more vCard files (UX-DR57)
**And** a wrong file type gets an inline message that is announced

**Given** vCard 2.1, 3.0 and 4.0 files holding many contacts each
**When** I import them
**Then** names, phones, emails, organisation, job title, postal addresses and notes land as entities and relations (FR-L26, AD-1, AD-15), with phones stored in E.164 like other phones
**And** photos and groups are not imported (A-10)

**Given** duplicate options like CSV's
**When** an entry matches an existing contact
**Then** it is merged or skipped through the existing dedup rules (thresholds from `DeduplicationConfig`)

**Given** the import ends
**When** the report shows
**Then** it gives added, merged and skipped counts and names every entry it could not represent, in a real list; a partly unreadable file names every skipped entry
**And** a failed import shows the reason and "Try again"

**Given** any import commit
**When** it completes
**Then** `kg:change` is emitted after commit (AD-16/AD-28), so open graph views update
**And** the existing CSV mapping, validation and duplicate flow is unchanged

**Given** a vCard file with zero entries, a 2.1 file using `QUOTED-PRINTABLE` or `CHARSET=`, or folded lines
**When** it is imported
**Then** the empty file reports "no contacts found" for that file, and the encoded and folded entries parse correctly

**Given** an entry with no name but an email or phone
**When** it is imported
**Then** it is imported, named from the email or phone, not skipped

**Given** the same person twice across the chosen files or within one file, or the same file chosen twice
**When** the import runs
**Then** the person is merged once and the file is imported once

### Story 90.2: Windows export steps on the import page

As a Windows user,
I want the import page to tell me how to export my contacts,
So that I can get them in without a sync.

**Acceptance Criteria:**

**Given** Windows
**When** `/import-contacts` opens
**Then** export steps for Outlook, Outlook.com, Google and iCloud (as CSV or vCard) show at the top (FR-L5), with strings under `import.exportHints.*` in `en` and `fr`

**Given** macOS
**When** the page opens
**Then** the steps are not shown first; a collapsed "Exporting from another app" link reveals them

**Given** the export-steps block
**When** it is built
**Then** it is its own component, so Epic 93's import dialog can reuse it

**Given** these steps name Outlook and Google
**When** the hidden-source string check runs
**Then** they are the allowed UX-DR69 exception, naming these apps only as places to export from, never as sources to connect

### Story 90.3: Find a contact by name or email with no model

As a user,
I want to type a name or part of an email and get the matching contacts,
So that search works with no AI installed.

**Acceptance Criteria:**

**Given** no model installed or running
**When** I type a name, a full email address or part of one in the contacts search box or the command palette
**Then** matching contacts are listed (FR-L12, FR-L14)
**And** no AI call is made for the deterministic results

**Given** a graph of 10,000 contacts
**When** a performance test runs name and email lookups
**Then** each returns in under one second (NFR-CF1)

**Given** an install with no model
**When** the SM-L3 lookup checks run
**Then** they pass, as an automated test that can be rerun as a release gate (NFR-CF3)

**Given** a name typed without accents or in another case (for example "zoe")
**When** I search
**Then** it matches "Zoé"
**And** an empty query lists nothing

**Given** a query matching very many contacts (for example `@gmail.com`)
**When** I search
**Then** results are capped (starting value 50, tuned in the story) with a "more results" hint and still return in under one second

### Story 90.4: Find a contact by phone, whatever the formatting

As a user,
I want to type a phone number any way I like and find everyone who has it,
So that a number from a missed call or a business card finds the person.

**Acceptance Criteria:**

**Given** contacts with phones stored in E.164
**When** I type the number with spaces, dashes, brackets, a leading `+` or `00`
**Then** every contact with that number is returned (FR-L13)

**Given** a number typed with or without a country code
**When** I search
**Then** it matches either way, resolving the national form from the stored country and falling back to the system country

**Given** four or more digits
**When** I search
**Then** every number containing them matches (A-12)
**And** three digits or fewer do not run a phone match

**Given** 10,000 contacts
**When** a performance test runs phone lookups
**Then** each returns in under one second
**And** if a digits index is needed, a forward migration (AD-17) adds only that index

**Given** a number typed with an extension ("x123", "ext. 4")
**When** I search
**Then** the extension is ignored for matching

**Given** phones the E.164 migration left unparsed
**When** I search by digits
**Then** they still match on their digits

**Given** a query mixing letters and digits ("Al 1234")
**When** I search
**Then** both name and phone matching run

### Story 90.5: Search results first, AI beside them

As a user,
I want search results to appear at once even when local AI is also interpreting my question,
So that AI never slows or replaces what search can answer.

**Acceptance Criteria:**

**Given** a query that deterministic search can answer
**When** I type it in the command palette
**Then** deterministic results render first and are not delayed by the plain-language interpretation
**And** the interpretation, when it arrives, is added in its own group beside them and never replaces them (FR-L15)

**Given** no model is available
**When** I type a question-like query
**Then** I see the deterministic results and no AI error, toast or spinner (NFR-CF8)
**And** until Epic 91 lands, availability comes from the existing check; Epic 91 swaps in the AD-29 status read

### Story 90.6: Assistants find the same contacts as search

As an assistant user,
I want my assistant's contact lookups to return the same people as in-app search,
So that it never misses or invents a match.

**Acceptance Criteria:**

**Given** `find-contacts` and its AD-26 catalog entry
**When** an assistant looks up a name, a phone number in any formatting, or an email
**Then** it uses the same deterministic matcher as Stories 90.3 and 90.4
**And** AFE scope, sensitive-contact and redaction rules still apply (FR-L23)

**Given** a fixture graph
**When** a parity test runs each lookup in-app and through the tool
**Then** the contact IDs are equal, apart from out-of-scope contacts

**Given** only imported contacts, no hidden source and no model
**When** an assistant calls the lookups
**Then** they work

### Story 90.7: Shared setup building blocks

As a user,
I want every setup screen to use the same clear, accessible controls,
So that states read the same wherever I meet them.

**Acceptance Criteria:**

**Given** the DESIGN tokens
**When** this story lands
**Then** the colour tokens with dark twins, the graph mark tokens, Rethink Sans on the 14px root, and the radius, spacing and elevation scales exist (UX-DR1, UX-DR2, UX-DR4, UX-DR5)
**And** a contrast test checks every pair in the contrast table, light and dark (UX-DR3)

**Given** any control built from these blocks
**When** it is focused or targeted
**Then** it shows a 2px `focus-ring` with a 2px offset, decorative parts are `aria-hidden`, nothing is hover-only and hit targets are at least 24×24 (UX-DR6, UX-DR63)

**Given** `status-mark`
**When** it renders any of its six states
**Then** each state is named from `onboarding.status.*` in `en` and `fr` (UX-DR24)

**Given** `choice-row`
**When** it renders
**Then** it has UX-DR20's slots and visual states and UX-DR21's semantics (`ul`/`li`, name, `aria-describedby`, `aria-disabled` never `disabled`, `aria-busy` while in progress)

**Given** `setup-row`
**When** it renders inside an `ol`
**Then** it follows UX-DR23 (numbered mark, in-place updates, `aria-current="step"`, the visible chip only for Needs attention, `sr-only` prefixes otherwise)

**Given** these components
**When** later stories need them
**Then** Stories 90.8, 91.9, 92.4 and Epic 93 reuse them without forking

### Story 90.8: The graph and contacts list with nothing set up

As a new user,
I want the graph and contacts list to work with only imported contacts, and to offer the ways to add contacts when I have none,
So that I never hit a dead end.

**Acceptance Criteria:**

**Given** imported contacts, no hidden source and no model
**When** `/network` renders
**Then** contacts and relations are drawn, including contacts with no relations (FR-L16)
**And** no control leads to a hidden feature

**Given** no contacts
**When** `/network` or `/contacts` opens
**Then** each shows `empty-choices` (UX-DR28, UX-DR54, UX-DR55): compact rows with a 36px tile, no shadow, at most 480px wide and centred; Apple Contacts sync (macOS), Import a file (to `/import-contacts`) and Create a contact; no hidden-source link; strings under `emptyChoices.*`
**And** a search with no results keeps its own message

**Given** `empty-choices`
**When** it is built
**Then** it is the compact form of Story 90.7's `choice-row`, which Epic 93's step 1 reuses
