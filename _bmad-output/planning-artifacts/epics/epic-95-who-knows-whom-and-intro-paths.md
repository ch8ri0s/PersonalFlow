---
epicNumber: 95
title: 'Who knows whom, and who can introduce me'
status: 'validated'
program: 'contact-focused-release'
programFile: './program-contact-focused-release.md'
dependencies: []
sourceFile: '_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-15.md (approved by Olivier 2026-12-15)'
---

## Epic 95: Who knows whom, and who can introduce me

Users record how their contacts are related from one shared list of types, see each relation on both profiles, mark the people they know personally, and ask how to reach a person or someone at an organisation. The answer is a ranked set of paths that names whom to ask first. Assistants get the same paths and may propose relations, which the user accepts.

**Covers:** FR-L34 to FR-L39; FR-L9 and FR-L11 (no hidden-source signal in ranking); AD-15 (amended 2026-12-15), AD-16, AD-17, AD-23 (amended 2026-12-15), AD-28, AD-31.

**Shared vocabulary (95.1, used by every later story):**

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

Storage rule: one row per relation, never two. Symmetric types are read in both directions. `reports_to(A,B)` and `manages(B,A)` are the same fact: creating one while the other is current is refused as a duplicate.

**Order:** 95.1 → 95.2 → 95.3 → 95.4 → {95.5, 95.6}. 95.7 can start after 95.1. Each story is a tracer bullet through UI → typed IPC client → handler → service → repository → SQLite, with tests.

### Story 95.1: One person-to-person vocabulary

As a user,
I want the app and my assistant to agree on what kinds of relation exist,
So that a relation recorded anywhere can be read everywhere.

**Acceptance Criteria:**

**Given** the shared module `src/shared/relations/personRelationTypes.ts` (the list, the symmetric set and the inverse map)
**When** `relationSchemas.ts`, `vocabularies.ts` (`LINK_RELATION_TYPES`) and the `RelationType` union are built
**Then** all three take their person types from that module
**And** a test fails if any of them lists a person type the module does not

**Given** an install with `colleagues` rows
**When** the forward migration runs
**Then** they become `colleague_of`, keeping ids, properties and dates
**And** running it twice changes nothing

**Given** a create request with a person type between two Person entities
**When** the reverse (symmetric) or inverse (directed) current relation already exists
**Then** it is refused as a duplicate, naming the existing relation

**Given** a person type between a Person and a non-Person
**When** it is created
**Then** `RelationshipValidator` refuses it

**Given** the graph view
**When** it draws person-to-person edges
**Then** each edge has the translated type label (en, fr)
**And** `relationshipTransformers.ts` maps all ten types

### Story 95.2: Relations on the contact profile

As a user,
I want to add, see, end and delete how a contact is related to other people from their profile,
So that my graph records who knows whom.

**Acceptance Criteria:**

**Given** a contact profile
**When** it opens
**Then** a "Relationships" card lists current direct person relations, with the type worded from this contact's side, the other contact's name as a link, and the date added
**And** ended relations sit in a collapsed "Past" group

**Given** "Add relationship"
**When** the user picks a contact (searchable picker on deterministic search, excluding this contact) and a type
**Then** the relation is saved through the typed IPC client → `kg:relation:create`
**And** it appears on both profiles without reload (`kg:change`) and as an edge in the graph view

**Given** a current relation
**When** the user chooses End
**Then** `kg:relation:end` sets `valid_to` to today and `is_current` to 0, and it moves to Past on both profiles
**When** the user chooses Delete and confirms
**Then** `kg:relation:delete` soft-deletes it and it disappears from both

**Given** a duplicate under the 95.1 rule
**When** saved
**Then** the user sees the existing relation named, not an error code

**Given** keyboard-only use and a screen reader
**Then** the card, the picker and the type select are reachable and labelled, the dialog has a `DialogDescription`, and every string is an i18n key under `contact.relationships.*` (en, fr)

**Given** a relation that came from a hidden source
**Then** it is listed and editable like any other (FR-L10)

### Story 95.3: "I know them"

As a user,
I want to mark the contacts I know personally,
So that intro paths start from real acquaintances.

**Acceptance Criteria:**

**Given** a contact profile
**When** the user switches on "I know them"
**Then** a `knows` relation from the single `User` entity to the contact is created
**And** switching it off ends that relation, and the state shows on reopen

**Given** the contacts list
**When** the user filters by "People I know"
**Then** only marked contacts show

