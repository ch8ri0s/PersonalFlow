# Implementation Plan: Employment & Notes Refactor

**Branch**: `007-employment-notes-refactor` | **Date**: 2025-12-11 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/007-employment-notes-refactor/spec.md`

## Summary

Refactor Contact Detail page to move employment history from the Information tab to the Company tab, consolidating company-related data. Verify and enhance full notes functionality including viewing, adding, and deleting notes. This is a UI reorganization feature with minimal backend changes.

## Technical Context

**Language/Version**: TypeScript 5.9+ (strict mode enabled)
**Primary Dependencies**: React 19, Electron 38, react-router-dom, shadcn/ui, lucide-react
**Storage**: SQLite via better-sqlite3 with Knowledge Graph schema (entities, relations, observations)
**Testing**: Vitest 4.x with happy-dom (components) and node (services)
**Target Platform**: macOS/Windows/Linux desktop (Electron)
**Project Type**: Electron desktop app with React renderer
**Performance Goals**: Tab transitions < 1s, note operations < 2s (per spec SC-001 to SC-004)
**Constraints**: Offline-capable, local-first data storage
**Scale/Scope**: Single-user desktop CRM, ~50 screens

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Knowledge Graph First**: Does this feature store all data as entities and relationships? ✅ Yes - Notes are observations in KG, employment uses works_at relations
**Privacy by Design**: Is data stored locally first with optional cloud sync? ✅ Yes - All data local, no external services
**Repository Pattern**: Will services use EntityRepository/RelationRepository instead of direct SQL? ✅ Yes - Using existing repositories
**SOLID Principles**: Are services focused with single responsibility? Will any exceed 1,000 lines? ✅ Yes - UI-only changes, no new services
**Test-First Development**: Are integration tests planned for KG operations? ✅ Yes - Component tests for UI changes
**Type Safety**: Will TypeScript strict mode pass? Are Zod schemas defined for IPC? ✅ Yes - Existing schemas, no new IPC
**Security First**: Are inputs validated? Is PII handling planned? ✅ Yes - Existing validation, no changes
**Local-First AI**: If AI is used, is it local (Transformers.js) by default? ✅ N/A - No AI in this feature

**Violations Requiring Justification**: None

## Project Structure

### Documentation (this feature)

```text
specs/007-employment-notes-refactor/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output (IPC contracts)
└── tasks.md             # Phase 2 output (via /speckit.tasks)
```

### Source Code (repository root)

```text
src/
├── renderer/src/
│   ├── components/
│   │   ├── ContactDetail/
│   │   │   ├── tabs/
│   │   │   │   └── ContactInfoTab.tsx      # MODIFY: Remove EmploymentHistoryCard
│   │   │   └── index.ts
│   │   ├── Employment/
│   │   │   ├── EmploymentHistoryCard.tsx   # ENHANCE: Add actual employment display
│   │   │   └── index.ts
│   │   └── Notes/
│   │       ├── EntityNotesTab.tsx          # VERIFY: Full CRUD functionality
│   │       └── index.ts
│   ├── pages/
│   │   └── ContactDetail.tsx               # MODIFY: Add EmploymentHistoryCard to Company tab
│   └── hooks/domain/
│       └── useEntityNotes.ts               # VERIFY: Add/delete note functionality
└── electron/handlers/                       # No changes needed

tests/
├── unit/
│   └── components/ContactDetail/
│       └── ContactInfoTab.test.tsx         # UPDATE: Verify no employment
└── integration/
    └── contact-detail.integration.test.ts  # ADD: Full flow tests
```

**Structure Decision**: Electron desktop app with React renderer. This feature modifies existing frontend components only - no backend changes required.

## Complexity Tracking

> No violations - all checks pass.

| Aspect | Status | Notes |
|--------|--------|-------|
| Constitution Compliance | ✅ Pass | UI-only refactor, KG patterns preserved |
| New Services | None | Reuses existing services and hooks |
| New IPC Handlers | None | Existing handlers sufficient |
| New Tables | None | Uses existing KG schema |
