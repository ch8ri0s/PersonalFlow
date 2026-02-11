# Story 6.2: View Encryption Status

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see whether my data is encrypted,
so that I can verify my data is secure.

## Acceptance Criteria

**AC1: Display Encryption Status**
- **Given** I am in the privacy/security settings
- **When** I look for encryption information
- **Then** I see the encryption status (encrypted/not encrypted)
- **And** I see the encryption method used (e.g., AES-256)

**AC2: Visual Indicator for Encrypted Database**
- **Given** the database is encrypted
- **When** I view encryption status
- **Then** I see a green checkmark or "Encrypted" indicator
- **And** I see when encryption was enabled

**AC3: Warning for Unencrypted Database**
- **Given** the database is not encrypted
- **When** I view encryption status
- **Then** I see a warning indicator
- **And** I see an option to enable encryption

## Tasks / Subtasks

- [ ] Task 1: Backend - Detect encryption status from database (AC: #1)
  - [ ] 1.1: Add `getEncryptionStatus()` method to SettingsService
  - [ ] 1.2: Query SQLite PRAGMA cipher_version to detect encryption
  - [ ] 1.3: Return encryption method (AES-256 for better-sqlite3-multiple-ciphers)
  - [ ] 1.4: Return encryption_enabled_date if available from settings entity
  - [ ] 1.5: Add IPC handler `settings:get-encryption-status`

- [ ] Task 2: Frontend - Create Encryption Status UI Component (AC: #1, #2, #3)
  - [ ] 2.1: Create `EncryptionStatus.tsx` component in `src/renderer/src/components/settings/`
  - [ ] 2.2: Display encryption status with icon (Shield icon from lucide-react)
  - [ ] 2.3: Show green badge for encrypted, yellow/red badge for unencrypted
  - [ ] 2.4: Display encryption method (e.g., "AES-256 via SQLCipher")
  - [ ] 2.5: Show "Enabled on [date]" timestamp if encrypted
  - [ ] 2.6: Show warning message if not encrypted with "Enable Encryption" button

- [ ] Task 3: Backend - Enable encryption functionality (AC: #3)
  - [ ] 3.1: Add `enableEncryption()` method to SettingsService
  - [ ] 3.2: Generate secure encryption key using crypto.randomBytes(32)
  - [ ] 3.3: Store encryption key in macOS Keychain using keytar
  - [ ] 3.4: Apply encryption to existing database (requires database backup and re-encryption)
  - [ ] 3.5: Add IPC handler `settings:enable-encryption`
  - [ ] 3.6: Record encryption_enabled_date in settings entity

- [ ] Task 4: Integration - Connect UI to backend (AC: All)
  - [ ] 4.1: Create `useEncryption` hook in `src/renderer/src/hooks/`
  - [ ] 4.2: Fetch encryption status on component mount
  - [ ] 4.3: Implement "Enable Encryption" button handler with confirmation dialog
  - [ ] 4.4: Add loading states during encryption process
  - [ ] 4.5: Show success/error toast after encryption attempt

- [ ] Task 5: Testing (AC: All)
  - [ ] 5.1: Unit test SettingsService.getEncryptionStatus() for encrypted DB
  - [ ] 5.2: Unit test SettingsService.getEncryptionStatus() for unencrypted DB
  - [ ] 5.3: Unit test SettingsService.enableEncryption() key generation
  - [ ] 5.4: Component test EncryptionStatus.tsx with encrypted state
  - [ ] 5.5: Component test EncryptionStatus.tsx with unencrypted state
  - [ ] 5.6: Integration test full encryption enablement flow

## Dev Notes

### Architecture Patterns

**PersonalFlow Database Encryption:**
- Uses `better-sqlite3-multiple-ciphers` package for SQLCipher support
- Encryption is at-rest only (database file is encrypted on disk)
- Encryption keys stored in OS keychain via `keytar` package
- Database location: `app.getPath('userData')/personalflow.db`

**Critical Security Requirements:**
- NEVER log encryption keys or key material
- NEVER store encryption keys in plain text files or environment variables
- ALWAYS use OS native credential store (macOS Keychain, Windows Credential Manager)
- Encryption key must be 256-bit (32 bytes) random data

**Detecting Encryption:**
```typescript
// Backend: src/services/kg/SettingsService.ts
async getEncryptionStatus(): Promise<EncryptionStatus> {
  try {
    // Query SQLCipher PRAGMA to check if encryption is active
    const result = db.prepare('PRAGMA cipher_version').get();
    
    if (result) {
      return {
        is_encrypted: true,
        encryption_method: 'AES-256 (SQLCipher)',
        cipher_version: result.cipher_version,
        enabled_date: await this.getEncryptionEnabledDate()
      };
    }
  } catch (error) {
    // If PRAGMA fails, database is not encrypted
    return {
      is_encrypted: false,
      encryption_method: null,
      enabled_date: null
    };
  }
}
```

**Naming Conventions:**
- Backend: `is_encrypted`, `encryption_method`, `enabled_date` (snake_case)
- Frontend: `isEncrypted`, `encryptionMethod`, `enabledDate` (camelCase)
- IPC transformation happens at handler boundary

### Encryption Enablement Flow

**⚠️ CRITICAL: Enabling encryption on existing database is complex:**

1. **Backup existing database** to safe location
2. **Create new encrypted database** with same schema
3. **Copy all data** from old DB to new encrypted DB
4. **Verify data integrity** after copy
5. **Replace old DB** with new encrypted DB
6. **Delete backup** after user confirms everything works

**Implementation Note:**
- Story 6.3 (Secure Local Storage) may already implement encryption by default
- This story focuses on VIEWING status, not necessarily enabling from scratch
- Check if database is already encrypted during development
- If enabling encryption is too complex for this story, defer to separate story

**Recommended Approach for MVP:**
- Assume database is already encrypted (handled by Story 6.3)
- This story focuses on displaying the status
- "Enable Encryption" button can show "Coming soon" or link to documentation

### UI/UX Requirements

**Location in Settings:**
- Add to Settings → Privacy & Security section
- Place immediately after "Data Storage Location" (Story 6.1)
- Heading: "Database Encryption"

**Visual Design:**
- Shield icon with checkmark (encrypted) or warning icon (not encrypted)
- Green badge: "Encrypted" with AES-256 label
- Yellow/Red badge: "Not Encrypted" with warning
- Enabled date: "Encryption enabled on January 15, 2026"
- Tooltip explaining what encryption protects (data at rest)

**Encrypted State UI:**
```
🛡️ Database Encryption
✅ Encrypted
Method: AES-256 (SQLCipher)
Enabled: January 15, 2026

ℹ️ Your database is encrypted at rest. The encryption key is securely stored in your system keychain.
```

**Unencrypted State UI:**
```
⚠️ Database Encryption
❌ Not Encrypted

Your database is not encrypted. Consider enabling encryption to protect your data.

[Enable Encryption] (button - may be disabled with "Coming in Story 6.3" tooltip)
```

### Privacy & Security Considerations

**This story builds user trust through transparency:**
- Users can verify their data is encrypted
- Clear explanation of what encryption protects (at-rest, not in-transit)
- No false sense of security (be honest about what's encrypted and what isn't)

**Key Storage Security (NFR-S2):**
- Encryption keys MUST be stored in OS native credential store
- macOS: Keychain Access (via keytar)
- Windows: Windows Credential Manager (via keytar)
- Linux: Secret Service API (via keytar)

**Reference Architecture Requirement:**
- NFR-S1: All data at rest encrypted using SQLite encryption (AES-256 or equivalent)
- NFR-S2: Encryption keys managed through OS native credential store

### Testing Standards

**Unit Tests Required (>80% coverage):**
- getEncryptionStatus() returns correct status for encrypted DB
- getEncryptionStatus() returns correct status for unencrypted DB
- IPC handlers properly transform snake_case ↔ camelCase
- Component renders correctly in both encrypted and unencrypted states

**Integration Tests:**
- Full flow from UI to service and back
- Encryption status updates when database state changes

**Manual Testing Checklist:**
- [ ] Verify encryption status shown matches actual database state
- [ ] Encrypted indicator shows correct method (AES-256)
- [ ] Enabled date is accurate
- [ ] Warning shown for unencrypted database
- [ ] Tooltip provides helpful context

### Project Structure Notes

**New Files to Create:**
```
src/renderer/src/components/settings/EncryptionStatus.tsx
src/renderer/src/hooks/useEncryption.ts
src/renderer/src/components/settings/EncryptionStatus.test.tsx
```

**Files to Modify:**
```
src/services/kg/SettingsService.ts (add getEncryptionStatus method)
src/electron/handlers/migrated/settingsHandlers.ts (add IPC handler)
src/renderer/src/pages/Settings.tsx (import and render EncryptionStatus)
```

**Dependencies:**
```typescript
// Already in package.json:
import Database from 'better-sqlite3-multiple-ciphers';
import keytar from 'keytar';

// UI components:
import { Shield, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Badge } from '@/ui/Badge';
```

### References

- [NFR-S1: All data at rest encrypted - _bmad-output/planning-artifacts/epics.md](../_bmad-output/planning-artifacts/epics.md)
- [NFR-S2: Encryption keys in OS credential store - _bmad-output/planning-artifacts/epics.md](../_bmad-output/planning-artifacts/epics.md)
- [Story 6.1: View Data Storage Location - 6-1-view-data-storage-location.md](6-1-view-data-storage-location.md)
- [Story 6.3: Secure Local Storage - TBD (will implement actual encryption)](TBD)
- [Epic 6: Privacy, Security & Data Sovereignty - _bmad-output/planning-artifacts/epics.md#Epic-6](_bmad-output/planning-artifacts/epics.md)

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.5 (claude-sonnet-4-5-20250929)

### Completion Notes List

- Story created with comprehensive encryption context
- Security requirements clearly documented
- Distinction made between viewing status vs enabling encryption
- Deferred complex encryption enablement to Story 6.3
- All architecture patterns and naming conventions documented

### File List

_To be filled during implementation_
