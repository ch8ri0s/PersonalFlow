# Story 21.5: Receive & Decrypt Introduction Card

Status: ready-for-dev

## Story

As a network member who requested an introduction,
I want to receive and decrypt the encrypted introduction card when the intermediary grants permission,
So that I can see the N+2 contact's shared information securely.

## Acceptance Criteria

1. **Given** the requester's client has an active Convex reactive subscription via `INetworkBackend.subscribeIntroductions()` **When** the intermediary grants a permission request and uploads an encrypted card **Then** the subscription fires and the requester's client receives the encrypted card payload (FR14)

2. **Given** the encrypted card payload is received **When** the client processes it **Then** it retrieves the user's private key from Keychain via SecureStorageService **And** decrypts the card using E2EEncryptionService: reconstruct shared secret from ephemeral public key + private key, derive AES key via HKDF, decrypt via AES-256-GCM (FR14, NFR2) **And** the decrypted SharedContactCard is displayed to the user

3. **Given** the decrypted card **When** displayed **Then** it shows only the fields the intermediary configured: name (always), and optionally company, job title, city, LinkedIn URL (FR22) **And** no email, phone, or other private identifiers are ever present **And** the card clearly indicates this is an introduction (not a direct contact)

4. **Given** the user views the introduction card **When** they want to connect with the N+2 contact **Then** the UI indicates they should ask the intermediary to make a proper out-of-band introduction — no direct messaging capability is provided (NFR9 — strict N+2 boundary)

## Tasks / Subtasks

