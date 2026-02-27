# US-107: Release Notes Display with Changelog

## User Story
**As a** PersonalFLOW user
**I want to** see formatted release notes and changelog when an update is available
**So that** I can understand what has changed, assess whether the update is relevant to me, and make an informed decision about when to update

## Acceptance Criteria
- [ ] Release notes are fetched from the GitHub release body when an update is detected
- [ ] Markdown content is parsed and rendered with full formatting (headers, lists, code blocks, bold/italic, links)
- [ ] Release notes are displayed in a scrollable section within the update modal (US-106)
- [ ] Breaking changes are visually highlighted with a distinct warning style
- [ ] When multiple versions have been missed, a version history section shows cumulative changes ordered newest-first
- [ ] External links in release notes open in the system browser (not inside Electron)
- [ ] Loading state is shown while release notes are being fetched
- [ ] Graceful fallback is displayed when release notes are unavailable or fetch fails
- [ ] Release notes content is sanitized to prevent XSS (no raw HTML injection)
- [ ] All user-facing strings use i18n translation keys via `useTranslation()`
- [ ] Component meets WCAG 2.1 AA accessibility requirements (keyboard navigable, screen reader compatible)
- [ ] Release notes section is responsive and works within the existing update modal layout

## Tasks / Subtasks

- [ ] Task 1: Install and configure markdown rendering dependencies (AC: #2, #9)
  - [ ] 1.1 Install react-markdown v9.x, remark-gfm v4.x, rehype-sanitize v6.x
  - [ ] 1.2 Verify dependencies are renderer-only (not bundled into main process)
  - [ ] 1.3 Configure vite externals if needed for ESM/CJS compatibility

- [ ] Task 2: Create MarkdownRenderer component (AC: #2, #6, #9)
  - [ ] 2.1 Implement ReactMarkdown with remark-gfm and rehype-sanitize plugins
  - [ ] 2.2 Add custom component mappings (headings, lists, code blocks, paragraphs, links)
  - [ ] 2.3 Implement external link handler via `system:openExternal` IPC
  - [ ] 2.4 Write unit tests for markdown rendering, sanitization, and link handling

- [ ] Task 3: Create ReleaseNotesSection component (AC: #1, #3, #4, #7, #8, #10, #11)
  - [ ] 3.1 Implement loading, error, unavailable, and content states
  - [ ] 3.2 Add breaking change detection utility function
  - [ ] 3.3 Add BreakingChangeBanner sub-component with `role="alert"`
  - [ ] 3.4 Add scrollable container with ARIA region and keyboard focus
  - [ ] 3.5 Add i18n translation keys for all user-facing strings
  - [ ] 3.6 Write unit tests for all states and breaking change detection

- [ ] Task 4: Create VersionHistoryAccordion component (AC: #5, #11)
  - [ ] 4.1 Implement collapsible per-version sections with expand/collapse toggle
  - [ ] 4.2 Latest version expanded by default; others collapsed
  - [ ] 4.3 Add breaking change badge per version
  - [ ] 4.4 Ensure keyboard accessibility (Enter/Space toggle, aria-expanded, aria-controls)
  - [ ] 4.5 Write unit tests for accordion behavior and accessibility attributes

- [ ] Task 5: Create ReleaseNotesService backend service (AC: #1, #5)
  - [ ] 5.1 Implement `fetchReleaseRange()` to get releases between two versions from GitHub API
  - [ ] 5.2 Implement `fetchSingleRelease()` for single version lookup
  - [ ] 5.3 Add version comparison and breaking change detection logic
  - [ ] 5.4 Handle API errors (404, 403, 429, 500) and network failures gracefully
  - [ ] 5.5 Write unit tests with mocked fetch for all scenarios

- [ ] Task 6: Add IPC handler and preload API (AC: #1)
  - [ ] 6.1 Register `version:getReleaseNotes` handler in versionHandlers.ts
  - [ ] 6.2 Add `getReleaseNotes` method to preload.ts version namespace
  - [ ] 6.3 Write integration test for IPC round-trip

- [ ] Task 7: Integrate into AboutModal (AC: #3, #12)
  - [ ] 7.1 Replace plain-text `latestRelease.body` display with ReleaseNotesSection
  - [ ] 7.2 Add version history fetching when update is detected
  - [ ] 7.3 Wire loading and error states from IPC call
  - [ ] 7.4 Verify layout works within existing modal constraints

- [ ] Task 8: Add i18n translations (AC: #10)
  - [ ] 8.1 Add all `update.releaseNotes.*` keys to en.json
  - [ ] 8.2 Add all `update.releaseNotes.*` keys to fr.json
  - [ ] 8.3 Add translation keys to vitest.setup.ts mock resources

- [ ] Task 9: Final validation (AC: all)
  - [ ] 9.1 Run `npm run typecheck` and resolve any TypeScript errors
  - [ ] 9.2 Run `npm run lint` with --max-warnings=0
  - [ ] 9.3 Run full test suite and verify no regressions
  - [ ] 9.4 Manual accessibility check (keyboard nav, screen reader)

## Technical Implementation

### Architecture Overview

```
┌──────────────────────────────────────────────────┐
│         UpdateModal (US-106)                      │
│  ┌────────────────────────────────────────────┐  │
│  │      ReleaseNotesSection (new)             │  │
│  │  ┌──────────────────────────────────────┐  │  │
│  │  │  MarkdownRenderer (new)              │  │  │
│  │  │  - react-markdown + remark-gfm       │  │  │
│  │  │  - rehype-sanitize for XSS safety    │  │  │
│  │  │  - Custom component mapping          │  │  │
│  │  └──────────────────────────────────────┘  │  │
│  │  ┌──────────────────────────────────────┐  │  │
│  │  │  VersionHistoryAccordion (new)       │  │  │
│  │  │  - Collapsible per-version sections  │  │  │
│  │  │  - Breaking change badges            │  │  │
│  │  └──────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────┘
         │                          │
         ▼                          ▼
┌─────────────────┐    ┌───────────────────────────┐
│  IPC: version   │    │  GitHub Releases API       │
│  (preload.ts)   │    │  (Electron main process)   │
└─────────────────┘    └───────────────────────────┘
```

### New Dependencies

```bash
npm install react-markdown remark-gfm rehype-sanitize
```

- **react-markdown** (v9.x): React component for rendering markdown. Uses AST-based rendering (no `dangerouslySetInnerHTML`). Tree-shakeable, lightweight (~12KB gzipped).
- **remark-gfm** (v4.x): GitHub Flavored Markdown support (tables, strikethrough, task lists, autolinks).
- **rehype-sanitize** (v6.x): HTML sanitization for safe rendering. Uses `hast-util-sanitize` with configurable schema. Prevents XSS from untrusted markdown.

### Frontend Components

#### ReleaseNotesSection Component

```typescript
// src/renderer/src/components/update/ReleaseNotesSection.tsx
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ReleaseVersion {
  version: string;
  name: string;
  body: string;
  publishedAt: string;
  hasBreakingChanges: boolean;
}

interface ReleaseNotesSectionProps {
  currentVersion: string;
  latestVersion: string;
  /** Single release notes (most common case) */
  releaseNotes?: string;
  /** Multiple missed versions (cumulative changelog) */
  versionHistory?: ReleaseVersion[];
  isLoading?: boolean;
  error?: string;
}

export const ReleaseNotesSection: React.FC<ReleaseNotesSectionProps> = ({
  currentVersion,
  latestVersion,
  releaseNotes,
  versionHistory,
  isLoading,
  error,
}) => {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <RefreshCw className="h-4 w-4 animate-spin" />
        <span>{t('update.releaseNotes.loading')}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-4 text-sm text-muted-foreground">
        <p>{t('update.releaseNotes.fetchError')}</p>
        <p className="text-xs mt-1">{t('update.releaseNotes.fetchErrorHint')}</p>
      </div>
    );
  }

  // Multiple missed versions
  if (versionHistory && versionHistory.length > 1) {
    return (
      <div className="space-y-3">
        <h4 className="text-sm font-medium">
          {t('update.releaseNotes.missedVersions', { count: versionHistory.length })}
        </h4>
        <VersionHistoryAccordion versions={versionHistory} />
      </div>
    );
  }

  // Single version release notes
  if (releaseNotes) {
    return (
      <div className="space-y-2">
        <h4 className="text-sm font-medium flex items-center gap-2">
          <FileText className="h-4 w-4" />
          {t('update.releaseNotes.title')}
        </h4>
        {detectBreakingChanges(releaseNotes) && (
          <BreakingChangeBanner />
        )}
        <div
          className="max-h-64 overflow-y-auto rounded-md border p-3 text-sm"
          role="region"
          aria-label={t('update.releaseNotes.ariaLabel')}
          tabIndex={0}
        >
          <MarkdownRenderer content={releaseNotes} />
        </div>
      </div>
    );
  }

  // No release notes available
  return (
    <p className="py-2 text-sm text-muted-foreground">
      {t('update.releaseNotes.unavailable')}
    </p>
  );
};
```

#### MarkdownRenderer Component

```typescript
// src/renderer/src/components/update/MarkdownRenderer.tsx
import React, { useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';

interface MarkdownRendererProps {
  content: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  // Open external links in system browser
  const handleLinkClick = useCallback((e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const href = e.currentTarget.getAttribute('href');
    if (href) {
      window.kg.invoke('system:openExternal', href);
    }
  }, []);

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeSanitize]}
      components={{
        // Custom link handler for external navigation
        a: ({ href, children, ...props }) => (
          <a
            {...props}
            href={href}
            onClick={handleLinkClick}
            className="text-blue-500 hover:underline cursor-pointer"
            rel="noopener noreferrer"
          >
            {children}
          </a>
        ),
        // Style code blocks
        code: ({ className, children, ...props }) => {
          const isInline = !className;
          return isInline ? (
            <code
              className="bg-muted px-1 py-0.5 rounded text-xs font-mono"
              {...props}
            >
              {children}
            </code>
          ) : (
            <code
              className={`block bg-muted p-2 rounded text-xs font-mono overflow-x-auto ${className || ''}`}
              {...props}
            >
              {children}
            </code>
          );
        },
        // Consistent heading sizes within the release notes container
        h1: ({ children }) => <h3 className="text-base font-semibold mt-3 mb-1">{children}</h3>,
        h2: ({ children }) => <h4 className="text-sm font-semibold mt-2 mb-1">{children}</h4>,
        h3: ({ children }) => <h5 className="text-sm font-medium mt-2 mb-1">{children}</h5>,
        // List styling
        ul: ({ children }) => <ul className="list-disc pl-4 space-y-0.5">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal pl-4 space-y-0.5">{children}</ol>,
        li: ({ children }) => <li className="text-sm">{children}</li>,
        // Paragraph spacing
        p: ({ children }) => <p className="text-sm mb-2">{children}</p>,
      }}
    >
      {content}
    </ReactMarkdown>
  );
};
```

#### VersionHistoryAccordion Component

```typescript
// src/renderer/src/components/update/VersionHistoryAccordion.tsx
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ReleaseVersion {
  version: string;
  name: string;
  body: string;
  publishedAt: string;
  hasBreakingChanges: boolean;
}

interface VersionHistoryAccordionProps {
  versions: ReleaseVersion[];
}

export const VersionHistoryAccordion: React.FC<VersionHistoryAccordionProps> = ({
  versions,
}) => {
  const { t } = useTranslation();
  // Latest version expanded by default
  const [expandedVersions, setExpandedVersions] = useState<Set<string>>(
    new Set([versions[0]?.version])
  );

  const toggleVersion = (version: string) => {
    setExpandedVersions((prev) => {
      const next = new Set(prev);
      if (next.has(version)) {
        next.delete(version);
      } else {
        next.add(version);
      }
      return next;
    });
  };

  return (
    <div
      className="max-h-72 overflow-y-auto rounded-md border divide-y"
      role="region"
      aria-label={t('update.releaseNotes.versionHistory')}
      tabIndex={0}
    >
      {versions.map((release) => {
        const isExpanded = expandedVersions.has(release.version);
        return (
          <div key={release.version}>
            <button
              onClick={() => toggleVersion(release.version)}
              className="flex items-center justify-between w-full px-3 py-2 text-left text-sm hover:bg-muted/50"
              aria-expanded={isExpanded}
              aria-controls={`release-${release.version}`}
            >
              <div className="flex items-center gap-2">
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="font-medium">{release.name || `v${release.version}`}</span>
                {release.hasBreakingChanges && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-destructive/10 text-destructive text-xs rounded">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    {t('update.releaseNotes.breakingChange')}
                  </span>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {new Date(release.publishedAt).toLocaleDateString()}
              </span>
            </button>
            {isExpanded && (
              <div
                id={`release-${release.version}`}
                className="px-3 pb-3"
                role="region"
              >
                <MarkdownRenderer content={release.body} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
```

#### BreakingChangeBanner Component

```typescript
// src/renderer/src/components/update/BreakingChangeBanner.tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';

export const BreakingChangeBanner: React.FC = () => {
  const { t } = useTranslation();

  return (
    <div
      className="flex items-center gap-2 px-3 py-2 bg-destructive/10 border border-destructive/20 rounded-md text-sm text-destructive"
      role="alert"
    >
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{t('update.releaseNotes.breakingChangeWarning')}</span>
    </div>
  );
};
```

### Backend: Release Notes Fetching

#### IPC Handler Addition

```typescript
// Addition to src/electron/handlers/migrated/versionHandlers.ts
// New handler: fetch release notes for a version range

ipcMain.handle('version:getReleaseNotes', async (_event, options: {
  currentVersion: string;
  latestVersion: string;
}) => {
  try {
    const { currentVersion, latestVersion } = options;
    const releases = await fetchReleaseRange(currentVersion, latestVersion);
    return { success: true, data: releases };
  } catch (error) {
    logger.error('Failed to fetch release notes', {
      error: error instanceof Error ? error.message : String(error),
    });
    return { success: false, error: 'Failed to fetch release notes' };
  }
});
```

#### Release Notes Fetching Logic

```typescript
// src/services/update/ReleaseNotesService.ts
import { logger } from '../../utils/logger';

interface GitHubRelease {
  tag_name: string;
  name: string;
  body: string;
  published_at: string;
  html_url: string;
}

interface FormattedRelease {
  version: string;
  name: string;
  body: string;
  publishedAt: string;
  hasBreakingChanges: boolean;
}

const GITHUB_API_BASE = 'https://api.github.com/repos/ch8ri0s/PersonalFlow/releases';
const BREAKING_CHANGE_PATTERNS = [
  /breaking\s*change/i,
  /\bBREAKING\b/,
  /⚠️.*breaking/i,
  /🚨.*breaking/i,
];

export class ReleaseNotesService {
  /**
   * Fetch all releases between currentVersion and latestVersion (exclusive of current, inclusive of latest).
   * Returns releases ordered newest-first.
   */
  async fetchReleaseRange(
    currentVersion: string,
    latestVersion: string
  ): Promise<FormattedRelease[]> {
    try {
      // Fetch recent releases (paginated, up to 30 most recent)
      const response = await fetch(`${GITHUB_API_BASE}?per_page=30`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'PersonalFLOW-Updater',
        },
      });

      if (!response.ok) {
        throw new Error(`GitHub API responded with ${response.status}`);
      }

      const releases: GitHubRelease[] = await response.json();

      // Filter to versions between current and latest
      const normalizedCurrent = currentVersion.replace(/^v/, '');
      const normalizedLatest = latestVersion.replace(/^v/, '');

      const relevantReleases = releases
        .filter((release) => {
          const version = release.tag_name.replace(/^v/, '');
          return (
            this.isNewerVersion(normalizedCurrent, version) &&
            !this.isNewerVersion(normalizedLatest, version)
          );
        })
        .map((release) => ({
          version: release.tag_name.replace(/^v/, ''),
          name: release.name || `v${release.tag_name.replace(/^v/, '')}`,
          body: release.body || '',
          publishedAt: release.published_at,
          hasBreakingChanges: this.detectBreakingChanges(release.body || ''),
        }));

      return relevantReleases;
    } catch (error) {
      logger.error('Failed to fetch release range', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  /**
   * Fetch release notes for a single version.
   */
  async fetchSingleRelease(version: string): Promise<FormattedRelease | null> {
    try {
      const tag = version.startsWith('v') ? version : `v${version}`;
      const response = await fetch(`${GITHUB_API_BASE}/tags/${tag}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'PersonalFLOW-Updater',
        },
      });

      if (!response.ok) return null;

      const release: GitHubRelease = await response.json();
      return {
        version: release.tag_name.replace(/^v/, ''),
        name: release.name || `v${release.tag_name.replace(/^v/, '')}`,
        body: release.body || '',
        publishedAt: release.published_at,
        hasBreakingChanges: this.detectBreakingChanges(release.body || ''),
      };
    } catch (error) {
      logger.error('Failed to fetch single release', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  private detectBreakingChanges(body: string): boolean {
    return BREAKING_CHANGE_PATTERNS.some((pattern) => pattern.test(body));
  }

  private isNewerVersion(base: string, candidate: string): boolean {
    const baseParts = base.split('.').map(Number);
    const candidateParts = candidate.split('.').map(Number);
    for (let i = 0; i < Math.max(baseParts.length, candidateParts.length); i++) {
      const b = baseParts[i] || 0;
      const c = candidateParts[i] || 0;
      if (c > b) return true;
      if (c < b) return false;
    }
    return false;
  }
}
```

### Preload API Addition

```typescript
// Addition to src/main/preload.ts — inside the version namespace
getReleaseNotes: (options: { currentVersion: string; latestVersion: string }) =>
  ipcRenderer.invoke('version:getReleaseNotes', options),
```

### i18n Translation Keys

```json
{
  "update": {
    "releaseNotes": {
      "title": "Release Notes",
      "loading": "Loading release notes...",
      "unavailable": "No release notes available for this version.",
      "fetchError": "Could not load release notes.",
      "fetchErrorHint": "You can view the full changelog on the GitHub releases page.",
      "ariaLabel": "Release notes content",
      "versionHistory": "Version history",
      "missedVersions": "You are {{count}} versions behind. Here is what changed:",
      "breakingChange": "Breaking",
      "breakingChangeWarning": "This update contains breaking changes. Please review the notes before updating."
    }
  }
}
```

### Integration with Existing UpdateModal / AboutModal

The `ReleaseNotesSection` integrates into the existing update available section in `AboutModal.tsx` (line ~352-388). The current implementation displays `latestRelease.body` as plain text with `line-clamp-3`. This story replaces that with the full `ReleaseNotesSection` component:

```typescript
// Replace the plain-text release notes block in AboutModal.tsx:
// BEFORE: <p className="text-sm text-blue-800 mb-3 line-clamp-3">{latestRelease.body}</p>
// AFTER:
<ReleaseNotesSection
  currentVersion={systemInfo?.version || ''}
  latestVersion={latestRelease.tag_name.replace(/^v/, '')}
  releaseNotes={latestRelease.body}
  versionHistory={versionHistory}
  isLoading={isLoadingNotes}
  error={notesError}
/>
```

## Security Requirements
- All markdown rendering uses rehype-sanitize to strip unsafe HTML (script tags, event handlers, data URIs)
- No raw `dangerouslySetInnerHTML` usage — react-markdown uses AST-based rendering
- External links open via `system:openExternal` IPC (not `window.open`) to prevent in-app navigation
- GitHub API calls use HTTPS only
- No user data or telemetry sent in API requests; only version comparison data
- Rate limiting inherited from existing update check flow (max 1 check/minute)

## Privacy Considerations
- Release notes are fetched from public GitHub releases — no authentication required
- No user-identifying information included in API requests
- User-Agent header set to generic `PersonalFLOW-Updater` (no version, no machine fingerprint)
- Release notes content is cached in-memory only (not persisted to disk)
- No analytics or tracking of which release notes users read

## Testing Requirements

### 1. Unit Tests

#### MarkdownRenderer Tests
- Renders basic markdown (headers, lists, paragraphs, bold, italic)
- Renders GFM extensions (tables, strikethrough, task lists)
- Sanitizes dangerous HTML (script tags, event handlers)
- External links trigger `system:openExternal` IPC, not navigation
- Code blocks render with correct styling
- Handles empty string content gracefully
- Handles extremely long content without crashes

#### ReleaseNotesSection Tests
- Shows loading state when `isLoading` is true
- Shows error fallback when `error` is set
- Shows "unavailable" message when no release notes provided
- Renders single version release notes via MarkdownRenderer
- Renders version history accordion when multiple versions provided
- Detects and displays breaking change banner
- Scrollable container has correct ARIA attributes

#### VersionHistoryAccordion Tests
- Renders all versions in the list
- Latest version is expanded by default
- Toggling expands/collapses version content
- Breaking change badge shown on relevant versions
- Keyboard accessibility: Enter/Space toggles expansion
- `aria-expanded` attribute updates correctly
- Date formatting uses locale-appropriate format

#### Breaking Change Detection Tests
- Detects "BREAKING CHANGE" (uppercase)
- Detects "breaking change" (lowercase)
- Detects "Breaking Changes" (title case)
- Detects emoji-prefixed breaking changes
- Returns false for normal release notes
- Returns false for empty body

#### ReleaseNotesService Tests (backend)
- Fetches and filters releases between two versions correctly
- Returns empty array when no releases found in range
- Handles GitHub API errors gracefully (404, 403, 429, 500)
- Handles network failures gracefully
- Correctly orders results newest-first
- Strips `v` prefix from version tags
- Detects breaking changes in release body

### 2. Integration Tests
- Full flow: version check detects update, release notes fetched and rendered
- IPC handler `version:getReleaseNotes` returns correct data shape
- Multi-version history: simulate 3 missed versions and verify accordion renders
- GitHub API rate limit handling (429 response)
- Offline fallback behavior (no network)

### 3. E2E Tests
- User opens About modal, sees release notes section when update available
- Release notes markdown renders visually correct (headers, lists, code)
- User clicks link in release notes — system browser opens
- User scrolls through long release notes content
- Version history accordion expand/collapse interaction works

## Definition of Done
- [ ] Implementation complete with all components listed above
- [ ] react-markdown, remark-gfm, rehype-sanitize dependencies installed
- [ ] All unit tests passing (MarkdownRenderer, ReleaseNotesSection, VersionHistoryAccordion, ReleaseNotesService)
- [ ] Integration tests passing (IPC flow, multi-version history)
- [ ] i18n keys added to en.json and fr.json
- [ ] Accessibility compliant (keyboard navigation, screen reader, ARIA attributes)
- [ ] XSS sanitization verified with test payloads
- [ ] Performance: release notes render in <200ms for typical content
- [ ] No TypeScript errors (`npm run typecheck` passes)
- [ ] ESLint clean (`npm run lint` passes with --max-warnings=0)
- [ ] Documentation updated
- [ ] Code reviewed

## Priority
**P1** - High (required for complete update notification experience)

## Estimated Effort
**3 Story Points**

## Dependencies
- US-106: Update available modal with verification status (provides the container)
- electron-updater configuration (provides update detection)
- GitHub Releases API access (public repository)
- react-markdown v9.x + remark-gfm v4.x + rehype-sanitize v6.x (new dependencies)

## Related User Stories
- US-101: Manual version check (triggers the flow that leads to release notes display)
- US-106: Update available modal (parent container where release notes section lives)
- US-108: Update reminder system (may re-display release notes on reminder)
- US-109: Verification progress indicators (shown alongside release notes in update modal)

## Dev Notes

### Architecture Patterns and Constraints

- **Backend uses snake_case, Frontend uses camelCase**: The GitHub API returns `snake_case` fields (`tag_name`, `published_at`, `html_url`). The `ReleaseNotesService` transforms these to `camelCase` (`publishedAt`, `hasBreakingChanges`) before returning through IPC. This follows the project's established transformer layer pattern.
- **ServiceResult pattern**: The IPC handler returns `{ success: true, data: ... }` or `{ success: false, error: ... }` following the established `ServiceResultBuilder` pattern used across all services.
- **IPC channel naming**: New channel follows existing convention: `version:getReleaseNotes` (namespace:action format, matching `version:check`, `version:download`, etc.).
- **No `dangerouslySetInnerHTML`**: react-markdown renders via React elements from an AST. Combined with rehype-sanitize, this provides defense-in-depth against XSS from untrusted markdown content.
- **Existing version comparison logic**: Both `AboutModal.tsx` and `SimpleVersionCheckService.ts` already have `isNewerVersion()` implementations. The `ReleaseNotesService` includes its own copy to avoid cross-process imports. Consider extracting to a shared `src/utils/semver.ts` utility in a future refactor.
- **ESLint max-lines-per-function**: The existing `AboutModal.tsx` already has an eslint-disable comment for `max-lines-per-function`. Integration of `ReleaseNotesSection` should reduce modal complexity (extracting release notes display out), but preserve the existing disable comment until the modal is further decomposed.
- **react-markdown ESM**: react-markdown v9.x is ESM-only. Verify it works with the electron-vite build pipeline's CJS shim plugin. If issues arise, pin to v8.x which has dual ESM/CJS support.

### Existing Code to Modify

| File | Change |
|------|--------|
| `src/renderer/src/components/AboutModal.tsx` | Replace plain-text release notes with `ReleaseNotesSection` component |
| `src/main/preload.ts` | Add `getReleaseNotes` to `version` namespace |
| `src/electron/handlers/migrated/versionHandlers.ts` | Add `version:getReleaseNotes` IPC handler |
| `src/renderer/src/locales/en.json` | Add `update.releaseNotes.*` translation keys |
| `src/renderer/src/locales/fr.json` | Add `update.releaseNotes.*` translation keys |
| `tests/setup/vitest.setup.ts` | Add `update.releaseNotes.*` keys to mock i18n resources |
| `package.json` | Add react-markdown, remark-gfm, rehype-sanitize dependencies |

### New Files to Create

| File | Purpose |
|------|---------|
| `src/renderer/src/components/update/MarkdownRenderer.tsx` | Reusable markdown rendering with sanitization |
| `src/renderer/src/components/update/ReleaseNotesSection.tsx` | Release notes display orchestrator |
| `src/renderer/src/components/update/VersionHistoryAccordion.tsx` | Multi-version collapsible changelog |
| `src/renderer/src/components/update/BreakingChangeBanner.tsx` | Breaking change alert banner |
| `src/services/update/ReleaseNotesService.ts` | Backend GitHub release notes fetching |
| `tests/unit/components/update/MarkdownRenderer.test.tsx` | MarkdownRenderer unit tests |
| `tests/unit/components/update/ReleaseNotesSection.test.tsx` | ReleaseNotesSection unit tests |
| `tests/unit/components/update/VersionHistoryAccordion.test.tsx` | Accordion unit tests |
| `tests/unit/services/ReleaseNotesService.test.ts` | Backend service unit tests |

### Project Structure Notes

- New frontend components go under `src/renderer/src/components/update/` to group all update-related UI. This follows the feature-domain organization pattern used elsewhere (e.g., `components/contacts/`, `components/companies/`).
- New backend service goes under `src/services/update/` alongside the existing `SimpleVersionCheckService.ts`.
- Test files mirror source structure: `tests/unit/components/update/` and `tests/unit/services/`.
- The `MarkdownRenderer` component is intentionally generic and could be reused for other markdown display needs (e.g., contact notes if they support markdown in the future).

### References

- [Source: docs/02-epics/09-application-update-management/09-epic-overview.md#Theme 2] - US-107 definition and context
- [Source: docs/02-epics/09-application-update-management/technical-implementation.md#Step 6] - Existing UpdateModal component specification
- [Source: docs/02-epics/09-application-update-management/us-101-manual-version-check.md] - Version check flow and GitHub API integration pattern
- [Source: src/renderer/src/components/AboutModal.tsx] - Current release notes display (plain text, lines 352-388)
- [Source: src/renderer/src/components/UpdateNotification.tsx] - Existing update notification component pattern
- [Source: src/services/update/SimpleVersionCheckService.ts] - Existing version check service and release notes formatting
- [Source: src/renderer/src/hooks/app/useUpdateNotification.ts] - Existing update lifecycle hook
- [Source: src/main/preload.ts] - Preload API structure for version namespace
- [Source: CLAUDE.md#Accessibility Checklist] - Accessibility requirements (ARIA, keyboard, screen reader)
- [Source: CLAUDE.md#React Key Best Practices] - Use `release.version` as stable key (not array index)
- [Source: CLAUDE.md#Naming Conventions] - snake_case backend / camelCase frontend split

## Dev Agent Record

### Agent Model Used

(To be filled during implementation)

### Debug Log References

### Completion Notes List

### Change Log

### File List

---

**Status**: Not Started
**Assignee**: TBD
**Sprint**: Sprint 2
**Last Updated**: 2026-02-26
