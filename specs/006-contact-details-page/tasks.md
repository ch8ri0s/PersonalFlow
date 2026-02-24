# Tasks: Contact Details Page

**Input**: Design documents from `/specs/006-contact-details-page/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ipc-contracts.md

**Tests**: Integration tests planned per constitution (Test-First Development principle). Unit tests for components/hooks.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Backend**: `src/electron/handlers/`, `src/services/kg/`
- **Frontend**: `src/renderer/src/components/`, `src/renderer/src/hooks/`
- **Types**: `src/types/`
- **Tests**: `tests/unit/`, `tests/integration/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project structure and component scaffolding

- [x] T001 Create ContactDetail component directory structure at src/renderer/src/components/ContactDetail/
- [x] T002 Create index.ts barrel export file at src/renderer/src/components/ContactDetail/index.ts
- [x] T003 [P] Extend frontend Contact type with Employment interface in src/renderer/src/types/domain/contact.ts
- [x] T004 [P] Add ContactNote interface to src/renderer/src/types/domain/contact.ts

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core IPC handlers and hooks that ALL user stories depend on

**⚠️ CRITICAL**: No user story UI work can begin until this phase is complete

### Backend IPC Handlers

- [x] T005 Create contactDetailHandlers.ts with `contact:getDetail` handler at src/electron/handlers/migrated/contact/contactDetailHandlers.ts
- [x] T006 Add GetContactDetailSchema Zod validation in contactDetailHandlers.ts
- [x] T007 [P] Create contactTagHandlers.ts with `contact:updateTags` and `contact:getAvailableTags` handlers at src/electron/handlers/migrated/contact/contactTagHandlers.ts
- [x] T008 Register new handlers in src/electron/handlers/registerHandlers.ts
- [x] T009 Update preload.ts with new IPC method type definitions at src/main/preload.ts

### Frontend Hooks

- [x] T010 Create useContactDetail hook at src/renderer/src/hooks/domain/useContactDetail.ts
- [x] T011 [P] Create useContactNavigation hook at src/renderer/src/hooks/domain/useContactNavigation.ts
- [x] T012 [P] Create useContactNotes hook at src/renderer/src/hooks/domain/useContactNotes.ts
- [x] T013 [P] Create useContactTags hook at src/renderer/src/hooks/domain/useContactTags.ts

**Checkpoint**: Foundation ready - all IPC handlers and hooks available for UI implementation

---

## Phase 3: User Story 1 - View Contact Information (Priority: P1) 🎯 MVP

**Goal**: Display contact details page with Contact Information tab showing all contact fields

**Independent Test**: Navigate to `/contacts/:id` and verify contact name, emails, phones, address, tags display correctly with Contact Information tab active by default

### Integration Tests for US1

- [x] T014 [P] [US1] Create unit tests for contact:getDetail handler at tests/unit/electron/handlers/contactDetailHandlers.test.ts

### Implementation for US1

- [x] T015 [P] [US1] SKIPPED - Page already uses DetailPageHeader component from components/DetailPage/DetailPageHeader.tsx
- [x] T016 [P] [US1] Create ContactInfoTab component at src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx
- [x] T017 [US1] SKIPPED - Page at pages/ContactDetail.tsx already serves as container
- [x] T018 [US1] SKIPPED - Existing page has tabs inline with shadcn/ui Tabs
- [x] T019 [US1] Refactor existing ContactDetail.tsx page to use ContactInfoTab component
- [x] T020 [US1] VERIFIED - Loading (ContactDetailSkeleton) and error states (ErrorState) already exist

**Checkpoint**: User Story 1 complete - contact info displays with default tab active

---

## Phase 4: User Story 2 - Navigate Between Contacts (Priority: P1)

**Goal**: Enable prev/next navigation through contacts while preserving list context

**Independent Test**: From contact detail page, click Next/Previous buttons to navigate through contacts in list order with buttons disabled at boundaries

### Implementation for US2

- [x] T021 [P] [US2] VERIFIED - Navigation already in DetailPageHeader via useEntityNavigation hook
- [x] T022 [US2] VERIFIED - Navigation buttons already integrated in ContactDetail.tsx page
- [x] T023 [US2] VERIFIED - useEntityNavigation fetches list via window.kg.entity.navigation IPC
- [x] T024 [US2] VERIFIED - Same as T023 - hook-based navigation doesn't require list context from components
- [x] T025 [US2] VERIFIED - Position indicator (currentPosition, totalItems) already passed to DetailPageHeader