**Given** a fresh install or an upgrade
**Then** no contact is marked automatically

**Given** the Relationships card
**Then** the `User` relation is not listed as a person relation; only the toggle represents it

**Given** an assistant reading the contact
**Then** the marker is exposed as `known_personally: true|false`

### Story 95.4: How can I reach this person?

As a user,
I want to see who can introduce me to a contact and whom to ask first,
So that I know which acquaintance to message.

**Acceptance Criteria:**

**Given** one path service in main (`IntroPathService`)
**When** it is called with a person target
**Then** it searches current person-to-person relations and current `works_at` links in both directions, starting from the FR-L36 set, to a depth of at most 4
**And** it returns up to 5 ranked paths

**Given** ranking
**Then** paths are ordered by length, then by the sum of relation-type weights (a constant table in the service: family, colleague, reports to and manages are strong; knows, mentored, introduced and referred are medium; classmate, neighbour and a shared employer are weak), then by the recency of the first hop's last interaction recorded by the user or an assistant (FR-L11)
**And** `relationship_scores` is not read

**Given** seed data with Gmail or calendar interactions, inferred `met_at` edges (experimental flag) or relations of a hidden-only source type
**When** paths are computed
**Then** the set and order of paths are identical to the seed without them

**Given** the contact profile
**When** the user opens "How can I reach {name}?"
**Then** the panel shows the best path with "Ask {first} first" and lets the user switch between alternatives, with each person a link
**And** it reuses `useAllPaths`, `ConnectionPath` and `AlternatePathSelector`, mounted for the first time

**Given** the target is already marked "I know them"
**Then** the panel says so instead of a path

**Given** no FR-L36 contacts, or no path
**Then** the panel says why and offers "Mark people you know"

**Given** a seeded 10,000-contact graph
**Then** the answer comes within 1 s (an integration test with a budget)

**Given** `kg:search:findPath` / `findAllPaths`
**Then** they delegate to `IntroPathService`; no second BFS implementation remains

### Story 95.5: How can I reach someone at this organisation?

As a user,
I want to see who can introduce me to someone at an organisation,
So that I can get a foot in the door there.

**Acceptance Criteria:**

**Given** an organisation page
**When** the user opens "How can I reach someone at {org}?"
**Then** paths end at any current employee (`works_at` with `properties.is_current`), follow 95.4's rules, and name both the target employee and the person to ask first

**Given** an employee already marked "I know them"
**Then** they are listed first as "You already know {name} there"

**Given** no current employees
**Then** the panel says so

### Story 95.6: Assistants find the same intro paths

As a user asking my assistant "how can I get introduced to X / someone at Y?",
I want the same answer as the app,
So that the two never disagree.

**Acceptance Criteria:**

**Given** `find-path` with `to_id` (a person or an organisation) and no `from_id`
**Then** it calls `IntroPathService` and returns the same ranked paths and `ask_first` as the app, subject to `AgentReadScope` and redaction (a hidden or sensitive node is never expanded or named)

**Given** `from_id`
**Then** the search starts from that contact and runs in both directions
**And** the outgoing-only BFS in `RelationshipNetworkService.findPath` is retired

**Given** the catalog snapshot, the skill text and the tool descriptions
**Then** they are regenerated: the description says paths start from people the user knows, the skill's "link contacts in the app" line points to the Relationships card, and the committed-artifact SHA test passes

**Given** the PRD 2026-09-08 golden prompt "find an intro path"
**Then** it is in the MCP eval set

### Story 95.7: Assistants propose relations

As a user,
I want my assistant to suggest who knows whom,
So that my graph grows while I decide what enters it.

**Acceptance Criteria:**

**Given** `link-contacts` from a granted assistant
**Then** it writes an `ai_suggestions` row of kind `new_relation` (`source_context = 'agent:<host_id>'`, provenance stamp) and no relation
**And** the tool is in `LEDGER_SERVED_WRITE_TOOLS` and stays propose under any grant (AD-23)

**Given** the proposal
**Then** the Suggestions view shows "{A} {type wording} {B}" with the assistant's context
**And** Accept creates the relation under the 95.1 rules (a duplicate is accepted as a no-op and reported), and Dismiss archives it

**Given** the `new_relation` applier
**Then** it is the only applier for that kind, and approving an unknown kind still throws

**Given** a type outside the shared list, or an endpoint that is not a Person
**Then** the tool refuses it before any proposal is written

**Given** `remove-relation`
**Then** it stays unserved
