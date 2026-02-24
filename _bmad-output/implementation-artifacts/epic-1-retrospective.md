# Epic 1 Retrospective: Core Contact & Company Management

**Date:** 2026-02-08
**Epic Status:** Done (13/13 stories)
**Facilitator:** Claude Opus 4.5 (BMAD Retrospective Workflow)

---

## Team Participants (Party Mode)

- **👔 Bob** - Scrum Master (Facilitator)
- **🎯 Alice** - Product Owner
- **💻 Charlie** - Senior Developer

---

## Executive Summary

Epic 1 successfully delivered all 13 stories for Core Contact & Company Management. This was largely **brownfield work** - stories 1-1 through 1-6 were verification and polish of existing functionality, while stories 1-7 through 1-13 delivered significant new features including employment history editing, career timeline visualization, and bulk operations.

**Key Achievements:**

- Established Knowledge Graph patterns (entities, relations, observations)
- Implemented soft delete with undo (10-30 second TTL windows)
- Built comprehensive employment history management
- Added bulk operations with parallel processing
- Grew test coverage to 765+ tests (TDD score: 15 → 85)

---

## What Went Well 🌟

| Category         | Item                        | Impact                                                        |
| ---------------- | --------------------------- | ------------------------------------------------------------- |
| **Architecture** | Facade pattern migrations   | 5x reduction in main service file sizes (2,000+ → 300 lines)  |
| **Architecture** | Knowledge Graph soft delete | Consistent `is_current` pattern across all entities           |
| **Testing**      | 765+ tests established      | TDD score improved from 15 to 85                              |
| **UX**           | Undo functionality          | User-friendly with clear 10-second window and toast actions   |
| **UX**           | Timeline visualization      | Career history now visually compelling with overlap detection |
| **Code Quality** | Code review workflow        | Caught issues before merge in every story                     |
| **Feature**      | Bulk operations (1-13)      | Parallel processing with detailed export options              |
| **Feature**      | Employment editing (1-8)    | Full CRUD for employment with date validation                 |
| **Feature**      | Create from search (1-12)   | Seamless UX for adding new contacts                           |

---

## What Didn't Go Well ⚠️

| Category          | Issue                                   | Story       | Resolution                                |
| ----------------- | --------------------------------------- | ----------- | ----------------------------------------- |
| **Tech Debt**     | Server-side filtering deferred          | 1-7         | TODO left for Epic 3 (Search & Discovery) |
| **Pattern**       | React key anti-pattern (using index)    | 1-9, others | Fixed in review, needs documentation      |
| **Bug**           | Modal footer bypassing data collection  | 1-1 related | CLAUDE.md updated with pattern            |
| **Process**       | Same issues found repeatedly in reviews | Multiple    | Need pre-review checklist                 |
| **Accessibility** | Missing DialogDescription               | 1-8, 1-9    | Fixed in reviews                          |
| **i18n**          | EmptyState not using translations       | 1-12        | Retrofitted after review                  |

---

## Technical Debt Incurred 📋

1. **Story 1-7**: Server-side filtering for contacts by company
   - Currently client-side filtering (O(n))
   - Works for <100 contacts but won't scale
   - Schedule fix during Epic 3 (Search & Discovery)

2. **Story 1-9, Task 4.2**: "Add Employment" button in empty state
   - Requires company linking flow not yet implemented
   - Deferred to future story

3. **Story 1-4, Tasks 6.3-6.5**: Integration and E2E tests
   - Some tests deferred (happy path covered)
   - Consider adding during Epic 7 (Settings & Updates)

4. **Story 1-6**: Unused parameter cleanup
   - `handleCloseCompanyModal` had unused parameter
   - Minor technical debt

---

## Patterns Established ✅

### 1. Naming Conventions

- **Backend/Database**: `snake_case` (first_name, is_current, start_date)
- **Frontend/React**: `camelCase` (firstName, isCurrent, startDate)
- **Transformer layer**: Converts at IPC boundary in handlers

### 2. Soft Delete Pattern

```typescript
UPDATE entities SET is_current = 0, valid_to = NOW() WHERE id = ?
UPDATE relations SET is_current = 0, valid_to = NOW() WHERE from_entity_id = ? OR to_entity_id = ?
```

### 3. Undo Architecture

- `useUndoStack` hook with TTL (10-30 seconds)
- Command pattern for complex operations
- Toast with action button using `rawToast.custom()`

### 4. Toast Notifications

- Success: Green toast with optional undo action
- Error: Red toast with error message
- Undo window clearly communicated (10 seconds)

### 5. IPC Validation

- Zod schemas at IPC boundary
- Handler factory pattern with consistent error handling
- Type-safe request/response contracts

### 6. Facade Pattern

