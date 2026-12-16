---
title: 'Sprint Change Proposal: typed person-to-person relations and intro paths join the Contact-Focused Release'
date: '2026-12-15'
author: 'bmad-correct-course (Claude); decisions by Olivier 2026-12-15'
mode: batch
status: 'approved 2026-12-15 (Olivier); edits applied on feature/epic-95-intro-paths'
scope: moderate
trigger: 'Olivier, 2026-12-15: "ship typed person-to-person relations and intro paths in this release"'
---

# Sprint Change Proposal: typed person-to-person relations and intro paths

## 1. Issue summary

**Type:** new requirement from the product owner. This is not a defect found during implementation.

The Contact-Focused Release (PRD `prd-PersonalFlow-2026-11-25`, Epics 89–94) says the graph shows "how people and organisations connect" (Pillar 2). The PRFAQ promises "trace intro paths" and "who introduced whom". Today a user can do neither from the app. The release PRD §6.2 row "Evidence Ledger, **introductions**, …" refers to Epics 19–22, which are the cloud N+2 introduction network (Convex, Clerk, encrypted cards). That is a different feature, and it stays out. Local intro paths over the user's own graph were never planned for this release.

**Evidence. Each item was checked against the code on `dev` at 08acd88b0, 2026-12-15:**

| #   | Finding                                                                                                                                                                                                                                     | Location                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| E1  | The app's IPC relation enum allows only `reports_to`, `manages` and `colleagues` between people.                                                                                                                                            | `src/electron/validation/relationSchemas.ts:8-25`                                               |
| E2  | The MCP vocabulary uses different names: `knows`, `colleague_of`, `classmate_of`, `neighbor_of`, `family_of`, `referred_by`, `mentored_by`, `reports_to`, `introduced_by`. A relation an assistant would create fails the app's own schema. | `src/mcp/catalog/vocabularies.ts:47-60`                                                         |
| E3  | `RelationType` still carries `\| string`. The database has no CHECK, and the validator lets unknown types through. AD-15 is not enforced for person types.                                                                                  | `RelationshipService.types.ts:12-47`; `RelationshipValidator.ts:151-154`                        |
| E4  | No renderer surface creates, lists or ends a typed person-to-person relation. The only `kg:relation:create` caller writes `has_email` / `has_phone`. There is no end or delete IPC.                                                         | `useBulkAdd.ts:298,318`; `src/main/preload/relation.ts`                                         |
| E5  | MCP `find-path` follows **outgoing edges only**. If A `knows` B, no path is found from B to A, and contact→company→contact paths are never found.                                                                                           | `RelationshipNetworkService.ts:244-268`                                                         |
| E6  | The app's `kg:search:findPath` is a bidirectional, unweighted BFS. It is a second implementation that ranks differently from MCP.                                                                                                           | `NetworkSearchService.ts:419,552`                                                               |
| E7  | Paths have no origin. Connection degrees on the profile are counted from the contact itself, not from the user. A `User` entity exists, but no relation links it to contacts.                                                               | `ContactConnectionsSection.tsx:65-73`; `UserService.ts:409-416`                                 |
| E8  | The path UI is orphaned. `useConnectionPath`, `useAllPaths` and `AlternatePathSelector` are imported only by barrels and tests, and no route mounts them.                                                                                   | `hooks/domain/index.ts`, `components/shared/index.ts`, `AppRoutes.tsx`                          |
| E9  | `relationship_scores` mixes in email and calendar co-attendance (`has_email_12m`, `has_calendar_12m`, `coattend`). Ranking intro paths with it would leak hidden-source signal (FR-L9, FR-L11).                                             | `migrations/20261018300000-add-relationship-scores.ts`                                          |
| E10 | `link-contacts` writes directly and is not served to assistants. The kind `new_relation` exists in the `ai_suggestions` union but has **no applier**.                                                                                       | `linkContacts.ts:84-89`; `served.ts:20-41`; `AISuggestion.types.ts:29`; `suggestionAppliers.ts` |
| E11 | The served skill tells users to link contacts in the app, which the app cannot do today.                                                                                                                                                    | `src/mcp/skill/skillContent.ts`                                                                 |

**Decisions taken by Olivier on 2026-12-15, in answer to the questions this workflow raised:**

