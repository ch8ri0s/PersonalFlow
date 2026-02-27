# US-103: Version Comparison Logic

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want the application to accurately compare my current version against the latest available release using full semantic versioning,
so that I receive correct update notifications that distinguish between major, minor, and patch changes, properly handle pre-release versions, and determine whether an update is mandatory or optional.

## Acceptance Criteria

1. Semantic version parsing handles `major.minor.patch` format (e.g., `0.2.0`, `1.0.0`, `2.3.1`)
2. Pre-release version suffixes are parsed and compared correctly (e.g., `1.0.0-alpha.1 < 1.0.0-beta.1 < 1.0.0-rc.1 < 1.0.0`)
3. Version strings with `v` prefix are normalized before comparison (e.g., `v1.0.0` treated as `1.0.0`)
4. Build metadata after `+` is ignored during comparison per SemVer spec (e.g., `1.0.0+build.123`)
5. Version jump classification correctly identifies update type:
   - Major update (e.g., `0.x.x` to `1.x.x`) -- flagged as potentially breaking
   - Minor update (e.g., `1.0.x` to `1.1.x`) -- flagged as feature update
   - Patch update (e.g., `1.0.0` to `1.0.1`) -- flagged as bug fix
6. Update urgency determination returns `mandatory` for major version jumps and `optional` for minor/patch
7. Downgrade detection prevents installation of older versions (replay attack protection)
8. Invalid version strings are handled gracefully with appropriate error logging
9. The centralized `VersionComparisonService` replaces all inline `isNewerVersion` implementations
10. All comparison results include structured metadata (`updateType`, `urgency`, `fromVersion`, `toVersion`)

## Tasks / Subtasks