- Thin facades (300 lines) delegating to specialized services
- EntityServiceFacade → EntityCRUDService, EntityValidationService, etc.
- Single responsibility per specialized service

### 7. Options Object Pattern

- Replace positional parameters when > 4 params
- Improves readability and extensibility
- Example: `createWorksAtRelation(contact, company, { jobTitle, startDate, endDate, isCurrent })`

---

## Story-by-Story Analysis

| Story                          | Status | Key Outcome             | Review Issues                    |
| ------------------------------ | ------ | ----------------------- | -------------------------------- |
| 1-1: Create Contact            | Done   | Brownfield verification | N+1 query fix                    |
| 1-2: View Contact Profile      | Done   | Brownfield verification | Minor                            |
| 1-3: Edit Contact Inline       | Done   | New inline editing      | Toast pattern established        |
| 1-4: Delete with Cascade       | Done   | Undo functionality      | Undo wiring fixed                |
| 1-5: Create Company            | Done   | Duplicate detection     | Minor                            |
| 1-6: Link Contact to Company   | Done   | is_current flag logic   | Unused param                     |
| 1-7: View Contacts by Company  | Done   | Company filter          | Tech debt: server-side filtering |
| 1-8: Record Employment History | Done   | Edit modal              | getRelation() method fix         |
| 1-9: Career History Timeline   | Done   | Overlap detection       | React key fix, a11y              |
| 1-10: Add Observations         | Done   | Note editing            | Minor                            |
| 1-11: Recently Modified        | Done   | Recent entities         | Minor                            |
| 1-12: Create from Search       | Done   | Name parsing            | i18n retrofit                    |
| 1-13: Bulk Operations          | Done   | Parallel processing     | Promise.allSettled fix           |

---

## Next Epic Preview: Epic 2 - Local AI Infrastructure

### Current Status

- **Stories 2-1 to 2-4**: Done (AI worker, extraction, embeddings, provider fallback)
- **Story 2-5**: In Progress (Confidence indicators - 52 tests, components done)
- **Story 2-6**: Ready for Dev (Suggestions Inbox - human confirmation flow)

### Key Architectural Decisions

1. **Local-first AI**: Transformers.js with Flan-T5-base and MiniLM-L6-v2
2. **Privacy guarantee**: All AI processing on-device, no cloud dependencies
3. **Human-in-the-loop**: All suggestions require explicit approval before KG insertion
4. **Provider fallback**: Ollama → Transformers chain for flexibility

### Patterns to Leverage from Epic 1

- Soft delete for dismissed suggestions (audit retention)
- Toast with undo for dismissals
- Badge component styling (ConfidenceBadge already exists)
- Server-side filtering from the start (don't repeat 1-7's debt)

### Story 2-6 Requirements (Next Up)

- `ai_suggestions` table with status tracking
- AISuggestionRepository for data access
- SuggestionApprovalService for approval flow
- Audit logging for all actions
- Suggestions Inbox UI with bulk operations

---

## Action Items 📝

### Must Fix (Before Epic 2 Completes)

| #   | Action                                                          | Owner | Priority |
| --- | --------------------------------------------------------------- | ----- | -------- |
| 1   | Document React key best practice in CLAUDE.md                   | Dev   | High     |
| 2   | Create accessibility checklist (DialogDescription, aria-labels) | Dev   | High     |
| 3   | Schedule Story 1-7 tech debt fix during Epic 3                  | SM    | High     |

### Should Do

| #   | Action                                                   | Owner | Priority |
| --- | -------------------------------------------------------- | ----- | -------- |
| 4   | Create pre-review checklist in .scratch/                 | Dev   | Medium   |
| 5   | Document 7 patterns in /docs/05-implementation/patterns/ | Dev   | Medium   |

### Nice to Have

| #   | Action                                            | Owner | Priority |
| --- | ------------------------------------------------- | ----- | -------- |
| 6   | Add visual regression tests for confidence badges | Dev   | Low      |
| 7   | Add Playwright E2E tests for critical flows       | Dev   | Low      |

---

## Summary Statistics

| Metric                     | Value           |
| -------------------------- | --------------- |
| **Stories Completed**      | 13/13           |
| **Tests Added**            | ~765+           |
| **Agent Model**            | Claude Opus 4.5 |
| **Tech Debt Items**        | 4               |
| **Patterns Established**   | 7               |
| **Code Reviews Conducted** | 13              |
| **Issues Found in Review** | ~15+            |
| **Action Items Generated** | 7               |

---

## Retrospective Outcome

**Epic 1: Core Contact & Company Management is officially COMPLETE.**

All 13 stories delivered, all acceptance criteria met. The Knowledge Graph architecture has proven flexible and extensible. The team is ready to continue Epic 2 (Local AI Infrastructure) with confidence.

---

_Generated by BMAD Retrospective Workflow on 2026-02-08_