- **D1 Vocabulary.** Ship the full MCP person list plus `manages`. That is ten person-to-person types, listed in §4.2. Legacy `colleagues` rows are migrated forward to `colleague_of`.
- **D2 Path origin.** Use an explicit "I know them" marker: a `knows` relation from the user's own `User` entity ("You") to the contact. Intro paths start only from those contacts.
- **D3 Assistants.** Serve `link-contacts` to assistants as a **proposal** (`new_relation`) that the user accepts in the Suggestions view. `remove-relation` stays unserved.
- **D4 Mode.** Batch.

## 2. Impact analysis

### Epic impact

- **Epics 89–93 (done):** no rework. FR-L9's hidden-source inventory gains the new surfaces, which must not lead to a hidden source.
- **Epic 94 (backlog):** unaffected. It can run in parallel with the new epic, and neither depends on the other.
- **New Epic 95, "Who knows whom, and who can introduce me" (7 stories):** added to the program. Epic 95 is free: there is no file, no tracker row, and the program's `epicNumberCeiling` is 88.
- **Epic 48 (structural / inference tiers, post-release backlog):** not pulled in. 95.1's vocabulary is a prerequisite it will reuse.
- **Epics 19–22 (cloud N+2 introductions):** stay out of this release. The PRD row is split so the two features are no longer confused.
- **Epic 03 stories 3.5 / 3.7 (path finder UI, marked done):** their components are reused by 95.4 and 95.5, not rewritten. Their tracker rows stay `done`, with a note that the UI was orphaned until Epic 95.

### Artifact conflicts

| Artifact                 | Conflict                                                                                                                                                             | Change                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| PRD 2026-11-25           | Pillar 2 and JTBD don't mention intro paths. §6.2 lumps "introductions" into one row. No FR covers relations or paths.                                               | New §4.7 with FR-L34 to FR-L39, a JTBD line, a §6.1 line, the §6.2 row split, and a §8 override row for AFE. See §4.1.   |
| Architecture             | AD-15 (closed union) isn't enforced for person types, and two vocabularies exist. AD-23 lists `link-contacts` as propose-only but it is unserved and has no applier. | AD-15 and AD-23 amendments. See §4.3.                                                                                    |
| UX 2026-11-26            | No surface exists for the relationship card, the "I know them" toggle, the intro panel or relation proposals.                                                        | A short EXPERIENCE.md section with states, i18n namespaces and a11y rules. See §4.4.                                     |
| Program file             | Ceiling 88. The FR inventory stops at FR-L33.                                                                                                                        | Ceiling becomes 95, Epic 95 is listed, and FR-L34 to FR-L39 are added (cited as FR-CF34 to FR-CF39 outside the program). |
| sprint-status.yaml       | No Epic 95.                                                                                                                                                          | Add `epic-95: backlog`, seven story rows `backlog`, and `epic-95-retrospective: optional`.                               |
| Skill / catalog snapshot | E11. The `find-path` description promises outgoing-only semantics.                                                                                                   | Regenerated by 95.6 and 95.7. The existing snapshot SHA test enforces this.                                              |

### Technical impact

- **One forward migration** (AD-17) maps `colleagues` to `colleague_of`. It is idempotent, and no CHECK constraint is added, because legacy free-string rows of other kinds exist. Validation stays at the IPC and service boundary.
- **One new IPC family member:** `kg:relation:end` (soft end: sets `valid_to` and `is_current = 0`), plus `kg:relation:delete` for a relation entered by mistake (soft delete). Both follow the five-step handler ritual and emit `kg:change` via `GraphChangePort` (AD-16, AD-28).
- **One path service** used by both the app IPC and MCP `find-path`. The MCP-only outgoing BFS is retired, which ends the E5/E6 fork.
- **No new tables.** "You" is the existing single `User` entity.

## 3. Recommended approach

**Direct adjustment:** add Epic 95 to the current program. Nothing needs rolling back, and the MVP is not reduced.

- **Effort:** medium. That is 7 stories, about 5–7 engineer-days at the pace bmad-build reached on Epics 92–93. Most of the plumbing exists: the BFS, path components, symmetric helper, suggestion pipeline and graph-change port.
- **Risk:** medium.
  - (a) **Assistant write scope widens (D3).** This is mitigated because it is proposal-only, the user accepts every relation, and the existing per-(host, session) cap applies.
  - (b) **No UX mockups exist for the three new surfaces.** This is mitigated by building them inside existing DESIGN.md components (Card, Select, Command-style contact picker, Badge). An optional `bmad-ux` pass can come before 95.2.
  - (c) **Path ranking could leak hidden sources (E9).** This is mitigated by the FR-L37 rule and a test that seeds Gmail and calendar interactions and asserts the order is unchanged.
