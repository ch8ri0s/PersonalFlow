# Future Requirements & Technical Debt

**Status:** Tracking Document
**Last Updated:** 2025-01-09

## Overview

This document tracks future requirements and technical debt that should be addressed in upcoming development cycles.

---

## 1. TypeScript Compilation Errors (343 errors)

### Status: Deferred - Requires Full Dependency Installation

**Context:**
TypeScript compilation errors cannot be verified in git worktrees without full `node_modules` installation. The worktree environment does not have dependencies installed.

**Current Blockers:**
- `npm install` in worktree times out (>2 minutes)
- Type definitions (@types/node, @types/electron) not available in worktree
- Cannot run `npm run typecheck` without full dependency tree

**Resolution Path:**
1. **Merge PR to main branch** - Get code into main development environment
2. **Run typecheck in main repo** - Full dependencies available
3. **Address compilation errors** - Fix type issues with complete context
4. **Verify with CI** - Ensure all TypeScript checks pass

**Priority:** High (blocking production builds)

**Estimated Effort:** 4-8 hours (depends on error types)

---

## 2. Accessibility Compliance (A11y)

### Status: Not Started - Requires UI Audit

**Context:**
PersonalFlow CRM should meet WCAG 2.1 Level AA accessibility standards for desktop applications. Current UI components may lack proper accessibility attributes.

**Required Accessibility Features:**

#### 2.1 Keyboard Navigation
- [ ] All interactive elements accessible via keyboard
- [ ] Visible focus indicators on all focusable elements
- [ ] Logical tab order throughout application
- [ ] Keyboard shortcuts documented and consistent

#### 2.2 Screen Reader Support
- [ ] Semantic HTML elements used appropriately
- [ ] ARIA labels on custom components
- [ ] ARIA roles defined for complex widgets
- [ ] Live regions for dynamic content updates
- [ ] Alt text for all images and icons

#### 2.3 Visual Accessibility
- [ ] Sufficient color contrast (4.5:1 for normal text, 3:1 for large text)
- [ ] Text resizable up to 200% without loss of functionality
- [ ] No information conveyed by color alone
- [ ] Focus indicators visible for keyboard users

#### 2.4 Form Accessibility
- [ ] Labels associated with form inputs
- [ ] Error messages programmatically linked to inputs
- [ ] Required fields clearly indicated
- [ ] Field instructions provided when needed

#### 2.5 Component-Specific Requirements

**Apple Contacts Sync Panel:**
```tsx
// Example accessibility improvements needed:
<button
  onClick={handleSync}
  aria-label="Sync contacts with Apple Contacts"
  aria-describedby="sync-status"
>
  Sync Now
</button>

<div id="sync-status" role="status" aria-live="polite">
  {syncStatus}
</div>
```

**Contact List:**
- ARIA grid or table roles for contact lists
- Row/cell navigation with arrow keys
- Search input with clear label and live results announcement

**Settings Panels:**
- Fieldsets and legends for grouped controls
- Helper text associated with inputs via aria-describedby
- Toggle switches with clear on/off states

### Implementation Strategy

1. **Audit Phase** (Week 1)
   - Run automated accessibility testing (axe-core, pa11y)
   - Manual testing with screen readers (NVDA, VoiceOver)
   - Document all accessibility violations

2. **Priority Fixes** (Week 2-3)
   - Fix critical violations (keyboard traps, missing labels)
   - Add ARIA attributes to custom components
   - Improve color contrast ratios

3. **Enhancement Phase** (Week 4)
   - Add keyboard shortcuts
   - Implement skip links
   - Create accessibility documentation

4. **Testing & Documentation** (Week 5)
   - Test with assistive technologies
   - Document keyboard shortcuts
   - Create accessibility statement

### Tools & Resources

