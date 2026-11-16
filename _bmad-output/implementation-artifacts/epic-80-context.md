# Epic 80 Context: Every Change Shows Up Live

<!-- Generated from planning artifacts. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Every committed write to the knowledge graph — from IPC handlers, sync engines, the agent broker, plugins or agents — updates the open app without polling. Services announce their own mutations through an injected `GraphChangePort`, delivered after commit, so a new caller never has to remember to broadcast and a rolled-back write is never announced. The Suggestions Inbox subscribes to these changes instead of polling. Enabler for live agent writes (FR-1).

## Stories

- Story 80.1: Graph-change port with after-commit delivery (done)
- Story 80.2: Entity and relationship writes announce themselves
- Story 80.3: Workflow and integration writes announce themselves
- Story 80.4: Suggestions Inbox updates live

## Requirements & Constraints

- After a successful graph mutation the renderer receives `kg:change` with a lowercase `entityType`; the emission comes from the service, not from each caller.
- An emission made inside a `TransactionManager` scope is buffered and delivered after the outermost COMMIT, and dropped on ROLLBACK; the scope survives `await`s. Outside a scope it is delivered on the same tick.
- Many emissions of the same `(entity_type, operation)` in one tick reach the renderer as one broadcast with merged ids.
- Renderer caches must not gate refetch; fix a missing emission, never add polling.
- Each service write method's test asserts its emission through a recording port, plus a rollback test asserting nothing is emitted.

## Technical Decisions

- Port payload is `{ entity_type, operation, entity_ids }` (snake_case, service side). The composition root injects the port; Electron gets the coalescing `broadcastKgChange` adapter, every other composition (MCP, CLI, scripts, tests) gets the no-op port by default.
- No file under `src/services/**` imports `electron` (lint-enforced).
- `EntityEventEmitter` / `RelationshipEventEmitter` stay in-domain for workflow subscribers; they fire before commit, so they are not the outward channel and nothing may broadcast from them.
- Migration: until its service emits, a path keeps its handler broadcast. Transient double emission is harmless (coalescing), but the end state is one emitter per mutation.
- CI ratchet (AD-20): a baseline of direct `broadcastKgChange` / `kg:change` `sendToRenderer` call sites outside the adapter; the count may only shrink, a PR that removes calls lowers the baseline in the same PR, and a missing or empty baseline fails closed.
- Plugins never construct a port; their writes emit through the host services they call (AD-8).

## Cross-Story Dependencies

- 80.1 first; 80.2–80.4 must finish before Story 77.6.
- 80.2 makes the entity/relationship facades emit; 80.3's still-unmigrated handlers double-announce until 80.3 removes their direct calls.
- 80.4 depends on suggestion emissions (`entity_type: 'suggestion'`) from 80.3.