- **Timeline:** Epic 95 runs in parallel with Epic 94. Neither gates the other. FR-L9 / SM-L6 (the release walkthrough) includes the Epic 95 surfaces.

## 4. Detailed change proposals

### 4.1 PRD `prds/prd-PersonalFlow-2026-11-25/prd.md`

**§1 Vision, pillar 2.**
OLD: `2. **Graph view**: see how people and organisations connect.`
NEW: `2. **Graph view**: see how people and organisations connect, record who knows whom, and find who can introduce you.`

**§2.1 JTBD.** Append:
`- When I want to meet someone, I want to see who in my network can introduce me, and whom to ask first.`

**New §4.7 "Relationships and intro paths"** (after §4.6):

> #### FR-L34: Typed relations between people
>
> The user can record how two contacts are related, choosing one type from a fixed list: knows, colleague of, classmate of, neighbour of, family of, referred by, mentored by, reports to, manages, introduced by. Symmetric types (knows, colleague of, classmate of, neighbour of, family of) read the same from both sides. Directed types show their inverse wording from the other side (for example "reports to Ana" on one profile and "manages Ben" on the other). The app, the import paths and the MCP server accept the same list.
>
> #### FR-L35: Relations on the contact profile
>
> A contact's profile lists their direct relations to other people, with the type, from that contact's point of view. From there the user can add a relation (pick a contact and a type), end a relation that no longer holds (it stays in history), or delete one entered by mistake. A relation appears on both contacts' profiles at once.
>
> #### FR-L36: "I know them"
>
> The user can mark a contact as someone they know personally, and unmark them. Marked contacts are where intro paths start. No contact is marked automatically.
>
> #### FR-L37: Intro path to a person
>
> From a contact's profile the user asks how to reach them. The app shows up to five paths, each starting from a contact the user knows (FR-L36), at most four introductions long, with the first person named as "ask first". Paths use only relations the user or an accepted proposal recorded. Ranking is by length, then by relation type, then by when the user or an assistant last recorded an interaction with the first person (FR-L11). Nothing from a hidden source and no inferred connection affects which paths appear or their order. When no path exists, the app says so and suggests marking people the user knows. The answer comes within one second on a graph of 10,000 contacts.
>
> #### FR-L38: Intro path to someone at an organisation
>
> From an organisation's page the user asks how to reach someone there. The paths end at the organisation's current employees and follow FR-L37's rules.
>
> #### FR-L39: Assistants see the same paths and may propose relations
>
> `find-path` gives an assistant the same paths and the same "ask first" person as the app, for a person or an organisation target, subject to the Assistant Front-End PRD's scope and redaction rules. An assistant may propose a relation between two contacts with `link-contacts`. The proposal appears in the Suggestions view, and nothing changes in the graph until the user accepts it. Assistants cannot end or delete relations.

**§6.1 In scope.** Append:
`- Typed person-to-person relations, "I know them", and intro paths in the app and for assistants (FR-L34 to FR-L39).`

**§6.2.** Split the row:
OLD: `| Evidence Ledger, introductions, licensing, macOS Share Extension | Epics 74–76, 19–22, 24, 66–67 | Unbuilt and not planned for this release [A-9] |`
NEW:
`| Evidence Ledger, licensing, macOS Share Extension | Epics 74–76, 24, 66–67 | Unbuilt and not planned for this release [A-9] |`
`| Network introductions between PersonalFLOW users (cloud N+2 requests, intro inbox) | Epics 19–22 | Unbuilt and not planned. Local intro paths over the user's own graph are in scope (FR-L37, FR-L38) |`

**§8 Overrides.** Add a row:
`| AFE PRD | Agent write tools beyond add-contact unserved until the Review Console (FR-4 to FR-7) | link-contacts is served as a proposal (FR-L39); remove-relation and the other write tools stay as they are |`

**§7.1 SM-L6.** Append: "The walkthrough includes the relation card, the intro panels and relation proposals."

### 4.2 Program file `epics/program-contact-focused-release.md`