**Testing Tools:**
- [axe DevTools](https://www.deque.com/axe/devtools/) - Browser extension for accessibility testing
- [pa11y](https://pa11y.org/) - Automated accessibility testing
- [NVDA](https://www.nvaccess.org/) - Free screen reader for Windows
- [VoiceOver](https://www.apple.com/accessibility/voiceover/) - Built-in macOS screen reader

**Guidelines:**
- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/)
- [Electron Accessibility](https://www.electronjs.org/docs/latest/tutorial/accessibility)

**Priority:** Medium (important for accessibility but not blocking)

**Estimated Effort:** 3-4 weeks (depends on audit findings)

---

## 3. Entity Type System Improvements

### Status: Partially Complete

**Completed:**
✅ Added `SyncState` and `SyncConfig` to Zod validation schemas
✅ Entity interface supports any string for `type` field

**Future Work:**
- [ ] Create comprehensive TypeScript type definitions for all entity types
- [ ] Add runtime type guards for entity type checking
- [ ] Generate TypeScript types from Zod schemas (use zod-to-ts)
- [ ] Document all supported entity types in CLAUDE.md

**Example Future Implementation:**
```typescript
// Generate types from Zod schemas
import { z } from 'zod';
import { entityTypeSchema } from './schemas';

// This would be auto-generated
export type EntityType = z.infer<typeof entityTypeSchema>;

// Type guards
export function isContactEntity(entity: Entity): entity is ContactEntity {
  return entity.type === 'Contact';
}

export function isSyncStateEntity(entity: Entity): entity is SyncStateEntity {
  return entity.type === 'SyncState';
}
```

**Priority:** Low (nice-to-have, not blocking)

**Estimated Effort:** 1 day

---

## 4. Repository Pattern Completion

### Status: Partially Complete

**Completed:**
✅ AppleSyncStateRepository implemented
✅ Pattern documented in `/docs/patterns/repository-pattern-for-integrations.md`
✅ ADR-005 defines triggers for Gmail/LinkedIn implementation

**Future Work:**
- [ ] Implement GmailSyncStateRepository (when message syncing added)
- [ ] Implement LinkedInSyncStateRepository (when profile syncing added)
- [ ] Create BaseRepository tests (shared test suite)
- [ ] Add repository metrics/monitoring

**Triggers for Implementation:**
See [ADR-005](/docs/architecture-decisions/ADR-005-integration-sync-state-readiness.md) for specific triggers.

**Priority:** Low (implement when triggered by new features)

**Estimated Effort:** 20 minutes per service (when triggered)

---

## 5. Integration Test Coverage

### Status: Partially Complete

**Completed:**
✅ AppleContactsSync integration tests (full workflow)
✅ Repository unit tests (100+ test cases)
✅ Performance benchmarks

**Future Work:**
- [ ] Add integration tests for Gmail OAuth flow
- [ ] Add integration tests for LinkedIn OAuth flow
- [ ] Add E2E tests for contact sync UI workflow
- [ ] Add accessibility testing to integration suite

**Priority:** Medium (improves confidence in production)

**Estimated Effort:** 2 days

---

## Tracking & Prioritization

### High Priority (Blocking Production)
1. TypeScript Compilation Errors - **Merge PR first, then address**

### Medium Priority (Important but Not Blocking)
2. Accessibility Compliance - **3-4 weeks effort**
5. Integration Test Coverage - **2 days effort**

### Low Priority (Nice-to-Have)
3. Entity Type System Improvements - **1 day effort**
4. Repository Pattern Completion - **Triggered by new features**

---

## Notes for Future Developers

### TypeScript Errors
- **DO NOT** attempt to fix TypeScript errors in git worktrees
- **DO** merge PR to main branch first
- **DO** run `npm run typecheck` in main repo with full dependencies

### Accessibility
- **DO** add accessibility from the start for new components
- **DO** use semantic HTML elements when possible
- **DO** test with keyboard navigation during development
- **DO NOT** ship features without basic accessibility (labels, keyboard support)

### Entity Types
- **DO** add new entity types to both:
  1. `src/electron/validation/schemas.ts` (entityTypeSchema)
  2. Documentation in `CLAUDE.md`
- **DO** document entity type purpose in comments
- **DO NOT** use entity types for operational metadata (use repositories)

---

## Revision History

- **2025-01-09**: Initial document created
  - Documented TypeScript compilation blocker (worktree environment)
  - Defined accessibility requirements (WCAG 2.1 Level AA)
  - Tracked entity type system completion status
  - Documented repository pattern future work
  - Outlined integration test coverage gaps