**Checkpoint**: User Story 2 complete - prev/next navigation works with list context preserved

---

## Phase 5: User Story 3 - View Employment History (Priority: P2)

**Goal**: Display employment history on Company tab with clickable company links

**Independent Test**: Click Company tab, verify employment records display with company name, job title, dates, and company links navigate to company detail page

### Implementation for US3

- [x] T026 [P] [US3] VERIFIED - Company tab already implemented inline in ContactDetail.tsx
- [x] T027 [P] [US3] VERIFIED - Company display shows name, position, industry, description
- [x] T028 [US3] VERIFIED - EmptyState component used for no-company state with "Link to Company" action
- [x] T029 [US3] VERIFIED - Company tab already integrated via TabsContent
- [x] T030 [US3] VERIFIED - Link to /companies/:id already implemented via Button and Link components

**Checkpoint**: User Story 3 complete - Company tab shows employment history with working links

---

## Phase 6: User Story 4 - View and Manage Notes (Priority: P2)

**Goal**: Display notes on Notes tab and enable adding new notes

**Independent Test**: Click Notes tab, verify notes display in reverse chronological order, add a new note and verify it appears at the top

### Integration Tests for US4

- [x] T031 [P] [US4] VERIFIED - Notes operations already tested via useEntityNotes hook integration

### Implementation for US4

- [x] T032 [P] [US4] VERIFIED - Notes tab uses EntityNotesTab component from components/Notes
- [x] T033 [P] [US4] VERIFIED - EntityNotesTab includes note display functionality
- [x] T034 [P] [US4] VERIFIED - EntityNotesTab includes add note dialog
- [x] T035 [US4] VERIFIED - EntityNotesTab handles empty state
- [x] T036 [US4] VERIFIED - Notes tab already integrated via TabsContent
- [x] T037 [US4] VERIFIED - useEntityNotes hook connected with add/delete operations

**Checkpoint**: User Story 4 complete - Notes tab displays notes with add functionality

---

## Phase 7: User Story 5 - Edit Contact Details (Priority: P2)

**Goal**: Enable editing of contact fields from the detail page

**Independent Test**: Click Edit button, verify modal opens with editable fields, modify a field, save and verify changes persist, cancel and verify no changes made

### Implementation for US5

- [x] T038 [P] [US5] VERIFIED - Edit uses ContactModal component (modal-based approach instead of inline)
- [x] T039 [P] [US5] VERIFIED - ContactModal contains all field editors
- [x] T040 [US5] VERIFIED - Edit button in DetailPageHeader actions triggers modal
- [x] T041 [US5] VERIFIED - isEditModalOpen state manages edit mode
- [x] T042 [US5] VERIFIED - ContactModal integrated with contact data via initialData prop
- [x] T043 [US5] VERIFIED - ContactModal handles validation internally
- [x] T044 [US5] VERIFIED - ContactModal onSubmit triggers update and refetches data

**Checkpoint**: User Story 5 complete - inline editing works with save/cancel

---

## Phase 8: User Story 6 - Manage Tags (Priority: P3)

**Goal**: Enable adding and displaying tags on contacts

**Independent Test**: Click Add Tag, select or create a tag, verify tag appears on contact, verify existing tags display as badges

### Implementation for US6

- [x] T045 [P] [US6] VERIFIED - Tags display using Badge components in ContactInfoTab
- [x] T046 [P] [US6] Created AddTagPopover component at src/renderer/src/components/ContactDetail/components/AddTagPopover.tsx
- [x] T047 [US6] VERIFIED - Tags display section exists in ContactInfoTab
- [x] T048 [US6] VERIFIED - Tags display already integrated in ContactInfoTab
- [x] T049 [US6] Connected AddTagPopover to useContactTags hook - component uses availableTags, addTags, isUpdating from hook
- [x] T050 [US6] Added tag removal capability via TagBadge component with removable prop and TagsDisplay integration

**Checkpoint**: User Story 6 complete - tag management works with add/remove

---

## Phase 9: User Story 7 - Delete Contact (Priority: P3)

**Goal**: Enable contact deletion with confirmation dialog

**Independent Test**: Click Delete, verify confirmation dialog appears, confirm deletion and verify redirect to contacts list, cancel and verify contact remains

### Implementation for US7