- Frontmatter: `epicNumberCeiling: 95`, with comment `# Epic 95 added 2026-12-15 by sprint-change-proposal-2026-12-15.md`.
- FR inventory: add a section "Relationships and intro paths (PRD §4.7)" with FR-L34 to FR-L39 as written above.
- Epic list: add Epic 95. Order: `89 ∥ 90 ∥ 91, then 92, 93, 94; 95 ∥ 94`.

**New file `epics/epic-95-who-knows-whom-and-intro-paths.md`**, holding the stories below. They are written as tracer bullets: each one runs UI → typed IPC client → handler → service → repository → SQLite, with tests.

**Shared vocabulary (95.1 and every story after it):**

| Type          | Symmetric | Inverse wording (from the `to` side) |
| ------------- | --------- | ------------------------------------ |
| knows         | yes       | —                                    |
| colleague_of  | yes       | —                                    |
| classmate_of  | yes       | —                                    |
| neighbor_of   | yes       | —                                    |
| family_of     | yes       | —                                    |
| reports_to    | no        | manages                              |
| manages       | no        | reports to                           |
| mentored_by   | no        | mentors                              |
| referred_by   | no        | referred                             |
| introduced_by | no        | introduced                           |

Storage rule: **one row per relation, never two.** Symmetric types are read in both directions. `reports_to(A,B)` and `manages(B,A)` mean the same thing. Creating one when the other is current is refused as a duplicate, and the UI offers it from either side.

#### Story 95.1: One person-to-person vocabulary

As a user, I want the app and my assistant to agree on what kinds of relation exist, so that a relation recorded anywhere can be read everywhere.

- **Given** the shared module `src/shared/relations/personRelationTypes.ts` (list, symmetric set, inverse map), **when** `relationSchemas.ts`, `vocabularies.ts` (`LINK_RELATION_TYPES`) and `RelationType` are built, **then** all three derive their person types from that module. A test fails if one of them lists a person type the module does not.
- **Given** an install with `colleagues` rows, **when** the forward migration runs, **then** they become `colleague_of`, keeping ids, properties and dates. Running it twice changes nothing.
- **Given** a create request with a person type between two Person entities, **when** the reverse or inverse current relation already exists, **then** it is refused as a duplicate.
- **Given** a person type used between a Person and a non-Person, **when** it is created, **then** `RelationshipValidator` refuses it.
- **Given** the graph view, **when** it draws person-to-person edges, **then** each edge has the translated type label (en, fr), and `relationshipTransformers.ts` maps all ten types.
- Architecture: AD-15 amendment (§4.3) lands with this story.

#### Story 95.2: Relations on the contact profile

As a user, I want to add, see, end and delete how a contact is related to other people from their profile, so that my graph records who knows whom.

- **Given** a contact profile, **when** it opens, **then** a "Relationships" card lists current direct person relations, with the type worded from this contact's side (FR-L34 inverse), the other contact's name as a link, and the date added. Ended relations are under a collapsed "Past" group.
- **Given** "Add relationship", **when** the user picks a contact (searchable picker using deterministic search, excluding this contact) and a type, **then** the relation is saved through typed IPC → `kg:relation:create`, appears on both profiles without reload (`kg:change`), and the graph view shows the edge.
- **Given** a current relation, **when** the user chooses End, **then** `kg:relation:end` sets `valid_to` to today and `is_current` to 0, and it moves to Past on both profiles. **When** the user chooses Delete and confirms, **then** `kg:relation:delete` soft-deletes it and it disappears from both.
- **Given** a duplicate under the 95.1 rule, **when** saved, **then** the user sees the existing relation named, not an error code.
- **Given** keyboard-only use and a screen reader, **then** the card, the picker and the type select are reachable and labelled, the dialog has a `DialogDescription`, and every string is an i18n key under `contact.relationships.*` (en, fr).
- **Given** a relation that came from a hidden source, **then** it is listed and editable like any other (FR-L10).

#### Story 95.3: "I know them"

As a user, I want to mark the contacts I know personally, so that intro paths start from real acquaintances.

- **Given** a contact profile, **when** the user switches on "I know them", **then** a `knows` relation from the single `User` entity to the contact is created. Switching it off ends that relation. The state shows on reopen.
- **Given** the contacts list, **when** the user filters by "People I know", **then** only marked contacts show.
- **Given** a fresh install or an upgrade, **then** no contact is marked automatically.
- **Given** the Relationships card, **then** the `User` relation is not listed as a person relation. It is represented only by the toggle.
- **Given** an assistant reading the contact, **then** the marker is exposed as `known_personally: true|false`.

