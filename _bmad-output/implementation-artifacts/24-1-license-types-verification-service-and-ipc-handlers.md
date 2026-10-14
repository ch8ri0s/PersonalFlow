# Story 24.1: License Types, Verification Service & IPC Handlers

Status: ready-for-dev

## Story

As a developer,
I want a license verification backend that validates Ed25519-signed license files offline,
So that premium features can be securely gated without any network dependency.

## Acceptance Criteria

1. **Given** a valid `.lic` file with `BEGIN/END PERSONALFLOW LICENSE` delimiters **When** the LicenseService parses it **Then** it extracts the base64url payload and signature **And** decodes the payload to a `LicensePayload` containing `id`, `email`, `name`, `features`, `issued_at`, `version`

2. **Given** a `.lic` file with a valid Ed25519 signature **When** the LicenseService verifies it against the bundled public key **Then** verification succeeds in <50ms **And** the license payload is returned with the entitled features list

3. **Given** a `.lic` file with a tampered payload or forged signature **When** the LicenseService verifies it **Then** verification fails with a clear error code (`INVALID_SIGNATURE`)

4. **Given** a valid license whose `id` appears in the bundled `revoked_keys.json` **When** the LicenseService verifies it **Then** verification fails with error code `REVOKED`

5. **Given** a successfully verified license **When** the LicenseService stores it **Then** the license payload is encrypted and persisted via SecureConfigService **And** can be retrieved on subsequent app launches without re-verification

6. **Given** the LicenseService is initialized **When** `isFeatureUnlocked(feature)` is called **Then** it returns `true` if the stored license contains that feature in its entitlements list **And** returns `false` if no license is stored or the feature is not entitled

7. **Given** the LicenseService is constructed **When** a revocationListPath is provided **Then** it loads the revocation list from that path **And** in production, defaults to the bundled `revoked_keys.json` **And** in tests, uses `tests/fixtures/license/test-revoked-keys.json`

8. **Given** the IPC handlers are registered **When** the renderer calls `license:verify`, `license:status`, or `license:remove` **Then** each channel validates input via Zod schema and delegates to LicenseService **And** follows the factory-pattern handler convention

## Tasks / Subtasks

- [ ] Task 1: Types & Config (AC: 1, 6)
  - [ ] 1.1: Create `src/types/license.ts` — `LicensePayload`, `PremiumFeature` enum, `LicenseStatus`, `LicenseError` types
  - [ ] 1.2: Create `src/config/license.config.ts` — bundled Ed25519 public key (PEM), purchase URL template, `PremiumFeature` definitions with display names
  - [ ] 1.3: Create `src/assets/revoked_keys.json` — empty array `[]`
- [ ] Task 2: LicenseService (AC: 1-7)
  - [ ] 2.1: Create `src/services/kg/LicenseService.ts` with constructor accepting `SecureConfigService` + optional `revocationListPath`
  - [ ] 2.2: Implement `.lic` PEM-like parser — extract payload between `BEGIN/END PERSONALFLOW LICENSE` delimiters
  - [ ] 2.3: Implement Ed25519 verification via `jose` library (`jwtVerify` with EdDSA alg, `importSPKI` for public key)
  - [ ] 2.4: Implement revocation check against `revoked_keys.json` (match on `id` field)
  - [ ] 2.5: Implement `storeLicense()` — persist validated payload via `SecureConfigService` under key `license.payload`
  - [ ] 2.6: Implement `getLicenseStatus()` — return current stored license or `{ type: 'free' }`
  - [ ] 2.7: Implement `isFeatureUnlocked(feature: PremiumFeature)` — check stored license features array
  - [ ] 2.8: Implement `removeLicense()` — clear stored license from SecureConfigService
- [ ] Task 3: IPC Handlers (AC: 8)
  - [ ] 3.1: Create `src/electron/handlers/migrated/licenseHandlers.ts` — factory-pattern handlers for `license:verify`, `license:status`, `license:remove`
  - [ ] 3.2: Add Zod schemas in `src/electron/validation/schemas.ts` under `schemas.license`
  - [ ] 3.3: Register handlers in `src/electron/handlers/registerHandlers.ts`
  - [ ] 3.4: Add LicenseService to `src/electron/serviceManager.ts` and `src/types/serviceManager.ts`
  - [ ] 3.5: Add `license:*` to allowed channels in `src/electron/handlers/securityConfig.ts`
- [ ] Task 4: Test Fixtures (AC: 1-4, 7)
  - [ ] 4.1: Create `scripts/generate-test-license.ts` — generates Ed25519 keypair and signs test .lic files
  - [ ] 4.2: Generate and commit `tests/fixtures/license/test-private.pem`, `test-public.pem`
  - [ ] 4.3: Generate and commit `tests/fixtures/license/test-valid.lic`, `test-tampered.lic`, `test-revoked.lic`
  - [ ] 4.4: Create `tests/fixtures/license/test-revoked-keys.json` containing the revoked test key ID
- [ ] Task 5: Unit Tests (AC: 1-8)
  - [ ] 5.1: LicenseService tests — valid key parse, verify, store, retrieve, feature check
  - [ ] 5.2: LicenseService tests — invalid signature rejection, revoked key rejection, missing key
  - [ ] 5.3: LicenseService tests — <50ms verification benchmark
  - [ ] 5.4: IPC handler tests — each channel validates params and returns correct ServiceResult
  - [ ] 5.5: LicenseService tests — revocationListPath DI works (production default vs test path)
- [ ] Task 6: Install dependency
  - [ ] 6.1: `npm install jose` — EdDSA JWT library for Ed25519 verification

## Dev Notes

