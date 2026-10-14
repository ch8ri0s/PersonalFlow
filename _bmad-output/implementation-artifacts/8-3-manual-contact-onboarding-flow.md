# Story 8.3: Manual Contact Onboarding Flow

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a new user,
I want a guided flow to add my first contact,
so that I can experience PersonalFlow even without connecting Gmail.

## Acceptance Criteria

**AC1: Simplified Contact Form**

- **Given** I selected "Add Your First Contact" on the welcome screen (Story 8.1)
- **When** the manual flow starts
- **Then** I see a simplified contact creation form
- **And** the form highlights essential fields (name, email, company) with clear labels
- **And** non-essential fields are hidden to reduce friction

**AC2: First Contact Creation**

- **Given** I am adding my first contact
- **When** I enter a name and click "Save"
- **Then** the contact is created in the Knowledge Graph via `workflow:create-contact`
- **And** I see a success animation/message ("Your first contact!")
- **And** the contact appears in the Knowledge Graph immediately

**AC3: Company Auto-Creation**

- **Given** I added a company name to my first contact
- **When** the contact is saved
- **Then** the company entity is created automatically (via existing workflow)
- **And** the `works_at` relationship is established
- **And** I see a brief visualization showing the contact linked to the company

**AC4: Add More or Continue**

- **Given** my first contact is created
- **When** the creation completes
- **Then** I'm prompted with two options: "Add Another Contact" or "Continue to App"
- **And** "Add Another Contact" resets the form for a new entry
- **And** "Continue to App" proceeds to the completion screen (Story 8.4)

**AC5: Validation and Error Handling**

- **Given** I am filling in the contact form
- **When** I try to save without a name
- **Then** I see a validation error ("Name is required")
- **And** when a save fails, I see a clear error with retry option
- **And** I am never stuck — "Skip" always available

## Tasks / Subtasks