#### Story 95.4: How can I reach this person?

As a user, I want to see who can introduce me to a contact and whom to ask first.

- **Given** one path service in main (`IntroPathService`), **when** called with a person target, **then** it runs a bidirectional search over current person-to-person relations and current `works_at` links, starting from the FR-L36 set, with depth ≤ 4, and returns up to 5 ranked paths.
- **Given** ranking, **then** the order is: path length, then the sum of relation-type weights (constant table in the service: family/colleague/reports/manages strong; knows/mentored/introduced/referred medium; classmate/neighbour/shared employer weak), then recency of the first hop's last interaction recorded by the user or an assistant (FR-L11). `relationship_scores` is **not** read.
- **Given** Gmail or calendar interactions, inferred `met_at` edges (experimental flag) or relations of a hidden-only source type in the seed data, **when** paths are computed, **then** the set and order of paths are identical to a seed without them.
- **Given** the contact profile, **when** the user opens "How can I reach {name}?", **then** the panel shows the best path with "Ask {first} first" and lets the user switch between alternatives. It reuses `useAllPaths`, `ConnectionPath` and `AlternatePathSelector`, which are mounted for the first time. Each person in the path is a link.
- **Given** the target is already marked "I know them", **then** the panel says so instead of showing a path.
- **Given** no FR-L36 contacts, or no path, **then** the panel says why and offers "Mark people you know".
- **Given** a 10,000-contact seeded graph, **then** the answer comes within 1 s (integration test with a budget).
- `kg:search:findPath` / `findAllPaths` delegate to `IntroPathService`. The NetworkSearchService BFS is removed or wrapped, leaving no second implementation.

#### Story 95.5: How can I reach someone at this organisation?

As a user, I want to see who can introduce me to someone at an organisation.

- **Given** an organisation page, **when** the user opens "How can I reach someone at {org}?", **then** paths end at any **current** employee (`works_at` with `properties.is_current`), follow 95.4's rules, and name both the target employee and the person to ask first.
- **Given** an employee who is already marked "I know them", **then** they are listed first as "You already know {name} there".
- **Given** no current employees, **then** the panel says so.

#### Story 95.6: Assistants find the same intro paths

As a user asking my assistant "how can I get introduced to X / someone at Y?", I want the same answer as the app.

- **Given** `find-path` with `to_id` (person or organisation) and no `from_id`, **then** it calls `IntroPathService` and returns the same ranked paths and `ask_first` as the app, subject to `AgentReadScope` and redaction (a hidden or sensitive node is never expanded or named).
- **Given** `from_id`, **then** the search starts from that contact, bidirectionally. The outgoing-only BFS in `RelationshipNetworkService.findPath` is retired.
- **Given** the catalog snapshot, skill text and tool descriptions, **then** they are regenerated: the description says paths start from people the user knows. The skill's "link contacts in the app" line points to the Relationships card. The committed-artifact SHA test passes.
- **Given** the PRD 2026-09-08 golden prompt "find an intro path", **then** it is added to the MCP eval set if it is absent.

#### Story 95.7: Assistants propose relations

As a user, I want my assistant to suggest who knows whom, and to decide myself what enters my graph.

- **Given** `link-contacts` from a granted assistant, **then** it writes an `ai_suggestions` row of kind `new_relation` (`source_context = 'agent:<host_id>'`, provenance stamp) and **no relation**. The tool is added to `LEDGER_SERVED_WRITE_TOOLS` and stays propose under any grant (AD-23).
- **Given** the proposal, **then** the Suggestions view shows "{A} {type wording} {B}", with the assistant's context. Accept creates the relation through the 95.1 rules (a duplicate is accepted as a no-op and reported). Dismiss archives it.
- **Given** the `new_relation` applier, **then** it is the only applier for that kind, and approving an unknown kind still throws.
- **Given** a type outside the shared list, or a non-Person endpoint, **then** the tool refuses it before any proposal is written.
- **Given** `remove-relation`, **then** it stays unserved.
- Architecture: the AD-23 amendment (§4.3) lands with this story.

**Dependencies:** 95.1 → 95.2 → 95.3 → 95.4 → {95.5, 95.6}; 95.7 after 95.1, in parallel with 95.2 to 95.6.

### 4.3 Architecture `architecture.md`

**AD-15 amendment.** Append to Rule:

