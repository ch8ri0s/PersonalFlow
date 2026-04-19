# Story 19.3: Join the PersonalFLOW Network

Status: draft

## Story

As a privacy-conscious professional,
I want to join the PersonalFLOW network by authenticating with Clerk,
So that my identity is established on the network with encryption keys and my contacts are discoverable (if I choose).

## Acceptance Criteria

1. **Given** the user is on the Settings/Profile page and has NOT joined the network **When** the user clicks "Join Network" **Then** a Clerk sign-in modal appears for email or phone verification (FR1)

2. **Given** Clerk authentication succeeds **When** the join flow continues **Then** the system generates an X25519 key pair, stores the private key in Keychain, and publishes the public key to Convex (FR2) **And** the system hashes all local contact email identifiers using SHA-256 with the current generation salt and publishes hashes to Convex (FR3) **And** phone number identifiers are NOT published individually to identifier_hashes (NFR5 — only added to bloom filter server-side)

3. **Given** the join flow completes **When** the UI refreshes **Then** Setting entities are created/updated in local KG: `network.enabled=true`, `network.clerk_id`, `network.key_id`, `network.shared_card` (FR18) **And** the Settings/Profile page shows the network as "Connected" with the user's Clerk identity

4. **Given** the join flow **When** any step fails (Clerk auth, key generation, hash publishing) **Then** the operation rolls back cleanly, no partial state is left on Convex or locally, and the user sees an actionable error message

5. **Given** the `network:join` IPC handler **When** invoked from the renderer **Then** it returns a ServiceResult following existing PersonalFLOW patterns

## Tasks / Subtasks

- [ ] Task 1: Create NetworkService extending BaseService (AC: #2, #4, #5)
  - [ ] 1.1: Create `src/services/kg/network/NetworkService.ts` extending BaseService
  - [ ] 1.2: Implement `joinNetwork(clerkId: string)` orchestrating the full join flow
  - [ ] 1.3: Add rollback logic: if any step fails, clean up Convex data and local key material
  - [ ] 1.4: Wrap in `ServiceResult<NetworkJoinResult>` return type

- [ ] Task 2: Implement join flow steps (AC: #2)
  - [ ] 2.1: After Clerk auth, call `E2EEncryptionService.generateKeyPair()`
  - [ ] 2.2: Store private key in Keychain via `E2EEncryptionService.storePrivateKey(keyId, privateKey)`
  - [ ] 2.3: Publish public key to Convex via `INetworkBackend.registerUser(clerkId, publicKey)`
  - [ ] 2.4: Fetch all local Contact entities' email addresses from EntityService
  - [ ] 2.5: Hash each email using `E2EEncryptionService.hashIdentifier(email, currentSalt)` — fetch salt from Convex first
  - [ ] 2.6: Publish hashes to Convex via `INetworkBackend.publishHashes(hashes, generation)` — emails only, NOT phones

- [ ] Task 3: Persist network metadata to local KG (AC: #3)
  - [ ] 3.1: Create/update Setting entity `network.enabled = 'true'` via SettingsService
  - [ ] 3.2: Create/update Setting entity `network.clerk_id = clerkId`
  - [ ] 3.3: Create/update Setting entity `network.key_id = keyId`
  - [ ] 3.4: Create/update Setting entity `network.shared_card = '{}'` (default empty card)

- [ ] Task 4: Create `network:join` IPC handler (AC: #5)
  - [ ] 4.1: Create `src/electron/handlers/migrated/networkHandlers.ts` with `network:join` channel
  - [ ] 4.2: Handler validates Clerk token from renderer, calls NetworkService.joinNetwork()
  - [ ] 4.3: Register handler in main process handler registration

- [ ] Task 5: Settings/Profile UI — "Join Network" button and connected state (AC: #1, #3)
  - [ ] 5.1: Add "Network" section to Settings/Profile page (or IntegrationsPanel if appropriate)
  - [ ] 5.2: Show "Join Network" button when `network.enabled !== 'true'`
  - [ ] 5.3: Trigger Clerk sign-in modal on button click (using `@clerk/clerk-react` `useSignIn` hook)
  - [ ] 5.4: After successful Clerk auth, invoke `network:join` IPC
  - [ ] 5.5: Show "Connected" badge + Clerk identity after successful join
  - [ ] 5.6: All UI strings use `useTranslation()` keys; add to `en.json` and `fr.json`

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit test: `NetworkService.joinNetwork()` happy path — verifies all steps called in order
  - [ ] 6.2: Unit test: rollback on key generation failure — no Convex data published
  - [ ] 6.3: Unit test: rollback on hash publishing failure — Convex user registration rolled back
  - [ ] 6.4: Unit test: phone identifiers excluded from published hashes
  - [ ] 6.5: Integration test: `network:join` IPC handler returns ServiceResult
  - [ ] 6.6: Component test: "Join Network" button triggers Clerk sign-in

## Dev Notes

### Join Flow Sequence

```
1. User clicks "Join Network" → Clerk sign-in modal
2. Clerk auth succeeds → renderer receives clerkId + JWT
3. Renderer invokes network:join IPC with clerkId + JWT
4. NetworkService.joinNetwork(clerkId):
   a. generateKeyPair() → { publicKey, privateKey, keyId }
   b. storePrivateKey(keyId, privateKey) → Keychain
   c. registerUser(clerkId, publicKey) → Convex
   d. fetchAllContactEmails() → EntityService
   e. fetchCurrentSalt() → Convex getBloomFilter (to get generation salt)
   f. hashAllEmails(emails, salt) → SHA-256 array
   g. publishHashes(hashes, generation) → Convex
   h. persistNetworkSettings(clerkId, keyId) → local KG
5. Return ServiceResult<{ clerk_id, key_id }>
```

### Rollback Strategy

- If step (c) fails: delete private key from Keychain
- If step (g) fails: call `INetworkBackend.unregisterUser()` to delete Convex user record, then delete private key
- If step (h) fails: call `INetworkBackend.unregisterUser()`, delete key

### NFR Compliance

- **NFR1**: Convex never receives plaintext emails — only SHA-256 hashes
- **NFR5**: Phone number hashes MUST NOT be in the `identifier_hashes` publish call
- **NFR8**: Private key stored via SecureStorageService only

### i18n Keys to Add

```json
"settings.network.joinButton": "Join Network",
"settings.network.connectedStatus": "Connected",
"settings.network.joinError": "Failed to join network. Please try again.",
"settings.network.clerkIdentity": "Signed in as {{email}}"
```

### References

- [epics-network-effect.md — Story 19.3] — Full acceptance criteria source
- [CLAUDE.md#Architecture] — IPC handler factory pattern and channel naming
- [CLAUDE.md#i18n] — Translation key requirements
- [src/services/kg/SettingsService.ts] — Pattern for setting entity creation
