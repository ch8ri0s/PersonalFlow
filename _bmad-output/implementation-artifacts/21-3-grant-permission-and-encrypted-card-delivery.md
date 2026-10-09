# Story 21.3: Grant Permission & Encrypted Card Delivery

Status: ready-for-dev

## Story

As an N+1 intermediary,
I want to grant a permission request by building and encrypting my contact's shared card for the requester,
So that the introduction is delivered securely with end-to-end encryption.

## Acceptance Criteria

1. **Given** the intermediary reviews a pending permission request **When** they click "Grant" / "Approve" **Then** the intermediary's client builds a SharedContactCard for the N+2 contact using the intermediary's configured card fields (FR12) **And** the card includes only the configured fields: name (always), company (default on), optionally job title, city, LinkedIn URL — never email or phone (FR22)

2. **Given** the shared card is built **When** the grant flow continues **Then** the client retrieves the requester's public key from Convex **And** encrypts the card using E2EEncryptionService: X25519 + HKDF-SHA256 + AES-256-GCM with an ephemeral key pair for forward secrecy (NFR2) **And** uploads the encrypted card payload to Convex via `INetworkBackend.grantPermission()` (FR12)

3. **Given** the encrypted card is uploaded **When** the Convex mutation completes **Then** the permission request status is updated to "granted" **And** the encrypted card is stored in the `introduction_cards` table **And** the requester's reactive subscription fires with the new card

4. **Given** the grant operation **When** it returns **Then** the `network:grant` IPC handler returns a ServiceResult confirming success **And** the permission request is removed from the intermediary's pending list

## Tasks / Subtasks