- [ ] Task 1: Convex `getMyIntroductions` query — reactive subscription (AC: #1)
  - [ ] 1.1: Create (or verify) `convex/introductions.ts` with a `getMyIntroductions` query that returns all `introduction_cards` rows where `requester_id` matches the authenticated Clerk user
  - [ ] 1.2: Query must be reactive — Convex queries are reactive by default, so `useQuery(api.introductions.getMyIntroductions)` in the renderer will auto-fire when new rows are inserted
  - [ ] 1.3: Return fields: `_id`, `request_id`, `requester_id`, `encrypted_card` (base64 string), `ephemeral_public_key` (base64 string), `_creationTime`
  - [ ] 1.4: Add auth guard — only authenticated users can query their own introductions

- [ ] Task 2: Create `useIntroductionCards` React hook (AC: #1, #2)
  - [ ] 2.1: Create `src/renderer/src/hooks/network/useIntroductionCards.ts`
  - [ ] 2.2: Wrap `useQuery(api.introductions.getMyIntroductions)` from Convex React client
  - [ ] 2.3: For each encrypted card received, call `network:decrypt-card` IPC to decrypt in main process
  - [ ] 2.4: Maintain state: `{ cards: DecryptedIntroductionCard[], isLoading: boolean, error: string | null }`
  - [ ] 2.5: Track which cards have already been decrypted (by `_id`) to avoid redundant IPC calls on re-renders
  - [ ] 2.6: Handle decryption failure gracefully — show error state per card, not global failure

- [ ] Task 3: Create `network:decrypt-card` IPC handler (AC: #2)
  - [ ] 3.1: Add `network:decrypt-card` channel to `src/electron/handlers/migrated/networkHandlers.ts`
  - [ ] 3.2: Zod input schema: `{ encrypted_card: string, ephemeral_public_key: string }` (both base64-encoded)
  - [ ] 3.3: Handler retrieves `network.key_id` from SettingsService to get the local key identifier
  - [ ] 3.4: Handler calls `SecureStorageService.retrieve(keyId)` to get the user's X25519 private key from Keychain
  - [ ] 3.5: Handler calls `E2EEncryptionService.decryptCard(ephemeralPublicKey, ciphertext, privateKey)` — returns plaintext JSON string
  - [ ] 3.6: Handler parses the plaintext JSON and validates it against the `SharedContactCard` Zod schema (name required, optional company/jobTitle/city/linkedinUrl)
  - [ ] 3.7: Handler strips any fields that should never be present (email, phone) as a defense-in-depth measure before returning
  - [ ] 3.8: Return `ServiceResult<DecryptedIntroductionCard>` with the validated card data

- [ ] Task 4: Define `DecryptedIntroductionCard` type (AC: #3)
  - [ ] 4.1: Add to `src/services/kg/network/types.ts`:
    ```typescript
    interface DecryptedIntroductionCard {
      id: string; // Convex document _id
      requestId: string; // Original permission request ID
      name: string; // Always present
      company?: string;
      jobTitle?: string;
      city?: string;
      linkedinUrl?: string;
      receivedAt: string; // ISO timestamp from _creationTime
    }
    ```
  - [ ] 4.2: Add Zod schema `decryptedIntroductionCardSchema` for runtime validation of decrypted JSON
  - [ ] 4.3: Add `SharedContactCardPayload` Zod schema for the raw decrypted JSON (snake_case from backend: `name`, `company`, `job_title`, `city`, `linkedin_url`) — transformer converts to camelCase for frontend

- [ ] Task 5: Create `IntroductionCardView` component (AC: #3, #4)
  - [ ] 5.1: Create `src/renderer/src/components/network/IntroductionCardView.tsx`
  - [ ] 5.2: Display name prominently (always present, largest text)
  - [ ] 5.3: Conditionally render optional fields only when present: company, job title, city, LinkedIn URL
  - [ ] 5.4: LinkedIn URL renders as a clickable link opening in external browser via `window.api.invoke('system:open-external', url)` or shell.openExternal
  - [ ] 5.5: Add "Introduced by [intermediary name]" notice at the top of the card, visually distinct (e.g., Badge or muted text)
  - [ ] 5.6: Add introduction indicator — a clear visual badge or label distinguishing this from a direct contact (e.g., `Badge` with "Introduction" label)
  - [ ] 5.7: Add "Ask [intermediary] to introduce you" guidance text at the bottom — NO "Send Message" or "Connect" button (NFR9)
  - [ ] 5.8: Use shadcn/ui `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `Badge`, `Separator`
  - [ ] 5.9: Use semantic HTML: `<article>` for the card, `<h3>` for name, `<dl>` for field list
  - [ ] 5.10: All text via `useTranslation()` — no hardcoded strings

- [ ] Task 6: Create `IntroductionCardList` container component (AC: #1, #3)
  - [ ] 6.1: Create `src/renderer/src/components/network/IntroductionCardList.tsx`
  - [ ] 6.2: Consume `useIntroductionCards` hook
  - [ ] 6.3: Render loading skeleton while cards are being fetched/decrypted
  - [ ] 6.4: Render empty state when no introductions exist ("No introductions yet")
  - [ ] 6.5: Render list of `IntroductionCardView` components for each decrypted card
  - [ ] 6.6: Sort cards by `receivedAt` descending (newest first)
  - [ ] 6.7: Use stable React keys (`card.id`)

- [ ] Task 7: Add i18n keys (AC: #3, #4)
  - [ ] 7.1: Add `network.introductions.*` keys to `src/renderer/src/i18n/locales/en.json` — see Dev Notes for complete key list
  - [ ] 7.2: Add matching keys to `src/renderer/src/i18n/locales/fr.json`

- [ ] Task 8: Test coverage (AC: #1–#4)
  - [ ] 8.1: Unit test: `network:decrypt-card` IPC handler — happy path decrypts and returns validated card
  - [ ] 8.2: Unit test: `network:decrypt-card` IPC handler — strips email/phone fields from decrypted payload
  - [ ] 8.3: Unit test: `network:decrypt-card` IPC handler — returns ServiceResult error on decryption failure
  - [ ] 8.4: Unit test: `network:decrypt-card` IPC handler — returns error when keyId not found in settings
  - [ ] 8.5: Unit test: `network:decrypt-card` IPC handler — returns error when private key not in Keychain
  - [ ] 8.6: Component test: `IntroductionCardView` renders name, company, job title when present
  - [ ] 8.7: Component test: `IntroductionCardView` does NOT render email or phone (even if somehow present in data)
  - [ ] 8.8: Component test: `IntroductionCardView` shows "Introduced by X" notice
  - [ ] 8.9: Component test: `IntroductionCardView` shows "Ask intermediary to introduce you" guidance, NO direct contact button
  - [ ] 8.10: Component test: `IntroductionCardList` renders empty state when no cards
  - [ ] 8.11: Component test: `IntroductionCardList` renders loading skeleton while decrypting
  - [ ] 8.12: Hook test: `useIntroductionCards` tracks decrypted card IDs to avoid redundant IPC calls
  - [ ] 8.13: Accessibility test: card uses semantic HTML (article, heading, dl/dt/dd)

## Dev Notes

### Decryption Architecture (Renderer vs Main Process)

Decryption MUST happen in the main process because `SecureStorageService` accesses the OS Keychain (macOS Keychain / Windows DPAPI), which is only available from Node.js in the main process.

**Data flow:**

```
Convex subscription (renderer)
  → useQuery(api.introductions.getMyIntroductions) fires with new encrypted card
  → useIntroductionCards hook detects new card (by _id)
  → IPC call: window.api.invoke('network:decrypt-card', { encrypted_card, ephemeral_public_key })
  → Main process handler:
      1. SettingsService.getSetting('network.key_id') → keyId
      2. SecureStorageService.retrieve(keyId) → privateKey (Uint8Array)
      3. E2EEncryptionService.decryptCard(ephemeralPublicKey, ciphertext, privateKey) → plaintext JSON
      4. Parse JSON, validate with Zod schema, strip forbidden fields
      5. Return ServiceResult<DecryptedIntroductionCard>
  → Renderer receives decrypted card, updates hook state
  → IntroductionCardView renders
```

**Why not decrypt in renderer?** The renderer cannot access the Keychain directly. Passing the private key to the renderer via IPC would expose it in memory outside the main process, reducing security. The main process decrypts and returns only the plaintext.

### N+2 Boundary Enforcement

**NFR9 is strictly enforced at the UI level:**

1. The `IntroductionCardView` component MUST NOT include any "Send Message", "Connect", "Email", or "Call" buttons
2. The card MUST NOT display email or phone fields — even if they somehow exist in the decrypted JSON (defense-in-depth: the IPC handler strips them before returning)
3. The guidance text explicitly directs the user to ask the intermediary for a proper introduction
4. There is no `network:contact-n2` IPC channel — the architecture makes direct N+2 contact impossible

**Defense-in-depth layers:**

- Layer 1: Intermediary's shared card config excludes email/phone (Story 19.5)
- Layer 2: Card-building code in Story 21.3 ignores email/phone even if config is tampered with
- Layer 3: IPC handler in this story strips email/phone from decrypted JSON
- Layer 4: `IntroductionCardView` component does not render email/phone fields

### Convex Reactive Subscription

Convex queries are inherently reactive. When `INetworkBackend.grantPermission()` inserts a row into `introduction_cards`, any active `useQuery(api.introductions.getMyIntroductions)` in the requester's renderer will automatically re-fire and return the updated list including the new card. No polling or manual refresh is needed.

```typescript
// In renderer, Convex React hook:
const encryptedCards = useQuery(api.introductions.getMyIntroductions);
// This automatically updates when new cards appear in Convex
```

### SharedContactCard Decrypted JSON Shape

The decrypted JSON from `E2EEncryptionService.decryptCard()` is a string containing:

```json
{
  "name": "Jane Smith",
  "company": "Acme Corp",
  "job_title": "VP Engineering",
  "city": "Montreal",
  "linkedin_url": "https://linkedin.com/in/janesmith"
}
```

Fields are optional except `name`. The backend (intermediary's client) uses `snake_case` for the JSON payload. The IPC handler transforms to `camelCase` before returning to the renderer.

### Encrypted Card Fields (from Convex `introduction_cards` table)

From Story 19.1 schema definition:

- `request_id`: ID reference to the `permission_requests` table
- `requester_id`: Clerk user ID of the person who requested the introduction
- `encrypted_card`: Base64-encoded ciphertext (AES-256-GCM encrypted SharedContactCard JSON)
- `ephemeral_public_key`: Base64-encoded X25519 ephemeral public key used by the intermediary for this specific encryption
- `_creationTime`: Convex system timestamp

### Intermediary Name Resolution

The `IntroductionCardView` needs to show "Introduced by [name]". Two options:

1. **Option A (recommended)**: The Convex `getMyIntroductions` query joins with `permission_requests` and `users` tables to include the intermediary's display name in the response. This display name is NOT the intermediary's full profile — just the name they registered with on Clerk.
2. **Option B**: Store the intermediary name in the `introduction_cards` row when the card is created (denormalized).

The implementation should follow Option A if Convex supports the join efficiently, otherwise fall back to Option B.

### i18n Keys to Add

Add ALL of these to `en.json` under `network.introductions`:

```json
"network": {
  "introductions": {
    "title": "Introductions",
    "emptyState": "No introductions yet",
    "emptyStateDescription": "When someone introduces you to a contact, it will appear here.",
    "loading": "Loading introductions...",
    "decrypting": "Decrypting...",
    "decryptionFailed": "Could not decrypt this introduction card",
    "introducedBy": "Introduced by {{name}}",
    "introductionBadge": "Introduction",
    "connectGuidance": "Ask {{name}} to make a proper introduction",
    "connectGuidanceGeneric": "Ask the intermediary to make a proper introduction",
    "receivedOn": "Received {{date}}",
    "fieldName": "Name",
    "fieldCompany": "Company",
    "fieldJobTitle": "Job Title",
    "fieldCity": "City",
    "fieldLinkedinUrl": "LinkedIn",
    "privacyNotice": "This card shows only what the intermediary chose to share",
    "noDirectContact": "Direct contact information is never shared on the network",
    "errorKeyNotFound": "Network key not found — please rejoin the network",
    "errorDecryptionFailed": "Failed to decrypt introduction card — the card may be corrupted",
    "errorKeychainAccess": "Could not access your encryption key — please check Keychain Access"
  }
}
```

**French translations (`fr.json`)**:

```json
"network": {
  "introductions": {
    "title": "Introductions",
    "emptyState": "Aucune introduction pour l'instant",
    "emptyStateDescription": "Lorsqu'une personne vous presentera un contact, il apparaitra ici.",
    "loading": "Chargement des introductions...",
    "decrypting": "Dechiffrement...",
    "decryptionFailed": "Impossible de dechiffrer cette carte d'introduction",
    "introducedBy": "Presente par {{name}}",
    "introductionBadge": "Introduction",
    "connectGuidance": "Demandez a {{name}} de faire une introduction formelle",
    "connectGuidanceGeneric": "Demandez a l'intermediaire de faire une introduction formelle",
    "receivedOn": "Recu le {{date}}",
    "fieldName": "Nom",
    "fieldCompany": "Entreprise",
    "fieldJobTitle": "Poste",
    "fieldCity": "Ville",
    "fieldLinkedinUrl": "LinkedIn",
    "privacyNotice": "Cette carte affiche uniquement les informations partagees par l'intermediaire",
    "noDirectContact": "Les coordonnees directes ne sont jamais partagees sur le reseau",
    "errorKeyNotFound": "Cle reseau introuvable — veuillez rejoindre le reseau",
    "errorDecryptionFailed": "Echec du dechiffrement de la carte d'introduction — la carte est peut-etre corrompue",
    "errorKeychainAccess": "Impossible d'acceder a votre cle de chiffrement — verifiez l'acces au trousseau"
  }
}
```

### IPC Handler Implementation Pattern

Follow the existing `networkHandlers.ts` factory pattern:

```typescript
// In src/electron/handlers/migrated/networkHandlers.ts
import { z } from 'zod';

const decryptCardSchema = z.object({
  encrypted_card: z.string(), // Base64-encoded ciphertext
  ephemeral_public_key: z.string(), // Base64-encoded X25519 ephemeral public key
});

// Handler: 'network:decrypt-card'
// 1. Validate input with Zod
// 2. Get keyId from SettingsService
// 3. Retrieve private key from SecureStorageService
// 4. Decode base64 inputs to Uint8Array
// 5. Call E2EEncryptionService.decryptCard()
// 6. Parse JSON, validate, strip email/phone
// 7. Transform snake_case → camelCase
// 8. Return ServiceResult<DecryptedIntroductionCard>
```

### Component Structure

```
src/renderer/src/components/network/
├── IntroductionCardView.tsx    # Single card display
├── IntroductionCardList.tsx    # List container with loading/empty states
└── IntroductionCardSkeleton.tsx  # Loading skeleton (optional, can inline)

src/renderer/src/hooks/network/
└── useIntroductionCards.ts     # Hook wrapping Convex subscription + IPC decryption
```

### Accessibility Checklist

- `IntroductionCardView`: `<article>` wrapper with `aria-label` describing the card (e.g., "Introduction card for Jane Smith")
- Name rendered as `<h3>` for heading hierarchy
- Field list uses `<dl>`, `<dt>`, `<dd>` for semantic key-value pairs
- LinkedIn URL link has descriptive text (not just the URL)
- Introduction badge uses `Badge` with adequate contrast
- Guidance text at bottom is visually prominent (not just color-differentiated)
- Loading skeleton has `aria-busy="true"` and `aria-label="Loading introductions"`
- Empty state is not announced as an error

### Performance Considerations

- **Memoize decrypted cards**: Use `useMemo` or a `Map` keyed by card `_id` to avoid re-decrypting on every Convex subscription update
- **Debounce batch decryption**: If multiple cards arrive at once (e.g., first load), batch IPC calls rather than firing N individual calls simultaneously
- **`useCallback`** on the decrypt handler passed to the hook
- Cards list is unlikely to be large (tens, not thousands) — virtual scrolling not needed

### Testing Approach

**Test file locations:**

- `tests/unit/handlers/networkDecryptCard.test.ts` — IPC handler tests
- `tests/unit/components/network/IntroductionCardView.test.tsx` — component tests
- `tests/unit/components/network/IntroductionCardList.test.tsx` — list container tests
- `tests/unit/hooks/network/useIntroductionCards.test.ts` — hook tests

**Mock strategy for IPC handler tests:**

```typescript
const mockSettingsService = { getSetting: vi.fn() };
const mockSecureStorageService = { retrieve: vi.fn() };
const mockE2EEncryptionService = { decryptCard: vi.fn() };

// Happy path: chain all mocks to return valid data
// Error paths: each mock returns error to test graceful handling
```

**Mock strategy for component tests:**

```typescript
// Mock the useIntroductionCards hook
vi.mock('../../hooks/network/useIntroductionCards', () => ({
  useIntroductionCards: vi.fn(),
}));

// Provide test data with only allowed fields — verify no email/phone renders
const mockCard: DecryptedIntroductionCard = {
  id: 'card-1',
  requestId: 'req-1',
  name: 'Jane Smith',
  company: 'Acme Corp',
  receivedAt: '2026-03-24T12:00:00Z',
};
```

**Negative test — verify email/phone never rendered:**

```typescript
it('does not render email or phone even if present in data', () => {
  const cardWithForbiddenFields = {
    ...mockCard,
    email: 'jane@example.com',  // Should not appear
    phone: '+1234567890',       // Should not appear
  };
  render(<IntroductionCardView card={cardWithForbiddenFields} />);
  expect(screen.queryByText('jane@example.com')).not.toBeInTheDocument();
  expect(screen.queryByText('+1234567890')).not.toBeInTheDocument();
});
```

### Project Structure Notes

| File                                                           | Action        | Notes                                                                          |
| -------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------ |
| `convex/introductions.ts`                                      | Create/Modify | Add `getMyIntroductions` query (may already exist from Story 19.1 schema work) |
| `src/services/kg/network/types.ts`                             | Modify        | Add `DecryptedIntroductionCard` interface and Zod schemas                      |
| `src/electron/handlers/migrated/networkHandlers.ts`            | Modify        | Add `network:decrypt-card` channel handler                                     |
| `src/renderer/src/hooks/network/useIntroductionCards.ts`       | Create        | Convex subscription + IPC decryption hook                                      |
| `src/renderer/src/components/network/IntroductionCardView.tsx` | Create        | Single card display component                                                  |
| `src/renderer/src/components/network/IntroductionCardList.tsx` | Create        | List container with loading/empty states                                       |
| `src/renderer/src/i18n/locales/en.json`                        | Modify        | Add `network.introductions.*` keys                                             |
| `src/renderer/src/i18n/locales/fr.json`                        | Modify        | Add `network.introductions.*` keys                                             |
| `tests/unit/handlers/networkDecryptCard.test.ts`               | Create        | IPC handler unit tests                                                         |
| `tests/unit/components/network/IntroductionCardView.test.tsx`  | Create        | Component tests                                                                |
| `tests/unit/components/network/IntroductionCardList.test.tsx`  | Create        | List container tests                                                           |
| `tests/unit/hooks/network/useIntroductionCards.test.ts`        | Create        | Hook tests                                                                     |

**Do NOT modify:**

- `src/services/kg/network/E2EEncryptionService.ts` — already complete from Story 19.2
- `src/services/kg/network/NetworkService.ts` — join/leave logic, not relevant here
- Any existing 7 core services, repositories, or migrations (NFR7)

### Dependencies (from prior stories)

| Dependency                              | Story     | What it provides                                                                   |
| --------------------------------------- | --------- | ---------------------------------------------------------------------------------- |
| `introduction_cards` Convex table       | 19.1      | Schema with `encrypted_card`, `ephemeral_public_key`, `request_id`, `requester_id` |
| `E2EEncryptionService.decryptCard()`    | 19.2      | X25519 + HKDF-SHA256 + AES-256-GCM decryption                                      |
| `network.key_id` Setting entity         | 19.3      | Local reference to the user's Keychain-stored private key                          |
| `SecureStorageService.retrieve(keyId)`  | 19.2/19.3 | Retrieves private key from OS Keychain                                             |
| Encrypted card uploaded by intermediary | 21.3      | The actual encrypted payload this story decrypts                                   |
| `SharedContactCardConfig` type          | 19.5      | Defines which fields can appear on a card                                          |

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.5] — Story acceptance criteria from epic breakdown
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#FR14] — Receive and decrypt introduction card requirement
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#FR22] — N+2 cards show only configured fields
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#NFR2] — E2E encryption specification
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#NFR9] — Strict N+2 boundary
- [Source: _bmad-output/implementation-artifacts/19-1-convex-project-setup-and-clerk-authentication.md] — Convex schema, INetworkBackend interface
- [Source: _bmad-output/implementation-artifacts/19-2-e2e-encryption-service-and-key-management.md] — E2EEncryptionService API and crypto details
- [Source: _bmad-output/implementation-artifacts/19-3-join-the-personalflow-network.md] — NetworkService, network.key_id Setting entity
- [Source: _bmad-output/implementation-artifacts/19-5-configure-shared-contact-card.md] — SharedContactCardConfig type, field definitions
- [Source: CLAUDE.md#Naming Conventions] — snake_case backend, camelCase frontend
- [Source: CLAUDE.md#i18n] — All user-facing strings use useTranslation()
- [Source: CLAUDE.md#Accessibility] — DialogDescription, aria-label, semantic HTML requirements

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
