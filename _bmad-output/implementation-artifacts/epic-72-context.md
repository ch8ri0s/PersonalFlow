# Epic 72 Context: Sensitive Contacts Stay Private from Agents

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Let the user keep chosen relationships entirely away from AI assistants that connect to PersonalFLOW through the External Agent Surface (MCP). A contact or company the user marks Sensitive must be invisible to every assistant host — absent from search, query, path, network, counts and duplicate hints, and not-found when passed by id. Per-host Redaction Rules and a Summaries Only mode further limit what an enabled host receives, and free text that came from agents or outside content reaches an assistant only as marked, sanitised data. This matters because the assistant front-end only earns trust if private data provably stays on the machine.

## Stories

- Story 72.1: Mark a contact or company as sensitive
- Story 72.3: Hidden instructions in my data never reach an agent
- Story 72.4: Choose what agents never see
- Story 72.5: Sensitive and system entities are invisible to agents
- (Story 72.2 retired 2026-10-05; replaced by 72.5)

## Requirements & Constraints

- A Sensitive Entity never appears in any host's results, including search, path and network results, and its id behaves as not-found.
- Sensitive is a single global flag (not per host). It replaces any per-call "approve sensitive field" prompt; there is no per-call approval in v1.
- The flag is set by the user only. No Agent Surface path may write it.
- Marking/unmarking is a consent-relevant change and must be auditable as a `consent_change` that records only the entity id and the new value (no PII).
- The flag must survive merges (UI merge, dedup auto-merge) and undo-merge: winner is sensitive if either input was; undo restores each entity's own flag.
- New hosts default to redacting email, phone, notes and observations; Summaries Only returns only name, type, company and a rule-based one-line summary, with no Intelligence service called.
- Redaction is applied only in the response filter, never inside services.
- Untrusted free text is returned as `{ text, origin, authored_by }`, with linear (ReDoS-safe) instruction-pattern stripping that no setting can disable, failing closed per field.
- All user-facing strings use i18n keys (en and fr); icon-only controls need `aria-label`; modals need `DialogDescription`.
- CI gates apply: ≥80% diff coverage, IPC contract integrity, repository test coverage, component size limits, no new import cycles.

## Technical Decisions

- **Storage:** Sensitive lives in a new migration-backed satellite table `entity_sensitivity`, not in entity properties. Additive tables are created by the story that needs them (72.1 creates `entity_sensitivity`), as a self-contained native-ESM migration with a repository and a repository test.
- **Write path:** only renderer IPC, through a factory-registered, Zod-validated channel kept consistent across all IPC contract mirrors; never via the Agent Surface.
- **Change broadcast:** services emit graph changes through the injected `GraphChangePort` (emits after commit, dropped on rollback); services import no Electron and handlers do not broadcast directly.
- **Read scope (72.5):** every Agent Surface pack read service takes a mandatory `AgentReadScope` that excludes Sensitive entities and the system types `AuditLog`, `Consent`, `Setting` at query time; the dispatcher checks every entity-id argument against the scope.
- **Dispatcher pipeline (AD-22):** Zod validation → rate limit → consent gate → tool → response filter → audit, one dispatcher in Electron main.
- **Per-host settings (AD-25):** `redacted_fields` and `summaries_only` live in `agent_host_grants` (created by 71.3); changes apply on the next call and are audited as `consent_change`.
- **Audit:** consent changes and agent calls go through `AuditLogService`; never log raw params or PII.
- **Merge semantics:** canonical merge logic is `MergeOperationsService` (with `merge_history` for undo); dedup thresholds in `DeduplicationConfig`.

## UX & Interaction Patterns

- The Sensitive flag is set from the contact or company detail page header actions, as a "Keep private from AI assistants" toggle that explains the entity and everything attached to it are invisible to every assistant.
- Contact and company lists show a lock indicator with a text alternative for sensitive entities.
- Per-host redaction and Summaries Only are edited in the consent settings host matrix (Epic 71).

## Cross-Story Dependencies

- 72.1 depends on nothing and must land before the dispatcher train (70.2 + 71.2 + 71.3 + 72.5 + 72.4).
- 72.5 consumes 72.1's `entity_sensitivity` table to build `AgentReadScope`; it ships with the dispatcher (70.2) so no read is served without scope.
- 72.4 ships with 70.2 and depends on 71.3 (`agent_host_grants` storage).
- 72.3 follows the response filter (70.2 / 72.4).
- Agent Surface listener (70.1) is done; the dispatcher (70.2) is not.