- [ ] Task 1: Create `VersionComparisonService` (AC: #1, #2, #3, #4, #8)
  - [ ] 1.1 Create `src/services/update/VersionComparisonService.ts` with types and class
  - [ ] 1.2 Implement `parseVersion()` method using the `semver` library (already installed v7.7.4)
  - [ ] 1.3 Implement `compareVersions()` returning structured `VersionComparisonResult`
  - [ ] 1.4 Implement `isNewerVersion()` as a convenience wrapper
  - [ ] 1.5 Add input validation and error handling for malformed version strings
- [ ] Task 2: Implement version jump classification (AC: #5, #6)
  - [ ] 2.1 Implement `classifyUpdate()` method returning `major | minor | patch | prerelease`
  - [ ] 2.2 Implement `determineUrgency()` method returning `mandatory | recommended | optional`
  - [ ] 2.3 Handle edge case: `0.x.x` to `1.0.0` (first stable release) as mandatory
- [ ] Task 3: Implement downgrade detection (AC: #7)
  - [ ] 3.1 Implement `isDowngrade()` method
  - [ ] 3.2 Integrate with `SimpleVersionCheckService.checkForUpdates()` to reject downgrades
- [ ] Task 4: Replace inline comparison logic (AC: #9)
  - [ ] 4.1 Refactor `SimpleVersionCheckService.isNewerVersion()` to delegate to `VersionComparisonService`
  - [ ] 4.2 Refactor `AboutModal.tsx` `isNewerVersion()` to use IPC call or shared utility
  - [ ] 4.3 Remove duplicated comparison logic from both files
- [ ] Task 5: Structured comparison results (AC: #10)
  - [ ] 5.1 Define `VersionComparisonResult` interface with all metadata fields
  - [ ] 5.2 Update `VersionInfo` interface to include `updateType` and `urgency` fields
  - [ ] 5.3 Update IPC response from `version:check` to include classification metadata
- [ ] Task 6: Write comprehensive tests (AC: all)
  - [ ] 6.1 Unit tests for `VersionComparisonService` (see Testing Requirements below)
  - [ ] 6.2 Update existing `SimpleVersionCheckService.test.ts` for delegation pattern
  - [ ] 6.3 Edge case tests for pre-release, build metadata, and invalid inputs

## Dev Notes

### Existing Code to Refactor (DO NOT Reinvent)

There are currently **two duplicate inline implementations** of basic version comparison that must be consolidated:

1. **`src/services/update/SimpleVersionCheckService.ts`** lines 153-175: `isNewerVersion()` private method -- splits on `.`, compares numeric parts only, no pre-release support.

2. **`src/renderer/src/components/AboutModal.tsx`** lines 192-214: `isNewerVersion()` function -- nearly identical logic, strips `v` prefix, no pre-release support.

Both implementations share the same limitations:
- No pre-release version handling
- No build metadata handling
- No version classification (major/minor/patch)
- No urgency determination
- No downgrade protection

### Architecture Pattern

- **Backend service**: `VersionComparisonService` lives in `src/services/update/` alongside `SimpleVersionCheckService.ts`
- **Naming convention**: Backend uses `snake_case` for data fields, but TypeScript class/method names use camelCase per standard TS conventions
- **Service pattern**: Follow `BaseService` pattern if initialization is needed, otherwise a pure utility class (no DB, no async init) is acceptable since this is stateless logic
- **Frontend access**: The renderer (`AboutModal.tsx`) must NOT import backend services directly. Instead, the comparison result should come through the IPC response from `version:check` handler (already in `simpleUpdateHandlers.ts`)

### Library: `semver` v7.7.4 (Already Installed)

The `semver` package is already in `package.json` dependencies. Key functions to use:

```typescript
import semver from 'semver';

semver.valid('1.2.3');           // '1.2.3'
semver.valid('v1.2.3');          // '1.2.3' (strips v prefix)
semver.valid('invalid');         // null
semver.gt('1.1.0', '1.0.0');    // true
semver.lt('1.0.0-alpha', '1.0.0'); // true
semver.diff('1.0.0', '2.0.0'); // 'major'
semver.diff('1.0.0', '1.1.0'); // 'minor'
semver.diff('1.0.0', '1.0.1'); // 'patch'
semver.prerelease('1.0.0-alpha.1'); // ['alpha', 1]
semver.coerce('v1.2');          // SemVer object for '1.2.0'
```

Do NOT write custom semver parsing -- use the library.

### Key Interfaces

```typescript
// src/services/update/VersionComparisonService.ts

export type UpdateType = 'major' | 'minor' | 'patch' | 'prerelease';
export type UpdateUrgency = 'mandatory' | 'recommended' | 'optional';

export interface VersionComparisonResult {
  is_newer: boolean;
  is_downgrade: boolean;
  from_version: string;
  to_version: string;
  update_type: UpdateType | null;  // null if same version or downgrade
  urgency: UpdateUrgency | null;   // null if no update available
  is_prerelease: boolean;
  /** Raw semver.diff() output for detailed consumers */
  diff: string | null;
}
```

Note: The result interface uses `snake_case` since this is a backend service. The IPC handler or transformer should convert to `camelCase` before sending to the renderer.

### Urgency Rules

| Scenario | Urgency | Rationale |
|----------|---------|-----------|
| Major version jump (e.g., 0.x -> 1.x, 1.x -> 2.x) | `mandatory` | Potentially breaking changes, security updates |
| Minor version jump (e.g., 1.0 -> 1.1) | `recommended` | New features, non-breaking improvements |
| Patch version jump (e.g., 1.0.0 -> 1.0.1) | `optional` | Bug fixes, minor improvements |
| Pre-release to stable (e.g., 1.0.0-rc.1 -> 1.0.0) | `recommended` | Stability upgrade |
| Stable to pre-release (e.g., 1.0.0 -> 1.1.0-beta.1) | `optional` | Only for users on beta channel (US-115) |

### IPC Integration Points

The `version:check` handler in `src/electron/handlers/simpleUpdateHandlers.ts` currently returns raw `VersionInfo`. After this story, it should include classification:

```typescript
// Updated response shape (snake_case on backend, camelCase on frontend)
{
  success: true,
  data: {
    current: '0.2.0',
    latest: '1.0.0',
    updateAvailable: true,     // Already exists
    updateType: 'major',       // NEW
    urgency: 'mandatory',      // NEW
    isPrerelease: false,       // NEW
    releaseDate: '...',
    releaseNotes: '...',
    downloadUrl: '...',
    sha512: '...',
    verified: false
  }
}
```

### Project Structure Notes

- New file: `src/services/update/VersionComparisonService.ts`
- New test file: `tests/unit/services/update/VersionComparisonService.test.ts`
- Modified: `src/services/update/SimpleVersionCheckService.ts` (delegate to new service)
- Modified: `src/electron/handlers/simpleUpdateHandlers.ts` (include classification in response)
- Modified: `src/renderer/src/components/AboutModal.tsx` (remove inline `isNewerVersion`, use IPC response data)
- Alignment: Files follow existing `src/services/update/` directory structure

### References

- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 1]
- [Source: docs/02-epics/09-application-update-management/us-101-manual-version-check.md]
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md]
- [Source: docs/02-epics/09-application-update-management/security-verification.md#Downgrade Detection]
- [Source: src/services/update/SimpleVersionCheckService.ts#isNewerVersion]
- [Source: src/renderer/src/components/AboutModal.tsx#isNewerVersion]
- [Source: src/electron/handlers/simpleUpdateHandlers.ts]

## Testing Requirements

### Unit Tests (`tests/unit/services/update/VersionComparisonService.test.ts`)

**Core comparison tests:**
- `compareVersions('1.0.0', '2.0.0')` returns `is_newer: true, update_type: 'major'`
- `compareVersions('1.0.0', '1.1.0')` returns `is_newer: true, update_type: 'minor'`
- `compareVersions('1.0.0', '1.0.1')` returns `is_newer: true, update_type: 'patch'`
- `compareVersions('1.0.0', '1.0.0')` returns `is_newer: false`
- `compareVersions('2.0.0', '1.0.0')` returns `is_newer: false, is_downgrade: true`

**Pre-release tests:**
- `compareVersions('1.0.0-alpha.1', '1.0.0-alpha.2')` returns `is_newer: true`
- `compareVersions('1.0.0-alpha.1', '1.0.0-beta.1')` returns `is_newer: true`
- `compareVersions('1.0.0-rc.1', '1.0.0')` returns `is_newer: true, update_type: 'prerelease'`
- `compareVersions('1.0.0', '1.1.0-beta.1')` returns `is_newer: true, is_prerelease: true`

**Normalization tests:**
- `compareVersions('v1.0.0', '1.1.0')` handles `v` prefix
- `compareVersions('1.0.0+build.1', '1.0.0+build.2')` ignores build metadata (treats as equal)

**Urgency tests:**
- Major jump returns `urgency: 'mandatory'`
- Minor jump returns `urgency: 'recommended'`
- Patch jump returns `urgency: 'optional'`
- Pre-release to stable returns `urgency: 'recommended'`

**Error handling tests:**
- Invalid version string returns graceful error (not throw)
- Empty string returns graceful error
- `null` / `undefined` input returns graceful error
- Non-semver string like `"latest"` returns graceful error

**Edge case tests:**
- `compareVersions('0.2.0', '1.0.0')` -- current app version to first stable
- Two-part versions coerced: `compareVersions('1.0', '1.0.1')` via `semver.coerce()`
- Very large version numbers: `compareVersions('1.0.0', '999.999.999')`

### Updated Tests (`tests/unit/services/update/SimpleVersionCheckService.test.ts`)

- Existing version comparison tests still pass after delegation
- `checkForUpdates()` response includes `updateType` and `urgency` fields
- Downgrade scenario handled correctly (no update shown)

### Test Infrastructure Notes

- Mock `electron` and `electron-updater` as per existing test patterns (see `SimpleVersionCheckService.test.ts`)
- Mock `logger` with all methods: `info`, `warn`, `error`, `debug`
- `VersionComparisonService` is pure logic -- no electron mocks needed for its unit tests
- Use Vitest (`describe`, `it`, `expect`, `vi`) per project standard

## Security Considerations

- **Downgrade prevention**: `isDowngrade()` prevents replay attacks where an attacker serves an older, vulnerable version
- **No version data leakage**: Version comparison happens entirely locally; no version info sent externally beyond what `checkForUpdates()` already sends
- **Input sanitization**: All version strings validated through `semver.valid()` or `semver.coerce()` before use

## Privacy Considerations

- Version comparison is purely local computation -- no network calls
- No telemetry or analytics about version comparisons
- Consistent with PersonalFLOW's privacy-first architecture

## Definition of Done

- [ ] `VersionComparisonService` implemented with all comparison, classification, and urgency methods
- [ ] All inline `isNewerVersion` implementations replaced with centralized service
- [ ] Pre-release version comparison works correctly
- [ ] Downgrade detection implemented
- [ ] IPC response includes `updateType` and `urgency` fields
- [ ] Unit tests for `VersionComparisonService` cover all acceptance criteria (target: 20+ test cases)
- [ ] Existing `SimpleVersionCheckService` tests updated and passing
- [ ] TypeScript type checking passes (`npm run typecheck`)
- [ ] ESLint passes with `--max-warnings=0` (`npm run lint`)
- [ ] Documentation updated (this story file)

## Priority

**P1** - High (foundation for all update notification stories; blocks US-106, US-108, US-115)

## Estimated Effort

**3 Story Points**

## Dependencies

- `semver` v7.7.4 (already installed in package.json)
- `SimpleVersionCheckService` (exists, will be refactored)
- `simpleUpdateHandlers.ts` (exists, will be updated)

## Related User Stories

- **US-101**: Manual Version Check -- consumes comparison results to display update status
- **US-102**: Automatic Version Check on Launch -- will use comparison logic for background checks
- **US-106**: Update Available Modal -- uses `updateType` and `urgency` to customize UI presentation
- **US-108**: Update Reminder System -- uses urgency to determine reminder frequency
- **US-115**: Update Channel Selection -- pre-release comparison logic enables stable/beta channel switching

---

**Sprint**: Sprint 1
**Last Updated**: 2026-02-26

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
