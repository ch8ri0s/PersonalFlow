# Epic 2 Retrospective: Local AI Infrastructure

**Date:** 2026-02-08
**Epic Status:** Done (6/6 stories)
**Facilitator:** Claude Opus 4.5 (BMAD Retrospective Workflow)

---

## Team Participants (Party Mode)

- **👔 Bob** - Scrum Master (Facilitator)
- **🎯 Alice** - Product Owner
- **💻 Charlie** - Senior Developer
- **🔍 Dana** - QA Engineer
- **🌱 Elena** - Junior Developer
- **👤 Olivier** - Project Lead

---

## Executive Summary

Epic 2 successfully delivered all 6 stories for Local AI Infrastructure. This epic established the foundation for privacy-respecting, on-device AI capabilities including process isolation, entity extraction, embedding generation, provider fallback, confidence indicators, and human-in-the-loop confirmation flows.

**Key Achievements:**

- Built AIProcessManager with Electron utilityProcess isolation
- Implemented queue systems with Deferred Result Pattern (reusable)
- Created embedding service with batch processing and change detection
- Established AI provider fallback chain (Ollama → Transformers.js)
- Delivered confidence indicators with full accessibility
- Built Suggestions Inbox with human confirmation flow
- Added ~200+ new tests with excellent coverage

---

## What Went Well 🌟

| Category          | Item                     | Impact                                                           |
| ----------------- | ------------------------ | ---------------------------------------------------------------- |
| **Architecture**  | utilityProcess isolation | AI crashes can't take down main app, proper crash recovery       |
| **Architecture**  | Deferred Result Pattern  | Reusable pattern for async queue processing, used in 2-2 and 2-3 |
| **Architecture**  | Provider fallback chain  | Graceful degradation when Ollama unavailable                     |
| **Privacy**       | Local-first AI           | All AI processing on-device, no cloud dependencies               |
| **Testing**       | ~200+ new tests          | Excellent coverage on queue systems, extraction, embeddings      |
| **Testing**       | Queue system tests       | 24 ExtractionQueue + 26 EmbeddingQueue tests                     |
| **Accessibility** | Confidence indicators    | ARIA labels, color-blind safe from the start                     |
| **Process**       | Code review workflow     | Caught real issues in every story                                |
| **Reuse**         | Epic 1 lessons applied   | React key and accessibility patterns followed                    |

---

## What Didn't Go Well ⚠️

| Category          | Issue                            | Story | Resolution                              |
| ----------------- | -------------------------------- | ----- | --------------------------------------- |
| **Scope**         | Story 2-6 overloaded             | 2-6   | Should have split at migration boundary |
| **Documentation** | utilityProcess/MessagePort gaps  | 2-1   | Needed to figure out pattern ourselves  |
| **Process**       | Epic 1 action items slipped      | N/A   | 4 of 7 items not addressed              |
| **Testing**       | E2E infrastructure still missing | N/A   | Priority for Epic 3                     |

---

## Epic 1 Retrospective Follow-Through

| #   | Action Item                                                     | Status           |
| --- | --------------------------------------------------------------- | ---------------- |
| 1   | Document React key best practice in CLAUDE.md                   | ✅ Completed     |
| 2   | Create accessibility checklist (DialogDescription, aria-labels) | ✅ Completed     |
| 3   | Schedule Story 1-7 tech debt fix during Epic 3                  | ⏳ In Progress   |
| 4   | Create pre-review checklist in .scratch/                        | ❌ Not Addressed |
| 5   | Document 7 patterns in /docs/05-implementation/patterns/        | ❌ Not Addressed |
| 6   | Add visual regression tests for confidence badges               | ❌ Not Addressed |
| 7   | Add Playwright E2E tests for critical flows                     | ❌ Not Addressed |

**Summary:** 2 completed, 1 in progress, 4 not addressed

**Impact:** Items 1 and 2 (React keys, accessibility) paid off immediately in Epic 2. No React key issues or accessibility problems in code reviews. Items 4-7 (documentation, testing infrastructure) remain gaps.

---

## Patterns Established ✅

### 1. Deferred Result Pattern

```typescript
// Pre-register promise before queue processing to avoid race conditions
const resultPromise = new Promise((resolve, reject) => {
  this.pendingResults.set(requestId, { resolve, reject });
});
this.queue.push(request);
this.processNext();
return resultPromise;
```

### 2. utilityProcess Isolation

- AI services run in Electron utilityProcess (not main thread)
- MessagePort for bidirectional communication
- Crash recovery with exponential backoff (1s, 2s, 4s, max 3 attempts)
- Health check every 10 seconds with 5-second timeout

### 3. Queue Management Pattern

- FIFO with priority support
- Max size limits (50 items for extraction, configurable for embeddings)
- Progress events for UI feedback
- Deferred results for async completion

### 4. Provider Fallback Chain

- Primary: Ollama (if available)
- Secondary: Transformers.js (always available, slower)
- Availability caching with 30-second TTL
- Periodic retry every 60 seconds
- Graceful degradation (core features work without AI)