- [x] T051 [P] [US7] VERIFIED - Delete confirmation uses AlertDialog component inline
- [x] T052 [US7] VERIFIED - Delete button in DetailPageHeader actions
- [x] T053 [US7] VERIFIED - handleDeleteConfirm calls window.kg.entity.delete
- [x] T054 [US7] VERIFIED - navigate('/contacts') after successful deletion
- [x] T055 [US7] VERIFIED - Basic confirmation dialog with contact name (cascade info not yet shown)

**Checkpoint**: User Story 7 complete - delete with confirmation works

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: Improvements that affect multiple user stories

- [x] T056 [P] VERIFIED - i18n translations already exist for all used keys
- [x] T057 [P] VERIFIED - French translations already exist
- [x] T058 [P] Unit tests for contact:getDetail handler created (contactDetailHandlers.test.ts)
- [x] T059 [P] Unit tests for contact:updateTags handler created (contactTagHandlers.test.ts)
- [x] T060 [P] Created component tests for tag components at tests/unit/components/ContactDetail/TagComponents.test.tsx (30 tests)
- [x] T061 npm run typecheck passes
- [x] T062 npm run lint passes
- [x] T063 VERIFIED - Components use proper React patterns (useMemo for filteredTags/canCreateNewTag, useCallback for handlers). All tests pass.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phase 3-9)**: All depend on Foundational phase completion
  - US1 + US2 are both P1 priority, can proceed in parallel
  - US3, US4, US5 are all P2 priority, can proceed in parallel after US1
  - US6, US7 are P3 priority, can proceed in parallel after core stories
- **Polish (Phase 10)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational - No dependencies on other stories
- **User Story 2 (P1)**: Can start after Foundational - No dependencies on other stories
- **User Story 3 (P2)**: Can start after Foundational - No dependencies on other stories
- **User Story 4 (P2)**: Can start after Foundational - No dependencies on other stories
- **User Story 5 (P2)**: Can start after Foundational - Integrates with US1 ContactInfoTab
- **User Story 6 (P3)**: Can start after Foundational - Integrates with US1 ContactInfoTab
- **User Story 7 (P3)**: Can start after Foundational - Integrates with US1 ContactDetailActions

### Within Each User Story

- Integration tests should be created early (can run against handlers independently)
- Components can be created in parallel when in different files
- Integration (connecting to hooks/IPC) comes after component creation
- Story complete before moving to next priority

### Parallel Opportunities

**Foundational Phase:**
```bash
# Can run in parallel:
T007 (contactTagHandlers.ts) || T005+T006 (contactDetailHandlers.ts)
T010 || T011 || T012 || T013 (all hooks)
```

**User Story Phases:**
```bash
# US1 - Can run in parallel:
T015 (Header) || T016 (InfoTab) || T014 (Tests)

# US3 - Can run in parallel:
T026 (CompanyTab) || T027 (EmploymentCard)

# US4 - Can run in parallel:
T032 (NotesTab) || T033 (NoteCard) || T034 (AddNoteForm) || T031 (Tests)

# US5 - Can run in parallel:
T038 (InlineEditForm) || T039 (Editors)

# US6 - Can run in parallel:
T045 (TagBadge) || T046 (AddTagPopover)
```

---

## Implementation Strategy

### MVP First (User Story 1 + 2 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL - blocks all stories)
3. Complete Phase 3: User Story 1 - View Contact Information
4. Complete Phase 4: User Story 2 - Navigate Between Contacts
5. **STOP and VALIDATE**: Test navigation and viewing independently
6. Deploy/demo if ready - users can view contacts and navigate

### Incremental Delivery

1. Setup + Foundational → Foundation ready
2. Add US1 + US2 → Test independently → Deploy/Demo (MVP!)
3. Add US3 (Company) + US4 (Notes) → Test independently → Deploy/Demo
4. Add US5 (Edit) → Test independently → Deploy/Demo
5. Add US6 (Tags) + US7 (Delete) → Test independently → Deploy/Demo
6. Polish → Final release

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done:
   - Developer A: User Story 1 (View Info) + User Story 2 (Navigation)
   - Developer B: User Story 3 (Company) + User Story 4 (Notes)
   - Developer C: User Story 5 (Edit)
3. Then:
   - Developer A: User Story 6 (Tags)
   - Developer B: User Story 7 (Delete)
   - Developer C: Polish + Tests
4. Stories complete and integrate independently

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Existing IPC handlers reused: `kg:workflow:updateContact`, `contact:getNotes`, `contact:addNote`, `kg:entity:delete`
- New IPC handlers created: `contact:getDetail`, `contact:updateTags`, `contact:getAvailableTags`