> Amended 2026-12-15 (Epic 95): person-to-person types are one closed list in `src/shared/relations/personRelationTypes.ts`. That is the single source for the IPC schema, the MCP vocabulary and the `RelationType` union, and it holds the symmetric set and the inverse map. Each relation is stored as one row; symmetric types are read both ways, and an inverse pair (`reports_to` / `manages`) is one fact, so the second is refused as a duplicate. The user's "I know them" marker is a `knows` relation from the single `User` entity; it is the origin of intro paths and is not listed as a person relation.

**AD-23 amendment.** In "Write classes", after the `link-contacts` clause:

> Amended 2026-12-15 (Olivier, sprint-change-proposal-2026-12-15 D3): `link-contacts` is served. It writes a `new_relation` proposal and never a relation; its applier validates against AD-15's person list. The end branch of `remove-relation` stays unserved.

**New consistency convention** (under "Consistency Conventions"):

> Intro paths have one implementation (`IntroPathService`), used by `kg:search:findPath` and MCP `find-path`. Path ranking never reads `relationship_scores` or any signal derived from a hidden source (AD-31).

### 4.4 UX `ux-designs/ux-PersonalFlow-2026-11-26/EXPERIENCE.md`

Add the section "Relationships and intro paths (Epic 95, 2026-12-15)":

| Surface                    | Where                                                   | States                                                                                               | i18n namespace             |
| -------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------- |
| Relationships card         | Contact profile, Information tab, below contact details | empty ("No relationships yet" + Add), list, past (collapsed), adding (dialog), duplicate notice      | `contact.relationships.*`  |
| "I know them" toggle       | Contact profile header                                  | off, on                                                                                              | `contact.knowPersonally.*` |
| Intro panel (person)       | Contact profile, "How can I reach {name}?"              | loading, path(s) with "Ask {name} first", already known, no origin ("Mark people you know"), no path | `introPaths.*`             |
| Intro panel (organisation) | Organisation page                                       | same as person, plus "no current employees"                                                          | `introPaths.*`             |
| Relation proposal          | Suggestions view row                                    | pending, accepted, dismissed, duplicate-accepted                                                     | `suggestions.relation.*`   |

Rules: existing DESIGN.md components only. The type select lists the ten types in their wording from the current contact's side. Each path step is a link with an accessible name like "Ask Ana Ruiz first, she knows Ben Ortiz". The panels announce results in a polite live region, and the spinner is decorative. Built inside existing components, no mockup required. An optional `bmad-ux` pass can come before 95.2.

### 4.5 `sprint-status.yaml`

After the `epic-94` block:

```yaml
epic-95: backlog # Who knows whom, and who can introduce me (7 stories). Added 2026-12-15 by sprint-change-proposal-2026-12-15.md (FR-L34..FR-L39 / FR-CF34..39); runs in parallel with Epic 94
95-1-one-person-to-person-vocabulary: backlog
95-2-relations-on-the-contact-profile: backlog
95-3-i-know-them: backlog
95-4-how-can-i-reach-this-person: backlog
95-5-how-can-i-reach-someone-at-this-organisation: backlog
95-6-assistants-find-the-same-intro-paths: backlog
95-7-assistants-propose-relations: backlog
epic-95-retrospective: optional
```

Then run `node scripts/check-sprint-status.cjs`. CI fails on drift.

## 5. Implementation handoff

- **Scope: moderate.** One new epic, PRD additions, two AD amendments, and no replan of done work.
- **Applied by this workflow on approval:** §4.1 to §4.5 (planning artifacts only), on a `feature/epic-95-intro-paths` branch from `dev`.
- **Then Developer (bmad-build), one story per PR, in dependency order,** starting with 95.1. Each story: spec → red tests → code → `npm run typecheck`, `npm run lint`, affected tests → bmad-code-review → PR to `dev`. Olivier merges.
- **Success criteria for the release:**
  1. A user records "Ana reports to Ben" on Ana's profile and sees "manages Ana" on Ben's, without reload.
  2. With Ana marked "I know them", Ben's profile and Ben's organisation page show a path with "Ask Ana first".
  3. An assistant's `find-path` returns the same first path. Its `link-contacts` appears in Suggestions and changes nothing until it is accepted.
  4. The seeded hidden-source parity test passes, and the FR-L9 walkthrough covers the new surfaces.
  5. Paths come within 1 s on 10,000 contacts.
