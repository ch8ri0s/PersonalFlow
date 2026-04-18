# Story 19.5: Configure Shared Contact Card

Status: draft

## Story

As a network member,
I want to configure which fields appear on my shared contact card,
So that I control exactly what information is shared during introductions — never my email or phone.

## Acceptance Criteria

1. **Given** the user is on the network **When** they open the "Shared Card" section in Settings/Profile **Then** they see a card editor with toggleable fields: name (always included, non-toggleable), company (default on), job title, city, LinkedIn URL (FR5) **And** email and phone fields are NOT available as options — they are explicitly excluded (FR22)

2. **Given** the user toggles field visibility **When** they save the card configuration **Then** the `network.shared_card` Setting entity is updated in local KG with the selected fields

3. **Given** the card editor **When** displayed **Then** it shows a live preview of the card as others would see it **And** includes a clear statement: "Your email and phone are never shared"

4. **Given** accessibility requirements **When** the card editor renders **Then** all toggles are keyboard-navigable, have accessible labels, and the modal includes a DialogDescription (sr-only) **And** all user-facing strings use translation keys via useTranslation()

## Tasks / Subtasks

- [ ] Task 1: Define SharedContactCard type (AC: #1, #2)
  - [ ] 1.1: Create `src/services/kg/network/types.ts` with `SharedContactCardConfig` type
  - [ ] 1.2: Fields: `{ showCompany: boolean, showJobTitle: boolean, showCity: boolean, showLinkedInUrl: boolean }` (name always included)
  - [ ] 1.3: Default config: `{ showCompany: true, showJobTitle: false, showCity: false, showLinkedInUrl: false }`

- [ ] Task 2: IPC handler for saving card config (AC: #2)
  - [ ] 2.1: Add `network:update-shared-card` channel to `networkHandlers.ts`
  - [ ] 2.2: Handler validates SharedContactCardConfig via Zod, calls NetworkService.updateSharedCard()
  - [ ] 2.3: `NetworkService.updateSharedCard(config)` serializes config to JSON, saves to `network.shared_card` Setting entity

- [ ] Task 3: Build SharedCardEditor component (AC: #1, #3, #4)
  - [ ] 3.1: Create `src/renderer/src/components/settings/panels/SharedCardEditor.tsx`
  - [ ] 3.2: Show non-toggleable "Name" field (always shared)
  - [ ] 3.3: Show toggleable switches for: Company, Job Title, City, LinkedIn URL
  - [ ] 3.4: Email and phone explicitly absent (no toggle, no mention as options)
  - [ ] 3.5: Add live preview card showing fields as others would see it
  - [ ] 3.6: Add "Your email and phone are never shared" notice (prominent, accessible)
  - [ ] 3.7: Save button invokes `network:update-shared-card` IPC with current config

- [ ] Task 4: Accessibility compliance (AC: #4)
  - [ ] 4.1: All Switch toggles have `aria-label` and associated label text
  - [ ] 4.2: If rendered in a Dialog, include `DialogDescription` (sr-only acceptable)
  - [ ] 4.3: Keyboard navigation: Tab through all fields, Space to toggle
  - [ ] 4.4: Color is never the sole indicator of state (use label text + visual indicator)

- [ ] Task 5: i18n (AC: #4)
  - [ ] 5.1: Add all SharedCardEditor strings to `en.json` and `fr.json`
  - [ ] 5.2: Use `useTranslation()` for all displayed text

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit test: `NetworkService.updateSharedCard()` saves correct JSON to Setting entity
  - [ ] 6.2: Unit test: default config has showCompany=true, others false
  - [ ] 6.3: Component test: Name field is non-toggleable
  - [ ] 6.4: Component test: email/phone options are not rendered
  - [ ] 6.5: Component test: live preview updates when toggles change
  - [ ] 6.6: Component test: save button invokes IPC with correct config

## Dev Notes

### SharedContactCard Serialization

The `network.shared_card` Setting entity stores a JSON string:

```typescript
// Stored in Setting entity attributes.value
const cardConfigJson = JSON.stringify({
  showCompany: true,
  showJobTitle: false,
  showCity: false,
  showLinkedInUrl: false,
});
// Setting entity: { key: 'network.shared_card', value: cardConfigJson }
```

### Privacy Guarantee (FR22)

The card editor MUST make it architecturally impossible for users to add email/phone:

- Do not add email/phone as disabled toggles — don't even show them
- The notice "Your email and phone are never shared" reinforces the guarantee
- When actually building the card for sharing (Epic 21), the code must ignore email/phone fields even if somehow present in stored config

### Component Placement

Add `SharedCardEditor` as a sub-section of the Network settings panel (inside the Settings/Profile page's Network section introduced in Story 19.3). It should be visible only when `network.enabled === 'true'`.

### i18n Keys to Add

```json
"settings.network.sharedCard.title": "Your Shared Card",
"settings.network.sharedCard.description": "Choose what others see when you're introduced",
"settings.network.sharedCard.nameField": "Name (always included)",
"settings.network.sharedCard.companyField": "Company",
"settings.network.sharedCard.jobTitleField": "Job Title",
"settings.network.sharedCard.cityField": "City",
"settings.network.sharedCard.linkedinField": "LinkedIn URL",
"settings.network.sharedCard.privacyNotice": "Your email and phone are never shared",
"settings.network.sharedCard.previewTitle": "Preview",
"settings.network.sharedCard.saveButton": "Save Card"
```

### References

- [epics-network-effect.md — Story 19.5] — Full acceptance criteria source
- [CLAUDE.md#Accessibility Checklist] — Toggle and dialog requirements
- [CLAUDE.md#i18n] — Translation requirements
- [src/renderer/src/components/settings/panels/IntegrationsPanel.tsx] — Settings panel pattern reference
