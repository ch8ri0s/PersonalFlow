# Story 6.1: View Data Storage Location

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to see exactly where my data is stored,
so that I have confidence and control over my data location.

## Acceptance Criteria

**AC1: Display Database File Path**
- **Given** I am in the settings or privacy section
- **When** I look for data storage information
- **Then** I see the full file path to my database file
- **And** I see the database file size

**AC2: Open Folder in File Manager**
- **Given** I view the data storage location
- **When** I click "Show in Finder" (macOS) or "Show in Folder" (other OS)
- **Then** the folder containing my database opens in the system file manager

**AC3: Verify Path Accuracy**
- **Given** I am viewing my data location
- **When** the database exists at the shown path
- **Then** I can verify it matches what the app displays

## Tasks / Subtasks

- [ ] Task 1: Backend - Add database path and size info to SettingsService (AC: #1)
  - [ ] 1.1: Add \`getDatabaseInfo()\` method to SettingsService that returns path and file size
  - [ ] 1.2: Use Electron \`app.getPath('userData')\` to construct full database path
  - [ ] 1.3: Use Node.js \`fs.stat()\` to get database file size in bytes
  - [ ] 1.4: Add IPC handler \`settings:get-database-info\` in settingsHandlers.ts

- [ ] Task 2: Frontend - Create Data Storage Settings UI Component (AC: #1, #2)
  - [ ] 2.1: Create \`DataStorageSettings.tsx\` component in \`src/renderer/src/components/settings/\`
  - [ ] 2.2: Display database path with monospace font for clarity
  - [ ] 2.3: Display database size with human-readable formatting (MB/GB)
  - [ ] 2.4: Add "Show in Finder/Folder" button with folder icon
  - [ ] 2.5: Add copy-to-clipboard button for database path

- [ ] Task 3: Backend - Implement "Show in Folder" functionality (AC: #2)
  - [ ] 3.1: Add IPC handler \`settings:show-database-folder\` in settingsHandlers.ts
  - [ ] 3.2: Use Electron \`shell.showItemInFolder(path)\` to open folder
  - [ ] 3.3: Handle cross-platform differences (macOS Finder, Windows Explorer, Linux file manager)
  - [ ] 3.4: Add error handling for path not found scenarios

- [ ] Task 4: Integration - Connect UI to backend (AC: #1, #2)
  - [ ] 4.1: Create \`useDataStorage\` hook in \`src/renderer/src/hooks/\`
  - [ ] 4.2: Call \`window.electron.ipcInvoke('settings:get-database-info')\`
  - [ ] 4.3: Implement button click handler for "Show in Folder"
  - [ ] 4.4: Add loading states during IPC calls
  - [ ] 4.5: Add error handling with toast notifications

- [ ] Task 5: Testing (AC: All)
  - [ ] 5.1: Unit test SettingsService.getDatabaseInfo() method
  - [ ] 5.2: Unit test IPC handlers for settings:get-database-info and settings:show-database-folder
  - [ ] 5.3: Component test for DataStorageSettings.tsx rendering
  - [ ] 5.4: Integration test for full flow (UI → IPC → Service → Response)
  - [ ] 5.5: Manual test "Show in Folder" on macOS, Windows, Linux (if available)

## Dev Notes

### Architecture Patterns

**PersonalFlow follows Knowledge Graph-first architecture:**
- All settings are entities in the Knowledge Graph (\`SettingsService\`)
- Database path is derived from Electron \`app.getPath('userData')\`
- No hardcoded paths - always use Electron APIs for cross-platform compatibility

**Critical Naming Conventions:**
- Backend/Database: \`snake_case\` (e.g., \`database_path\`, \`file_size_bytes\`)
- Frontend: \`camelCase\` (e.g., \`databasePath\`, \`fileSizeBytes\`)
- Transformer layer converts between conventions at IPC boundary

**Service Pattern:**
\`\`\`typescript
// Backend: src/services/kg/SettingsService.ts
async getDatabaseInfo(): Promise<DatabaseInfo> {
  const dbPath = path.join(app.getPath('userData'), 'personalflow.db');
  const stats = await fs.promises.stat(dbPath);
  return {
    database_path: dbPath,      // snake_case for backend
    file_size_bytes: stats.size,
    last_modified: stats.mtime
  };
}
\`\`\`

### Privacy & Security Considerations

**This story is part of Epic 6: Privacy, Security & Data Sovereignty**
- Showing database path builds trust through transparency
- Users should be able to verify data location themselves
- No sensitive data should be logged when displaying path
- Database file itself is encrypted (SQLite encryption with AES-256)

### Testing Standards

**Unit Tests Required (>80% coverage):**
- SettingsService.getDatabaseInfo() returns correct path and size
- IPC handlers properly transform snake_case ↔ camelCase

**Manual Testing Checklist:**
- [ ] Verify path shown matches actual database location on disk
- [ ] "Show in Folder" opens correct folder in Finder/Explorer
- [ ] File size is formatted correctly (MB/GB, not raw bytes)

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.5 (claude-sonnet-4-5-20250929)

### Completion Notes List

- Story created with comprehensive context for flawless implementation
- All architecture patterns documented and referenced
- Privacy and security considerations highlighted

### File List

_To be filled during implementation_