### Architecture Patterns (MUST follow)

- **Backend snake_case**: All service methods, DB fields, IPC params use `snake_case` — `license_payload`, `is_feature_unlocked`, `revoked_keys`
- **Frontend camelCase**: React hooks/components will use `camelCase` in Story 24.3 — this story stays backend-only
- **Factory-pattern IPC handlers**: Follow the exact pattern in `src/electron/handlers/migrated/` — register via `factory.register({ channel, schema, handler })` with Zod validation
- **ServiceResult pattern**: All service methods return `Promise<ServiceResult<T>>` with `{ success, data?, error? }`
- **SecureConfigService**: Already uses platform keystore (macOS Keychain, Windows Credential Manager). Use `setConfig(key, value)` / `getConfig(key)` for encrypted storage — see `src/services/kg/SecureConfigService.ts`

### .lic File Format

PEM-like with EdDSA JWT payload:

```
-----BEGIN PERSONALFLOW LICENSE-----
eyJhbGciOiJFZERTQSIsInR5cCI6IkpXVCJ9.eyJpZCI6InVu...
-----END PERSONALFLOW LICENSE-----
```

The content between delimiters is a standard EdDSA JWT (compact serialization). Use `jose` library's `jwtVerify()` with `importSPKI()` for the bundled public key.

### LicensePayload Structure

```typescript
interface LicensePayload {
  id: string; // Unique license ID (checked against revocation list)
  email: string; // Purchaser email
  name: string; // Purchaser name
  features: PremiumFeature[]; // Entitled features
  issued_at: number; // Unix timestamp
  version: number; // License format version (1 for v1, future-proofing)
}

enum PremiumFeature {
  APPLE_CONTACTS = 'apple_contacts',
  LINKEDIN = 'linkedin',
  GMAIL_FULL = 'gmail_full',
  EXTERNAL_LLM = 'external_llm',
}
```

### Jose Library Usage

```typescript
import { jwtVerify, importSPKI } from 'jose';

const publicKey = await importSPKI(PUBLIC_KEY_PEM, 'EdDSA');
const { payload } = await jwtVerify(token, publicKey, {
  algorithms: ['EdDSA'],
});
```

For test fixture generation (`scripts/generate-test-license.ts`):

```typescript
import { generateKeyPair, SignJWT, exportSPKI, exportPKCS8 } from 'jose';

const { publicKey, privateKey } = await generateKeyPair('EdDSA');
const jwt = await new SignJWT(payload)
  .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
  .sign(privateKey);
```

### Existing Code to Reuse

- **SecureConfigService** (`src/services/kg/SecureConfigService.ts`): Encrypted key-value storage via platform keystore. Use `setConfig('license.payload', JSON.stringify(payload))` and `getConfig('license.payload')`
- **Zod schema pattern** (`src/electron/validation/schemas.ts`): Follow existing `z.object({})` schemas, add under `license` namespace
- **Handler registration** (`src/electron/handlers/registerHandlers.ts`): Import and call `registerLicenseHandlers(factory, services)` alongside existing registrations
- **ServiceManager types** (`src/types/serviceManager.ts`): Add `licenseService: LicenseService | null` following existing pattern

### File Locations

| File                                                | Purpose                         |
| --------------------------------------------------- | ------------------------------- |
| `src/types/license.ts`                              | Type definitions                |
| `src/config/license.config.ts`                      | Public key, feature definitions |
| `src/assets/revoked_keys.json`                      | Empty revocation list           |
| `src/services/kg/LicenseService.ts`                 | Core verification service       |
| `src/electron/handlers/migrated/licenseHandlers.ts` | IPC handlers                    |
| `tests/fixtures/license/`                           | Test keypair and .lic files     |
| `scripts/generate-test-license.ts`                  | Test fixture generator          |

### Testing Approach

- Unit tests in `tests/unit/services/LicenseService.test.ts` — mock SecureConfigService, use test fixtures
- IPC handler tests in `tests/unit/handlers/licenseHandlers.test.ts` — mock LicenseService
- Test fixtures generated once via `scripts/generate-test-license.ts` and committed
- Performance test: verify Ed25519 check completes in <50ms (use `performance.now()`)
- Use `vi.mock` for SecureConfigService in unit tests; do NOT use real keystore

### Security Considerations

- **NEVER** bundle or commit the production private key — only the public key ships with the app
- Test private key (`tests/fixtures/license/test-private.pem`) is ONLY for generating test fixtures
- The `revoked_keys.json` file is checked synchronously during verification — keep it small
- JWT verification via `jose` is constant-time for Ed25519 — no timing attacks

### What This Story Does NOT Include

- No frontend UI (Story 24.2)
- No PremiumGate component (Story 24.3)
- No actual feature gating (Story 24.4)
- No data-aware previews (Story 24.5)
- No signing server (separate infrastructure spec)
- No preload bridge (Story 24.2 adds it)

### Project Structure Notes

- `src/services/kg/LicenseService.ts` follows the service pattern alongside `SettingsService.ts`, `UserService.ts`
- `src/config/license.config.ts` follows the config pattern (no existing `src/config/` dir — create it, or place in `src/services/kg/` if preferred)
- `src/assets/` exists for static bundled files

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-24-premium-feature-licensing.md#Epic 24] — Full epic requirements, FR75-FR90
- [Source: src/services/kg/SecureConfigService.ts] — Encrypted storage API
- [Source: src/electron/handlers/migrated/macContactHandlers.ts] — Factory-pattern handler example
- [Source: src/electron/validation/schemas.ts] — Zod schema conventions
- [Source: src/electron/handlers/registerHandlers.ts] — Handler registration pattern

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
