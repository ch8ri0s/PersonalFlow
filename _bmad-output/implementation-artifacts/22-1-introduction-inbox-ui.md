# Story 22.1: Introduction Inbox UI

Status: ready-for-dev

## Story

As a network member,
I want to view all my received introduction cards in an organized inbox-style interface,
So that I have a persistent, browseable view of my N+2 connections from the network.

## Acceptance Criteria

1. **Given** the user has received one or more introduction cards **When** they navigate to the Network Introductions section (accessible from Settings/Profile or a dedicated tab) **Then** they see an inbox-style list of all received introduction cards, sorted by most recent first (FR17) **And** each card shows: the introduced contact's name, company (if shared), the intermediary who granted it, and the date received

2. **Given** the user clicks on an introduction card in the inbox **When** the card detail view opens **Then** it displays all shared fields from the decrypted SharedContactCard: name, company, job title, city, LinkedIn URL (as configured by the intermediary — FR22) **And** a clear notice states "Introduced by [intermediary name]" **And** no email or phone is ever shown

3. **Given** the inbox is empty (no introductions received) **When** the user views it **Then** they see an empty state with guidance: "No introductions yet — discover contacts on the network and request introductions"

4. **Given** the inbox UI **When** rendered **Then** it uses semantic HTML for the list, keyboard navigation works for all items, and all user-facing strings use translation keys via `useTranslation()` **And** the inbox is accessible: proper ARIA roles, focus management, WCAG AA contrast ratios

5. **Given** the inbox **When** new introduction cards arrive via reactive subscription **Then** the inbox updates in real-time without requiring a page refresh

## Tasks / Subtasks