- [ ] Task 1: Frontend — Create Manual onboarding page (AC: #1, #2)
  - [ ] 1.1: Create `ManualOnboarding.tsx` page in `src/renderer/src/pages/onboarding/`
  - [ ] 1.2: Design simplified contact form with only essential fields: First Name, Last Name, Email, Company, Job Title
  - [ ] 1.3: Use existing form components (Input, Label from shadcn/ui)
  - [ ] 1.4: Add encouraging copy: "Let's add your first contact" with friendly illustration/icon
  - [ ] 1.5: Add "Back to Welcome" link to return to Story 8.1

- [ ] Task 2: Frontend — Contact creation integration (AC: #2, #3)
  - [ ] 2.1: On save, call `window.kg.invoke('workflow:create-contact', contactData)` — reuse existing workflow
  - [ ] 2.2: Handle success: show success state with contact summary
  - [ ] 2.3: Handle company: if company name provided, the workflow auto-creates company entity + `works_at` relation
  - [ ] 2.4: Show brief relationship visualization: contact → company (simple icon-based, not full graph)
  - [ ] 2.5: Track contacts created count in local state for summary

- [ ] Task 3: Frontend — Post-creation flow (AC: #4)
  - [ ] 3.1: After successful creation, show success screen with "Add Another" and "Continue" buttons
  - [ ] 3.2: "Add Another Contact" resets form to empty state, increments contact counter
  - [ ] 3.3: "Continue to App" navigates to completion screen (`/onboarding/complete`, Story 8.4)
  - [ ] 3.4: Pass contacts-created count to completion screen (via URL param or onboarding state)

- [ ] Task 4: Frontend — Validation and error handling (AC: #5)
  - [ ] 4.1: Client-side validation: first name required, email format if provided
  - [ ] 4.2: Show inline validation errors below fields
  - [ ] 4.3: Handle IPC errors with toast notification and retry option
  - [ ] 4.4: "Skip for Now" link always visible to complete onboarding without adding contacts

- [ ] Task 5: Routing — Add onboarding route (AC: All)
  - [ ] 5.1: Add `/onboarding/manual` route to `AppRoutes.tsx` — renders WITHOUT AppLayout
  - [ ] 5.2: Update `onboarding_step` via `useOnboarding` hook as user progresses
  - [ ] 5.3: Guard route — redirect to Dashboard if onboarding already completed

- [ ] Task 6: i18n — Add translation keys (AC: All)
  - [ ] 6.1: Add `onboarding.manual.*` keys to `en.json`: `title`, `subtitle`, `fields.firstName`, `fields.lastName`, `fields.email`, `fields.company`, `fields.jobTitle`, `saveButton`, `success.title`, `success.message`, `addAnother`, `continue`, `validation.nameRequired`, `validation.emailInvalid`, `skip`
  - [ ] 6.2: Add corresponding French translations to `fr.json`

- [ ] Task 7: Testing (AC: All)
  - [ ] 7.1: Unit test `ManualOnboarding.tsx` — renders form, validates input, handles save
  - [ ] 7.2: Test contact creation calls `workflow:create-contact` with correct data
  - [ ] 7.3: Test post-creation flow — "Add Another" resets form, "Continue" navigates
  - [ ] 7.4: Test validation — name required, email format
  - [ ] 7.5: Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`

## Dev Notes

### Existing Infrastructure (Reuse Heavily)

| Component                     | Path                                                      | Purpose                                                            |
| ----------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------ |
| `workflow:create-contact` IPC | `src/electron/handlers/migrated/workflowHandlers.ts`      | Full contact creation workflow including company auto-creation     |
| `ContactWorkflowService`      | `src/services/kg/workflows/ContactWorkflowService.ts`     | Creates contact + email/phone/company relations in one transaction |
| `useStreamlinedWorkflow`      | `src/renderer/src/hooks/domain/useStreamlinedWorkflow.ts` | Frontend hook for create-contact workflow                          |
| `useFormValidation`           | `src/renderer/src/hooks/ui/useFormValidation.ts`          | Existing form validation hook                                      |
| `ContactModal`                | `src/renderer/src/components/ContactModal/`               | Full contact creation modal — reference for field patterns         |
| `useOnboarding` hook          | `src/renderer/src/hooks/app/useOnboarding.ts`             | From Story 8.1 — manages onboarding state                          |

**IMPORTANT: Do NOT reinvent contact creation.** The `workflow:create-contact` IPC channel already handles:

- Creating the contact entity with all properties
- Auto-creating company entity if company name provided
- Creating `works_at` relationship between contact and company
- Creating email/phone entities and linking them

The onboarding form simply collects data and passes it to the same workflow.

### Key Architecture Decisions

**Page Layout:**

- Manual onboarding renders OUTSIDE of `AppLayout` (no sidebar) — same as Welcome page
- Full-screen centered layout with friendly, non-intimidating design
- Simpler than the full ContactModal — only essential fields, no multi-step wizard

**Form Fields (Simplified):**

- First Name (required)
- Last Name (optional)
- Email (optional, validated format)
- Company (optional — triggers auto-creation)
- Job Title (optional — used with company for `works_at` relation)

**Contact Data Format for IPC:**

```typescript
// Frontend collects in camelCase
const contactData = {
  firstName: 'John',
  lastName: 'Doe',
  emails: [{ value: 'john@example.com' }],
  company: { name: 'Acme Corp', jobTitle: 'Engineer' },
};
// workflow:create-contact handles transformation internally
```

**Naming Conventions (CRITICAL):**

- Frontend form state: `camelCase` (`firstName`, `lastName`, `jobTitle`)
- IPC payload: follows existing `workflow:create-contact` contract
- Backend/Database: `snake_case` (`first_name`, `last_name`, `job_title`)

### Testing Standards

**Unit tests required (>80% coverage):**

- Use Vitest with happy-dom (renderer tests)
- Mock `window.kg.invoke` for `workflow:create-contact` IPC calls
- Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Test form validation independently from submission

### Project Structure Notes

- Onboarding pages: `src/renderer/src/pages/onboarding/` (new directory, shared with Story 8.2)
- Hooks: `src/renderer/src/hooks/app/useOnboarding.ts` (from Story 8.1)
- Existing workflow hooks: `src/renderer/src/hooks/domain/useStreamlinedWorkflow.ts`
- Routing: `src/renderer/src/layout/AppRoutes.tsx`
- i18n locales: `src/renderer/src/i18n/locales/{en,fr}.json`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-08-onboarding-first-run.md#Story 8.3]
- [Source: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md#FR73]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Journey 1: Léa's First Hour]
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md#Dual Onboarding Paths]
- [Source: src/renderer/src/hooks/domain/useStreamlinedWorkflow.ts]
- [Source: src/renderer/src/components/ContactModal/]
- [Source: src/electron/handlers/migrated/workflowHandlers.ts]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Story reuses existing `workflow:create-contact` infrastructure — no new backend work needed
- Simplified form compared to full ContactModal — only 5 essential fields
- Company auto-creation already handled by ContactWorkflowService
- Onboarding pages share `pages/onboarding/` directory with Story 8.2
- Post-creation flow allows adding multiple contacts before continuing

### File List

- src/renderer/src/pages/onboarding/ManualOnboarding.tsx (new)
- src/renderer/src/AppRoutes.tsx (modified — added /onboarding/manual route)
- src/renderer/src/i18n/locales/en.json (modified — added onboarding.manual.\* keys)
- src/renderer/src/i18n/locales/fr.json (modified — added onboarding.manual.\* keys)
- tests/setup/vitest.setup.ts (modified — added manual onboarding mock translations)
- tests/unit/pages/ManualOnboarding.test.tsx (new)