### 5. Confidence Indicator Pattern

- Thresholds: High (≥0.8), Medium (≥0.6), Low (<0.6)
- Visual: Green/Yellow/Red with text labels
- Accessibility: ARIA labels, not color-only
- Sorting: High confidence first by default

### 6. Human-in-the-Loop Pattern

- AI suggestions go to staging table (ai_suggestions)
- Status: pending → approved/dismissed/deferred
- Audit log for all actions (immutable)
- Bulk operations supported

---

## Story-by-Story Analysis

| Story | Title                                | Status | Key Outcome                                  | Review Issues                           |
| ----- | ------------------------------------ | ------ | -------------------------------------------- | --------------------------------------- |
| 2-1   | Initialize AI UtilityProcess         | Done   | Process isolation, crash recovery            | Return type any[] → AIExtractedEntity[] |
| 2-2   | Entity Extraction from Text          | Done   | Queue + deferred results, 100 tests          | Unhandled promise rejections in tests   |
| 2-3   | Compute Entity Similarity Embeddings | Done   | Batch processing, change detection, 87 tests | Minor                                   |
| 2-4   | AI Provider Fallback Chain           | Done   | Caching, retry, graceful degradation         | Minor                                   |
| 2-5   | Display AI Confidence Indicators     | Done   | Badge components, 52 tests                   | Minor                                   |
| 2-6   | Require Human Confirmation           | Done   | Suggestions Inbox, audit logging             | Story was overloaded                    |

---

## Technical Debt Incurred 📋

**None critical.** Epic 2 was delivered cleanly with no significant technical debt.

Minor items:

- Hardcoded model paths (`Xenova/all-MiniLM-L6-v2`, `Xenova/flan-t5-base`) - accepted as project constants

---

## Next Epic Preview: Epic 3 - Search & Discovery

### Stories (9 total)

- 3-1: Text search for contacts (FR6)
- 3-2: Semantic search across Knowledge Graph (FR7)
- 3-3: Cmd+K command palette
- 3-4: View last interaction date (FR19)
- 3-5: Traverse KG for connections (FR20)
- 3-6: Explore 2nd and 3rd degree connections (FR21)
- 3-7: View relationship chain (FR22)
- 3-8: Recent and frequent navigation (FR57)
- 3-9: Save relationship paths (FR58)

### Dependencies on Epic 2

- **EmbeddingService** (2-3): Required for semantic search (3-2)
- **Confidence indicators** (2-5): Will show in search results
- **Queue systems** (2-2, 2-3): May be used for batch operations

### Key Preparation

- Story 1-7 tech debt (server-side filtering) scheduled for fix
- Playwright E2E infrastructure to be set up during Epic 3

---

## Action Items 📝

### Priority (Must Do)

| #   | Action                               | Owner   | Deadline                | Success Criteria                            |
| --- | ------------------------------------ | ------- | ----------------------- | ------------------------------------------- |
| 1   | Set up Playwright E2E infrastructure | Charlie | During Epic 3           | At least one critical flow has E2E coverage |
| 2   | Document MessagePort pattern         | Charlie | Before Epic 3 Story 3-2 | Dev notes in CLAUDE.md or /docs/            |

### Should Do

| #   | Action                        | Owner    | Deadline                     | Success Criteria                          |
| --- | ----------------------------- | -------- | ---------------------------- | ----------------------------------------- |
| 3   | Create pre-review checklist   | Dana     | During Epic 3                | Checklist in .scratch/ or story template  |
| 4   | Document established patterns | Dev Team | End of Epic 3                | Deferred Result, Queue patterns in /docs/ |
| 5   | Create story sizing heuristic | SM       | Before Epic 3 story creation | Document migration = consider splitting   |

---

## Summary Statistics

| Metric                       | Value           |
| ---------------------------- | --------------- |
| **Stories Completed**        | 6/6             |
| **Tests Added**              | ~200+           |
| **Agent Model**              | Claude Opus 4.5 |
| **Tech Debt Items**          | 0 critical      |
| **Patterns Established**     | 6               |
| **Code Reviews Conducted**   | 6               |
| **Action Items Generated**   | 5               |
| **Epic 1 Actions Completed** | 2/7             |

---

## Retrospective Outcome

**Epic 2: Local AI Infrastructure is officially COMPLETE.**

All 6 stories delivered, all acceptance criteria met. The local-first AI architecture provides:

- **Privacy**: All processing on-device, no cloud dependencies
- **Resilience**: Process isolation, crash recovery, provider fallback
- **Quality**: ~200+ tests, code review on every story
- **Foundation**: Embedding service, queues, confidence indicators ready for Epic 3

The team is ready to continue Epic 3 (Search & Discovery) with strong AI infrastructure in place.

---

## Team Reflection

> "Great job team! Let's capitalize on that and add real value." - Olivier (Project Lead)

Epic 2 was infrastructure. Epic 3 is where users experience the AI through semantic search, graph traversal, and connection discovery.

---

_Generated by BMAD Retrospective Workflow on 2026-02-08_