- [ ] Task 1: Add i18n keys for introduction inbox (AC: #4)
  - [ ] 1.1: Add `introductions.*` keys to `src/renderer/src/i18n/locales/en.json` — see Dev Notes for complete key list
  - [ ] 1.2: Add matching keys to `src/renderer/src/i18n/locales/fr.json`

- [ ] Task 2: Create IntroductionInbox list component (AC: #1, #3, #4, #5)
  - [ ] 2.1: Create `src/renderer/src/components/introductions/IntroductionInbox.tsx`
  - [ ] 2.2: Consume `useIntroductionCards()` hook (from Story 21.5) which returns decrypted cards in real-time via Convex subscription
  - [ ] 2.3: Sort cards by `receivedAt` descending (most recent first)
  - [ ] 2.4: Render each card as a list item showing: contact name, company (if present), "Introduced by [intermediary]", relative date (e.g., "2 days ago")
  - [ ] 2.5: Use semantic HTML: `role="list"` on the container, `role="listitem"` on each card row
  - [ ] 2.6: Implement keyboard navigation: Tab through list items, Enter/Space to open detail
  - [ ] 2.7: Loading state while `useIntroductionCards()` is initializing (spinner)
  - [ ] 2.8: Show only when `network.enabled` setting is `'true'` (from Story 19.3)

- [ ] Task 3: Create IntroductionEmptyState component (AC: #3, #4)
  - [ ] 3.1: Create `src/renderer/src/components/introductions/IntroductionEmptyState.tsx`
  - [ ] 3.2: Display an illustrative icon (e.g., `Users` from lucide-react), heading, and guidance text: "No introductions yet — discover contacts on the network and request introductions"
  - [ ] 3.3: All text via `useTranslation()` keys

- [ ] Task 4: Create IntroductionCardDetail sheet/dialog component (AC: #2, #4)
  - [ ] 4.1: Create `src/renderer/src/components/introductions/IntroductionCardDetail.tsx`
  - [ ] 4.2: Use shadcn `Sheet` (side panel) to display full card details — keeps inbox visible in background
  - [ ] 4.3: Display all available shared fields: name, company, job title, city, LinkedIn URL (clickable link)
  - [ ] 4.4: Show "Introduced by [intermediary name]" notice prominently at top
  - [ ] 4.5: Show explicit privacy notice: "No email or phone — ask [intermediary] for a direct introduction" (NFR9)
  - [ ] 4.6: Include `SheetDescription` (use `sr-only` class) for accessibility
  - [ ] 4.7: Focus management: focus moves to sheet on open, returns to triggering list item on close
  - [ ] 4.8: Escape key closes the sheet (default shadcn Sheet behavior)

- [ ] Task 5: Wire navigation entry point (AC: #1)
  - [ ] 5.1: Add "Introductions" entry in the network section of Settings/Profile — render `IntroductionInbox` within the existing network panel area
  - [ ] 5.2: Alternatively, if a sidebar navigation exists for network features, add an "Introductions" nav item linking to the inbox
  - [ ] 5.3: Guard visibility behind `network.enabled === 'true'` — hide the entry point entirely when not on network

- [ ] Task 6: Create barrel export (AC: all)
  - [ ] 6.1: Create `src/renderer/src/components/introductions/index.ts` barrel exporting `IntroductionInbox`, `IntroductionCardDetail`, `IntroductionEmptyState`

- [ ] Task 7: Unit and component tests (AC: #1, #2, #3, #4, #5)
  - [ ] 7.1: Create `tests/unit/components/introductions/IntroductionInbox.test.tsx`
  - [ ] 7.2: Test list renders with multiple cards sorted by `receivedAt` desc
  - [ ] 7.3: Test each card item displays name, company, intermediary, relative date
  - [ ] 7.4: Test empty state renders when `useIntroductionCards()` returns empty array
  - [ ] 7.5: Test loading state renders when hook is initializing
  - [ ] 7.6: Test clicking a card opens the `IntroductionCardDetail` sheet
  - [ ] 7.7: Create `tests/unit/components/introductions/IntroductionCardDetail.test.tsx`
  - [ ] 7.8: Test detail view displays all shared fields (name, company, jobTitle, city, linkedinUrl)
  - [ ] 7.9: Test detail view shows "Introduced by [intermediary]" notice
  - [ ] 7.10: Test detail view shows privacy notice — no email or phone ever rendered
  - [ ] 7.11: Test detail view omits fields that are not shared (e.g., company is undefined)
  - [ ] 7.12: Test accessibility: `SheetDescription` present, `aria-labelledby` set, semantic list roles
  - [ ] 7.13: Test real-time update: when hook data changes, list re-renders with new card
  - [ ] 7.14: Test inbox hidden when `network.enabled` is not `'true'`

## Dev Notes

### Component Architecture

```
IntroductionInbox
├── Loading state (LoadingSpinner while hook initializes)
├── IntroductionEmptyState (when cards array is empty)
└── Card list (when cards.length > 0)
    ├── IntroductionCardRow (repeated for each card)
    │   ├── Contact name (bold)
    │   ├── Company name (muted, if present)
    │   ├── "Introduced by [intermediary]" (muted)
    │   └── Relative date (muted, right-aligned)
    └── IntroductionCardDetail (Sheet, opened on card click)
        ├── SheetHeader with contact name
        ├── SheetDescription (sr-only)
        ├── "Introduced by [intermediary]" notice (Badge or highlighted text)
        ├── Field list: company, jobTitle, city, linkedinUrl
        └── Privacy notice: "No email or phone — ask [intermediary] for a direct introduction"
```

### Data Shape from `useIntroductionCards` (Story 21.5)

The hook returns decrypted introduction cards in real-time via Convex subscription. Each card conforms to:

```typescript
interface IntroductionCard {
  id: string; // Stable unique ID — use as React key
  name: string; // Introduced contact's full name
  company?: string; // Company name (if shared by intermediary)
  jobTitle?: string; // Job title (if shared)
  city?: string; // City (if shared)
  linkedinUrl?: string; // LinkedIn profile URL (if shared)
  intermediaryName: string; // Name of the person who granted the introduction
  receivedAt: string; // ISO 8601 timestamp
}
```

All fields are already decrypted by the hook — the inbox component does NOT handle encryption. The hook is reactive via Convex subscription, so the inbox auto-updates when new cards arrive.

### Relative Date Formatting

Use `Intl.RelativeTimeFormat` or a lightweight helper to display `receivedAt` as "2 hours ago", "3 days ago", etc. If the project already uses a date utility (check `src/renderer/src/lib/` or `src/renderer/src/utils/`), reuse it. Otherwise, create a small `formatRelativeDate` helper:

```typescript
function formatRelativeDate(isoDate: string): string {
  const now = Date.now();
  const then = new Date(isoDate).getTime();
  const diffMs = now - then;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return t('introductions.today');
  if (diffDays === 1) return t('introductions.yesterday');
  if (diffDays < 7) return t('introductions.daysAgo', { count: diffDays });
  if (diffDays < 30)
    return t('introductions.weeksAgo', { count: Math.floor(diffDays / 7) });
  return new Date(isoDate).toLocaleDateString();
}
```

### Network Enabled Guard

The inbox should only be accessible when the user has joined the PersonalFLOW network. Check the `network.enabled` setting:

```typescript
// Read from settings via IPC or a settings hook
const networkEnabled = useNetworkEnabled(); // or read from SettingsService via IPC
if (!networkEnabled) return null; // or hide the navigation entry
```

If no `useNetworkEnabled` hook exists, read the setting via `window.api.invoke('kg:settings:get', { key: 'network.enabled' })` on mount.

### Sheet vs Dialog

Use `Sheet` (side panel) rather than `Dialog` (centered modal) for the detail view. This keeps the inbox list visible behind the sheet, allowing users to quickly browse through multiple introductions without losing context. The sheet opens from the right side.

```typescript
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '../../../ui/shadcn/sheet';
```

### shadcn/ui Components to Use

- `Card`, `CardContent` — for each introduction card row (or use a custom styled div)
- `Sheet`, `SheetContent`, `SheetHeader`, `SheetTitle`, `SheetDescription` — for detail view
- `Badge` — for "Introduced by" label
- `Button` — for any actions
- `Separator` — between detail fields
- `ScrollArea` — if the list can be long

**Icons** (from `lucide-react`): `Users`, `Building2`, `Briefcase`, `MapPin`, `Linkedin`, `Clock`, `ShieldAlert` (for privacy notice).

### Keyboard Navigation

The list must support full keyboard navigation:

- **Tab**: moves focus between list items
- **Enter / Space**: opens the detail sheet for the focused item
- **Escape**: closes the detail sheet (default Sheet behavior)

Each list item should be focusable (`tabIndex={0}` or use a `<button>` wrapper) and have `role="listitem"`. The container uses `role="list"`.

On sheet close, focus should return to the list item that was clicked/activated (use `React.useRef` to track the triggering element).

### Privacy: No Email or Phone

This is a hard requirement (NFR9). The `IntroductionCard` data shape from the hook intentionally excludes email and phone. The detail view must:

1. Never display email or phone fields
2. Show an explicit notice explaining why: "No email or phone — ask [intermediary] for a direct introduction"
3. This notice serves as user education about the network's privacy model

### Accessibility Requirements

- **Semantic HTML**: `role="list"` on container, `role="listitem"` on each card
- **Sheet detail**: `SheetDescription` present (can use `sr-only` class if visually hidden)
- **Focus management**: focus moves into sheet on open, returns to trigger on close
- **Keyboard**: Tab through items, Enter to open, Escape to close
- **WCAG AA**: all text meets 4.5:1 contrast ratio (ensured by Tailwind defaults)
- **aria-current**: mark the currently-selected/opened card with `aria-current="true"`
- **aria-label**: icon-only buttons (if any) must have accessible names
- **Screen readers**: each list item should be descriptive (name + company + intermediary)

### i18n Keys to Add

Add ALL of these to `en.json` under `introductions`:

```json
"introductions": {
  "title": "Introductions",
  "description": "People introduced to you through the PersonalFLOW network",
  "emptyTitle": "No introductions yet",
  "emptyDescription": "Discover contacts on the network and request introductions to grow your network.",
  "introducedBy": "Introduced by {{name}}",
  "detailTitle": "Introduction Details",
  "detailDescription": "Details for an introduction received through the network",
  "company": "Company",
  "jobTitle": "Job Title",
  "city": "City",
  "linkedinUrl": "LinkedIn Profile",
  "privacyNotice": "No email or phone — ask {{intermediary}} for a direct introduction",
  "receivedOn": "Received {{date}}",
  "today": "Today",
  "yesterday": "Yesterday",
  "daysAgo": "{{count}} day ago",
  "daysAgo_plural": "{{count}} days ago",
  "weeksAgo": "{{count}} week ago",
  "weeksAgo_plural": "{{count}} weeks ago",
  "loading": "Loading introductions...",
  "cardCount": "{{count}} introduction",
  "cardCount_plural": "{{count}} introductions"
}
```

**FR (fr.json)** — French translations:

```json
"introductions": {
  "title": "Introductions",
  "description": "Personnes qui vous ont ete presentees via le reseau PersonalFLOW",
  "emptyTitle": "Aucune introduction pour le moment",
  "emptyDescription": "Decouvrez des contacts sur le reseau et demandez des introductions pour agrandir votre reseau.",
  "introducedBy": "Presente par {{name}}",
  "detailTitle": "Details de l'introduction",
  "detailDescription": "Details d'une introduction recue via le reseau",
  "company": "Entreprise",
  "jobTitle": "Poste",
  "city": "Ville",
  "linkedinUrl": "Profil LinkedIn",
  "privacyNotice": "Pas d'email ni de telephone — demandez a {{intermediary}} pour une mise en relation directe",
  "receivedOn": "Recu le {{date}}",
  "today": "Aujourd'hui",
  "yesterday": "Hier",
  "daysAgo": "Il y a {{count}} jour",
  "daysAgo_plural": "Il y a {{count}} jours",
  "weeksAgo": "Il y a {{count}} semaine",
  "weeksAgo_plural": "Il y a {{count}} semaines",
  "loading": "Chargement des introductions...",
  "cardCount": "{{count}} introduction",
  "cardCount_plural": "{{count}} introductions"
}
```

### Testing Approach

**Test file locations**:

- `tests/unit/components/introductions/IntroductionInbox.test.tsx`
- `tests/unit/components/introductions/IntroductionCardDetail.test.tsx`

**Mock `useIntroductionCards` hook**:

```typescript
vi.mock(
  '../../../../src/renderer/src/hooks/network/useIntroductionCards',
  () => ({
    useIntroductionCards: vi.fn(),
  })
);

// In tests:
const mockCards: IntroductionCard[] = [
  {
    id: 'card-1',
    name: 'Alice Martin',
    company: 'Acme Corp',
    jobTitle: 'CTO',
    city: 'Paris',
    linkedinUrl: 'https://linkedin.com/in/alice-martin',
    intermediaryName: 'Bob Smith',
    receivedAt: '2026-03-20T10:00:00Z',
  },
  {
    id: 'card-2',
    name: 'Charlie Brown',
    intermediaryName: 'Diana Prince',
    receivedAt: '2026-03-22T14:30:00Z',
  },
];
```

**Use `@vitest-environment happy-dom`** at the top of each test file.

**React keys**: ALWAYS use `card.id` as the React key, NEVER the array index.

**Add i18n keys to `tests/setup/i18n-setup.ts`** — per project memory, all translation keys used in tests must be registered in the i18n setup resources. Verify whether the test picks up `en.json` automatically or if explicit registration is needed.

### Dependencies

| Dependency                     | Source            | Status                          |
| ------------------------------ | ----------------- | ------------------------------- |
| `useIntroductionCards` hook    | Story 21.5        | Must be implemented first       |
| `SharedContactCard` type       | Story 19.5 / 21.3 | Must be defined                 |
| `network.enabled` setting      | Story 19.3        | Already implemented             |
| Intermediary name in card data | Story 21.3        | Must be included in hook return |

### File List

| File                                                                   | Action | Notes                      |
| ---------------------------------------------------------------------- | ------ | -------------------------- |
| `src/renderer/src/i18n/locales/en.json`                                | Modify | Add `introductions.*` keys |
| `src/renderer/src/i18n/locales/fr.json`                                | Modify | Add `introductions.*` keys |
| `src/renderer/src/components/introductions/IntroductionInbox.tsx`      | Create | Main inbox list component  |
| `src/renderer/src/components/introductions/IntroductionEmptyState.tsx` | Create | Empty state component      |
| `src/renderer/src/components/introductions/IntroductionCardDetail.tsx` | Create | Sheet detail view          |
| `src/renderer/src/components/introductions/index.ts`                   | Create | Barrel export              |
| `src/renderer/src/pages/settings/SettingsTabs.tsx` or network panel    | Modify | Add navigation entry point |
| `tests/unit/components/introductions/IntroductionInbox.test.tsx`       | Create | Inbox tests                |
| `tests/unit/components/introductions/IntroductionCardDetail.test.tsx`  | Create | Detail view tests          |

**Do NOT modify**:

- `useIntroductionCards` hook — already complete from Story 21.5
- Backend IPC handlers — inbox reads exclusively from the frontend hook
- `src/services/kg/` — no backend changes needed for this story

### References

- [epics-network-effect.md — Epic 22, Story 22.1] — Full acceptance criteria and FR17, FR22 requirements
- [Story 21.5] — `useIntroductionCards` hook providing decrypted real-time card data
- [Story 21.3] — Intermediary name resolution in introduction cards
- [Story 19.3] — `network.enabled` setting guard
- [Story 19.5] — SharedContactCard configuration (which fields are shared)
- [CLAUDE.md#Accessibility Checklist] — Dialog/Sheet description, focus management, ARIA roles
- [CLAUDE.md#i18n] — Translation requirements with interpolation
- [CLAUDE.md#React Keys] — Stable IDs, never array indices
- [src/renderer/src/components/suggestions/SuggestionsInbox.tsx] — Inbox UI pattern reference
- [NFR9] — No email or phone disclosure in introduction cards

## Dev Agent Record

### Agent Model Used

claude-opus-4-6

### Debug Log References

### Completion Notes List

### File List