- [ ] Task 1: SharedContactCard builder service (AC: #1)
  - [ ] 1.1: Create `SharedContactCardBuilder` in `src/services/kg/network/SharedContactCardBuilder.ts` — takes a local entity ID and a `SharedContactCardConfig`, returns a `SharedContactCard` object
  - [ ] 1.2: Read N+2 contact attributes from local KG via `EntityService.getEntity(entity_id)` — extract `first_name`, `last_name`, `company`, `job_title`, `city`, `linkedin_url`
  - [ ] 1.3: Apply field config filter — `name` always included, `company` included by default, optional fields (`job_title`, `city`, `linkedin_url`) per config
  - [ ] 1.4: Hard-block `email` and `phone` fields — NEVER include regardless of config (FR22 enforcement). Throw if config somehow includes them
  - [ ] 1.5: Return `SharedContactCard` as a plain object ready for JSON serialization

- [ ] Task 2: NetworkService.grantPermission orchestration (AC: #1, #2, #3, #4)
  - [ ] 2.1: Add `grantPermission(request_id: string)` method to `NetworkService` (`src/services/kg/NetworkService.ts`)
  - [ ] 2.2: Load the pending permission request by `request_id` from Convex to get `requester_user_id` and `target_entity_network_id`
  - [ ] 2.3: Resolve `target_entity_network_id` to a local Contact entity via `network_match` observation (Story 20.3 pattern)
  - [ ] 2.4: Load intermediary's shared card config from `network.shared_card` setting entity (Story 19.5)
  - [ ] 2.5: Build SharedContactCard via `SharedContactCardBuilder` using local entity + config
  - [ ] 2.6: Serialize card to JSON string
  - [ ] 2.7: Retrieve requester's public key from Convex `users` table via `INetworkBackend.getUserPublicKey(requester_user_id)`
  - [ ] 2.8: Encrypt JSON payload via `E2EEncryptionService.encryptCard(requester_public_key, card_json)` — returns `{ ciphertext, ephemeral_public_key, nonce }`
  - [ ] 2.9: Call `INetworkBackend.grantPermission(request_id, encrypted_card, ephemeral_public_key)` to upload to Convex
  - [ ] 2.10: Return `ServiceResult<GrantPermissionResult>` with `{ request_id, status: 'granted' }`

- [ ] Task 3: IPC handler `network:grant` (AC: #4)
  - [ ] 3.1: Add `network:grant` handler to `src/electron/handlers/migrated/networkHandlers.ts` using factory pattern
  - [ ] 3.2: Create Zod schema `GrantPermissionRequestSchema = z.object({ request_id: z.string().uuid() })`
  - [ ] 3.3: Handler delegates to `services.networkService.grantPermission(params.request_id)`
  - [ ] 3.4: Verify `network:` channel prefix is in allowed channels in `src/electron/handlers/securityConfig.ts` (should already exist from earlier network stories)

- [ ] Task 4: Grant confirmation dialog (AC: #1)
  - [ ] 4.1: Create `GrantConfirmationDialog` in `src/renderer/src/components/network/GrantConfirmationDialog.tsx`
  - [ ] 4.2: Dialog shows: N+2 contact name, which fields will be shared (from card config), requester identity
  - [ ] 4.3: Include `DialogDescription` with `sr-only` class for accessibility
  - [ ] 4.4: "Confirm Grant" and "Cancel" buttons with accessible labels
  - [ ] 4.5: On confirm, call `window.kg.invoke('network:grant', { requestId })` (camelCase in renderer)
  - [ ] 4.6: Show loading state during encryption + upload, success toast on completion, error toast on failure

- [ ] Task 5: Wire "Grant" button in pending requests UI (AC: #1, #4)
  - [ ] 5.1: In the pending requests list component (from Story 21.2), wire the existing "Grant" button to open `GrantConfirmationDialog`
  - [ ] 5.2: On successful grant, remove the request from the pending list (optimistic UI update or refetch)
  - [ ] 5.3: Disable button and show spinner while grant is in progress

- [ ] Task 6: Add i18n keys (AC: all)
  - [ ] 6.1: Add keys to `src/renderer/src/i18n/locales/en.json` under `network.grant.*`
  - [ ] 6.2: Add corresponding keys to `src/renderer/src/i18n/locales/fr.json`
  - [ ] 6.3: Add all new i18n keys to `tests/setup/vitest.setup.ts` resources

- [ ] Task 7: Unit and integration tests (AC: all)
  - [ ] 7.1: `SharedContactCardBuilder` tests — correct field inclusion, FR22 email/phone exclusion enforcement
  - [ ] 7.2: `NetworkService.grantPermission` tests — mock E2EEncryptionService, INetworkBackend, EntityService; verify orchestration flow
  - [ ] 7.3: `NetworkService.grantPermission` tests — verify email and phone are NEVER present in the plaintext card passed to encryption
  - [ ] 7.4: `network:grant` IPC handler tests — validates request_id, delegates to service, returns ServiceResult
  - [ ] 7.5: `GrantConfirmationDialog` tests — renders field list, accessible labels, confirm/cancel behavior
  - [ ] 7.6: Integration test — end-to-end grant flow with mocked Convex backend, verify encrypted payload structure

- [ ] Task 8: Verify build passes (AC: all)
  - [ ] 8.1: `npm run typecheck` passes with zero errors
  - [ ] 8.2: `npm run lint` passes with zero warnings
  - [ ] 8.3: `npm run test:unit` passes

## Dev Notes

### Card Building Logic

The intermediary builds the N+2 contact's SharedContactCard from their **local** Knowledge Graph. The N+2 contact exists as a local Contact entity because the intermediary added them (they are a direct connection of the intermediary).

**Field resolution chain:**

1. Load local Contact entity by ID (resolved from `network_match` observation)
2. Read entity attributes: `first_name`, `last_name`, `company`, `job_title`, `city`, `linkedin_url`
3. Load intermediary's `SharedContactCardConfig` from `network.shared_card` setting (Story 19.5)
4. Apply config to filter fields:
   - `name` (`first_name` + `last_name`): **always included** — cannot be disabled
   - `company`: included by default (config `include_company: true`)
   - `job_title`: optional (config `include_job_title`)
   - `city`: optional (config `include_city`)
   - `linkedin_url`: optional (config `include_linkedin_url`)
5. **Hard block**: `email` and `phone` are NEVER included (FR22). The builder must explicitly strip/ignore these fields regardless of any config value.

```typescript
// SharedContactCard structure (snake_case — backend)
interface SharedContactCard {
  first_name: string;
  last_name: string;
  company?: string;
  job_title?: string;
  city?: string;
  linkedin_url?: string;
}

// FORBIDDEN fields — enforced at build time
const FORBIDDEN_FIELDS = [
  'email',
  'phone',
  'mobile',
  'home_phone',
  'work_phone',
] as const;
```

### Encryption Flow

```
1. Build SharedContactCard (plaintext)
2. JSON.stringify(card) → plaintext_json
3. Fetch requester public key from Convex users table
4. E2EEncryptionService.encryptCard(requester_public_key, plaintext_json)
   → { ciphertext: Uint8Array, ephemeral_public_key: Uint8Array, nonce: Uint8Array }
5. INetworkBackend.grantPermission(request_id, { ciphertext, ephemeral_public_key, nonce })
6. Convex mutation:
   - UPDATE permission_requests SET status = 'granted' WHERE id = request_id
   - INSERT INTO introduction_cards (request_id, ciphertext, ephemeral_public_key, nonce, ...)
   - Requester's reactive subscription fires
```

**Forward secrecy**: `E2EEncryptionService` generates an ephemeral X25519 key pair per encryption call. The ephemeral private key is discarded after deriving the shared secret. Only the ephemeral public key is stored alongside the ciphertext so the recipient can derive the same shared secret using their private key.

**Key derivation**: X25519 DH → HKDF-SHA256 → AES-256-GCM key. The nonce is randomly generated per encryption.

### Naming Conventions

**Backend (services, handlers, DB):** `snake_case`

- `request_id`, `ephemeral_public_key`, `shared_card`, `first_name`, `linkedin_url`
- `grantPermission(request_id)`, `SharedContactCardBuilder`, `SharedContactCard`

**Frontend (React components, hooks):** `camelCase`

- `requestId`, `ephemeralPublicKey`, `firstName`, `linkedinUrl`
- `handleGrant()`, `isGranting`, `grantConfirmationOpen`

**IPC channels:** `network:grant`

### i18n Keys to Add

```json
{
  "network": {
    "grant": {
      "confirmTitle": "Grant Introduction",
      "confirmDescription": "You are about to share contact information with the requester. This action cannot be undone.",
      "confirmButton": "Confirm & Share",
      "cancelButton": "Cancel",
      "fieldsToShare": "Fields that will be shared:",
      "fieldName": "Name",
      "fieldCompany": "Company",
      "fieldJobTitle": "Job Title",
      "fieldCity": "City",
      "fieldLinkedin": "LinkedIn URL",
      "neverShared": "Email and phone are never shared.",
      "grantingInProgress": "Encrypting and sharing...",
      "grantSuccess": "Introduction granted successfully.",
      "grantError": "Failed to grant introduction. Please try again.",
      "requesterLabel": "Requested by:",
      "contactLabel": "Contact to introduce:"
    }
  }
}
```

### Existing Code to Reuse

| Component/Service             | Path                                                | Purpose                                                |
| ----------------------------- | --------------------------------------------------- | ------------------------------------------------------ |
| `INetworkBackend`             | `src/services/kg/network/INetworkBackend.ts`        | `grantPermission()`, `getUserPublicKey()` (Story 19.1) |
| `E2EEncryptionService`        | `src/services/kg/network/E2EEncryptionService.ts`   | `encryptCard()` (Story 19.2)                           |
| `NetworkService`              | `src/services/kg/NetworkService.ts`                 | Add `grantPermission()` method here                    |
| `EntityService`               | `src/services/kg/EntityServiceFacade.ts`            | `getEntity()` to read local Contact                    |
| `SettingsService`             | `src/services/kg/SettingsService.ts`                | Read `network.shared_card` config (Story 19.5)         |
| `networkHandlers.ts`          | `src/electron/handlers/migrated/networkHandlers.ts` | Add `network:grant` handler                            |
| `Dialog`, `DialogDescription` | `src/renderer/src/ui/Dialog.tsx`                    | Confirmation dialog                                    |
| `Button`                      | `src/renderer/src/ui/Button.tsx`                    | Grant/Cancel buttons                                   |
| Pending requests UI           | (from Story 21.2)                                   | Wire "Grant" button                                    |

### Files to Create

| File                                                                      | Purpose                             |
| ------------------------------------------------------------------------- | ----------------------------------- |
| `src/services/kg/network/SharedContactCardBuilder.ts`                     | Card builder with FR22 enforcement  |
| `src/renderer/src/components/network/GrantConfirmationDialog.tsx`         | Confirmation dialog before granting |
| `tests/unit/services/network/SharedContactCardBuilder.test.ts`            | Card builder unit tests             |
| `tests/unit/services/NetworkService.grantPermission.test.ts`              | Orchestration tests                 |
| `tests/unit/handlers/networkGrantHandler.test.ts`                         | IPC handler tests                   |
| `tests/unit/renderer/components/network/GrantConfirmationDialog.test.tsx` | Dialog component tests              |

### Files to Modify

| File                                                | Change                                          |
| --------------------------------------------------- | ----------------------------------------------- |
| `src/services/kg/NetworkService.ts`                 | Add `grantPermission(request_id)` method        |
| `src/electron/handlers/migrated/networkHandlers.ts` | Add `network:grant` factory-pattern handler     |
| `src/electron/handlers/securityConfig.ts`           | Verify `network:` prefix in allowed channels    |
| `src/renderer/src/i18n/locales/en.json`             | Add `network.grant.*` keys                      |
| `src/renderer/src/i18n/locales/fr.json`             | Add French translations for `network.grant.*`   |
| `tests/setup/vitest.setup.ts`                       | Add new i18n keys to mock resources             |
| Pending requests component (Story 21.2)             | Wire "Grant" button to open confirmation dialog |

### DO NOT

- Do NOT include email or phone in SharedContactCard under ANY circumstance (FR22)
- Do NOT bypass the confirmation dialog — always confirm before granting
- Do NOT store the plaintext card anywhere — only the encrypted payload goes to Convex
- Do NOT reuse encryption keys across grants — E2EEncryptionService generates ephemeral keys per call (NFR2)
- Do NOT call `INetworkBackend.grantPermission()` directly from the renderer — always go through the IPC handler and NetworkService
- Do NOT use `crypto.randomUUID()` in renderer — use `globalThis.crypto.randomUUID()`
- Do NOT use array indices as React keys
- Do NOT hardcode any user-facing strings — use `useTranslation()` for all text

### Testing Approach

- **SharedContactCardBuilder**: Test with various configs, verify correct field inclusion/exclusion. Critical: test that email/phone fields are stripped even if present on the entity and even if a malformed config requests them
- **NetworkService.grantPermission**: Mock `E2EEncryptionService`, `INetworkBackend`, `EntityService`, `SettingsService`. Verify the plaintext JSON passed to `encryptCard()` never contains email/phone. Verify correct orchestration order
- **IPC handler**: Mock `NetworkService`, verify Zod validation rejects missing/invalid `request_id`, verify ServiceResult shape
- **GrantConfirmationDialog**: Render with mock data, verify field list matches config, verify accessible labels, verify confirm triggers IPC call, verify cancel closes dialog
- Use `vi.mock` for all service dependencies — no real Convex or encryption in unit tests

### Security Considerations

- FR22 is a **hard security requirement**: email and phone must never leak through the card. The `SharedContactCardBuilder` must enforce this with an explicit blocklist, not just an allowlist. Both defense layers:
  1. Only include fields that are in the allowlist AND enabled in config
  2. Explicitly reject/strip any FORBIDDEN_FIELDS even if they somehow pass the allowlist
- The ephemeral private key generated by `E2EEncryptionService` must never be persisted or logged
- The plaintext card should not be logged at any log level — only log the `request_id` and success/failure

### Dependencies (Already Implemented)

- **Story 19.1**: `INetworkBackend.grantPermission()`, Convex `introduction_cards` table, `permission_requests` table
- **Story 19.2**: `E2EEncryptionService.encryptCard()` with X25519 + HKDF-SHA256 + AES-256-GCM
- **Story 19.5**: `network.shared_card` setting entity with `SharedContactCardConfig`
- **Story 20.3**: `network_match` observation linking network IDs to local Contact entities
- **Story 21.2**: Pending requests UI with "Grant" button placeholder

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.3]
- [Source: src/services/kg/network/INetworkBackend.ts] — Backend interface with grantPermission()
- [Source: src/services/kg/network/E2EEncryptionService.ts] — Encryption service (Story 19.2)
- [Source: src/services/kg/NetworkService.ts] — Network service to extend
- [Source: src/electron/handlers/migrated/networkHandlers.ts] — Handler file to extend
- [Source: src/services/kg/SettingsService.ts] — SharedContactCardConfig access
- [Source: src/electron/handlers/migrated/settingsHandlers.ts] — Factory-pattern handler reference

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
