# Implementation Plan: Contact Details Page

**Branch**: `006-contact-details-page` | **Date**: 2025-12-08 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/006-contact-details-page/spec.md`

## Summary

Implement a comprehensive Contact Details Page with three tabbed sections (Contact Information, Company/Employment History, Notes), inline editing capability, and actions for edit, delete, add note, add tag, and prev/next navigation. The implementation leverages the existing Knowledge Graph architecture, IPC handler patterns, and contact service layer.

## Technical Context

**Language/Version**: TypeScript 5.9+ (strict mode enabled)
**Primary Dependencies**: React 18, react-router-dom, shadcn/ui (Tabs, Dialog, Button, Badge), lucide-react, Electron 32
**Storage**: SQLite via better-sqlite3-multiple-ciphers with Knowledge Graph schema (entities, relations, observations)
**Testing**: Vitest (happy-dom for components, node for services), Playwright for E2E
**Target Platform**: Electron desktop (macOS, Windows, Linux)
**Project Type**: Electron (main + renderer processes)
**Performance Goals**: Page load <1s, tab transitions <100ms, prev/next navigation <300ms
**Constraints**: Offline-capable, local-first data storage, no external API calls for core functionality
**Scale/Scope**: Single-user desktop app, hundreds to thousands of contacts per user

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

**Knowledge Graph First**: ✅ All data (Contact, Note, Tag, Company, Employment) stored as entities with relations
**Privacy by Design**: ✅ All data stored locally in encrypted SQLite, no cloud sync for this feature
**Repository Pattern**: ✅ Uses EntityRepository, RelationRepository via existing services
**SOLID Principles**: ✅ Leverages existing focused services (ContactWorkflowService, ContactHydrationService, ContactRelationService)
**Test-First Development**: ✅ Integration tests planned for KG operations, unit tests for components/hooks
**Type Safety**: ✅ TypeScript strict mode, Zod schemas for IPC validation, existing type definitions
**Security First**: ✅ IPC inputs validated via Zod, PII displayed but not exposed to external services
**Local-First AI**: ✅ N/A - No AI features in this implementation

**Violations Requiring Justification**: None - all constitutional principles are satisfied.

## Project Structure

### Documentation (this feature)

```text
specs/006-contact-details-page/
├── plan.md              # This file
├── research.md          # Phase 0 output - patterns and decisions
├── data-model.md        # Phase 1 output - entity relationships
├── quickstart.md        # Phase 1 output - implementation guide
├── contracts/           # Phase 1 output - IPC contracts
│   └── ipc-contracts.md
└── tasks.md             # Phase 2 output (/speckit.tasks command)
```

### Source Code (repository root)

```text
src/
├── electron/
│   └── handlers/migrated/
│       └── contact/              # Existing contact handlers (extend as needed)
│           ├── contactCRUDHandlers.ts
│           ├── contactNotesHandlers.ts
│           └── contactTagHandlers.ts  # New - tag operations
├── renderer/src/
│   ├── components/
│   │   └── ContactDetail/        # New - modular contact detail components
│   │       ├── ContactDetailPage.tsx
│   │       ├── ContactInfoTab.tsx
│   │       ├── CompanyTab.tsx
│   │       ├── NotesTab.tsx
│   │       ├── ContactDetailHeader.tsx
│   │       ├── ContactDetailActions.tsx
│   │       ├── InlineEditForm.tsx
│   │       └── index.ts
│   ├── hooks/
│   │   └── domain/
│   │       ├── useContactDetail.ts    # New - contact detail state
│   │       ├── useContactNavigation.ts # New - prev/next navigation
│   │       └── useContactNotes.ts     # Extend existing pattern
│   └── pages/
│       └── ContactDetail.tsx      # Existing - refactor to use new components
├── services/kg/
│   └── contacts/                  # Existing services (extend as needed)
│       └── ContactHydrationService.ts
└── types/
    └── domain/
        └── contact.ts             # Existing - extend if needed

tests/
├── unit/
│   └── renderer/
│       └── components/
│           └── ContactDetail/     # Component unit tests
├── integration/
│   └── contact-detail.integration.test.ts
└── e2e/
    └── contact-detail.e2e.test.ts
```

**Structure Decision**: Follows existing Electron architecture with renderer/main process separation. New components organized under `ContactDetail/` directory for modularity. Leverages existing service layer and IPC patterns.

## Complexity Tracking

> No constitutional violations - this section is empty.

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| N/A | N/A | N/A |
