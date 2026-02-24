# Tasks: Employment & Notes Refactor

**Input**: Design documents from `/specs/007-employment-notes-refactor/`
**Prerequisites**: plan.md, spec.md, research.md, quickstart.md, contracts/ipc-contracts.md

**Tests**: Component tests to verify UI changes work correctly.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Frontend**: `src/renderer/src/components/`, `src/renderer/src/pages/`
- **Tests**: `tests/unit/components/`

---

## Phase 1: Setup (No changes needed)

**Purpose**: This feature uses existing infrastructure - no setup required.

This phase is empty because:
- All dependencies exist
- All IPC handlers exist
- All types exist
- No new files need to be created from scratch

---

## Phase 2: Foundational (Type Updates)

**Purpose**: Update component interfaces before modifying components

- [x] T001 Update EmploymentHistoryCard interface to accept employment array in src/renderer/src/components/Employment/EmploymentHistoryCard.tsx

**Checkpoint**: Type definitions ready for user story implementation

---

## Phase 3: User Story 1 - View Contact Information Without Employment (Priority: P1) 🎯 MVP

**Goal**: Remove employment history from Contact Information tab so it focuses purely on contact details

**Independent Test**: Navigate to any contact's detail page and verify the Information tab shows contact methods, location, bio, tags, interaction timeline, and metadata - but NOT employment history

### Implementation for US1

- [x] T002 [US1] Remove EmploymentHistoryCard import from src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx
- [x] T003 [US1] Remove EmploymentHistoryCard render from ContactInfoTab component in src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx
- [x] T004 [US1] Verify remaining sections display correctly (contact methods, location, bio, tags, interaction timeline, metadata)

**Checkpoint**: Information tab no longer shows employment history - User Story 1 complete

---

## Phase 4: User Story 2 - View Employment History on Company Tab (Priority: P1)

**Goal**: Display employment history on the Company tab alongside current company details

**Independent Test**: Navigate to a contact's Company tab and verify employment history is displayed with company names, positions, dates, and clickable links

### Implementation for US2

- [x] T005 [P] [US2] Enhance EmploymentHistoryCard to render employment records list in src/renderer/src/components/Employment/EmploymentHistoryCard.tsx
- [x] T006 [P] [US2] Add company name link to navigate to company details in EmploymentHistoryCard
- [x] T007 [US2] Add reverse chronological sorting (most recent first) to EmploymentHistoryCard
- [x] T008 [US2] Add "Present" indicator for current employment in EmploymentHistoryCard
- [x] T009 [US2] Add empty state for no employment history in EmploymentHistoryCard
- [x] T010 [US2] Import EmploymentHistoryCard in src/renderer/src/pages/ContactDetail.tsx Company tab section
- [x] T011 [US2] Pass employment data from ContactDetail state to EmploymentHistoryCard in Company tab
- [x] T012 [US2] Verify employment history displays below current company card

**Checkpoint**: Company tab shows employment history with company links - User Story 2 complete

---

## Phase 5: User Story 3 - Full Notes Support (Priority: P1)

**Goal**: Ensure notes have full CRUD support including delete functionality

**Independent Test**: Navigate to Notes tab, view existing notes, add a new note, delete a note, and verify all changes persist with correct count updates

### Implementation for US3

- [x] T013 [P] [US3] Add Trash2 icon import to src/renderer/src/components/Notes/EntityNotesTab.tsx
- [x] T014 [P] [US3] Add delete confirmation dialog state to EntityNotesTab
- [x] T015 [US3] Add delete button to each note card in EntityNotesTab
- [x] T016 [US3] Implement delete confirmation AlertDialog in EntityNotesTab
- [x] T017 [US3] Connect delete button to onNoteDeleted callback in EntityNotesTab
- [x] T018 [US3] Add author display to note cards if author data available in EntityNotesTab (note: author data not available in Note interface, skipped)
- [x] T019 [US3] Verify note count in tab label updates after add/delete operations

**Checkpoint**: Notes tab has full CRUD with delete confirmation - User Story 3 complete

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Final verification and cleanup

- [x] T020 [P] Run npm run typecheck and fix any type errors
- [x] T021 [P] Run npm run lint and fix any lint errors
- [ ] T022 Verify all acceptance scenarios from spec.md pass manual testing
- [x] T023 Add/update i18n translations if needed for new UI text in src/renderer/src/i18n/locales/

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: Empty - no setup needed
- **Foundational (Phase 2)**: No dependencies - can start immediately
- **User Stories (Phase 3-5)**: All depend on Phase 2 type updates
  - US1 (Phase 3): Can start after T001
  - US2 (Phase 4): Can start after T001 (parallel with US1)
  - US3 (Phase 5): Can start after Phase 2 (parallel with US1, US2)
- **Polish (Phase 6)**: Depends on all user stories complete

### User Story Dependencies

- **User Story 1 (P1)**: Independent - only modifies ContactInfoTab
- **User Story 2 (P1)**: Independent - modifies EmploymentHistoryCard and ContactDetail Company tab
- **User Story 3 (P1)**: Independent - only modifies EntityNotesTab

### Within Each User Story

- Type updates before component modifications
- Component modifications before integration
- Integration before verification

### Parallel Opportunities

**Phase 2:**
```text
# Single task - no parallelization
T001 (type update)
```

**Phase 3 (US1):**
```text
# Sequential - same file
T002 → T003 → T004
```

**Phase 4 (US2):**
```text
# Can run in parallel (different aspects):
T005 (render list) || T006 (company links)

# Then sequential:
T007 → T008 → T009 → T010 → T011 → T012
```

**Phase 5 (US3):**
```text
# Can run in parallel:
T013 (import) || T014 (state)

# Then sequential:
T015 → T016 → T017 → T018 → T019
```

**Phase 6:**
```text
# Can run in parallel:
T020 (typecheck) || T021 (lint)

# Then sequential:
T022 → T023
```

---

## Implementation Strategy

### MVP First (All Stories are P1)

Since all three user stories are P1 priority and the feature is cohesive:

1. Complete Phase 2: Type updates (T001)
2. Complete Phase 3: US1 - Remove employment from Information tab
3. Complete Phase 4: US2 - Add employment to Company tab
4. Complete Phase 5: US3 - Add delete to Notes
5. Complete Phase 6: Polish
6. **VALIDATE**: Run typecheck, lint, manual testing

### Incremental Delivery

1. After US1: Information tab is cleaner (but employment "disappears")
2. After US2: Employment history properly relocated to Company tab
3. After US3: Notes have complete functionality
4. After Polish: Feature ready for merge

### Parallel Team Strategy

With multiple developers:

1. Developer A: User Story 1 (T002-T004)
2. Developer B: User Story 2 (T005-T012)
3. Developer C: User Story 3 (T013-T019)

All can work in parallel since they modify different files.

---

## Notes

- [P] tasks = different files or independent aspects, no dependencies
- [US#] label maps task to specific user story for traceability
- This is a UI-only refactor - no backend changes needed
- All IPC handlers already exist and work correctly
- Employment data is already fetched by ContactDetail page
- Notes hooks already support add/delete operations
- Commit after each logical group of tasks
- Stop at any checkpoint to verify story independently
