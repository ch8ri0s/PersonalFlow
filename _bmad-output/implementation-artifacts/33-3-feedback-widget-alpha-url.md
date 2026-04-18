# Story 33.3: Update FeedbackWidget to Alpha Feedback Channel

**Epic:** 33 — Closed Alpha Release Readiness
**Story ID:** 33-3
**Story Key:** 33-3-feedback-widget-alpha-url
**Status:** review

---

## User Story

**As a** PersonalFLOW alpha user,
**I want** the in-app feedback button to open a dedicated alpha feedback channel,
**so that** reporting a bug or sharing feedback requires only one click and goes directly to Olivier.

---

## Business Context

`FeedbackWidget.tsx` already exists as a floating FAB in the bottom-right corner of the app. It currently opens a generic Google Form (`docs.google.com/forms/...`). For a closed alpha, feedback needs to go to a dedicated channel that Olivier monitors — either a GitHub Issue form (structured, traceable) or a mailto link (simpler, immediate). The component structure requires zero changes — only the `feedbackUrl` constant value needs updating.

---

## Acceptance Criteria

### AC1: Feedback FAB opens alpha feedback URL

- **Given** a user clicks the feedback FAB button in the app
- **When** the panel opens and the user clicks "Send Feedback"
- **Then** `window.kg.invoke('system:openExternal', { url: feedbackUrl })` is called with the new alpha feedback URL
- **And** the new URL is NOT the Google Form URL

### AC2: Alpha feedback URL is reachable

- **Given** the new feedback URL is set
- **When** opened in a browser
- **Then** the user lands on a form or compose window that allows them to submit feedback about PersonalFLOW alpha

### AC3: Existing widget behavior unchanged

- **Given** the FeedbackWidget component
- **When** rendered and interacted with
- **Then** the expand/collapse toggle, FAB icon, panel card, close button, and description text all behave identically to before

---

## Implementation Notes

**File:** `src/renderer/src/components/FeedbackWidget.tsx`

**Change:** Replace the `feedbackUrl` constant value at line 18.

**Option A — GitHub Issue form (recommended: structured, traceable):**

```typescript
const feedbackUrl =
  'https://github.com/ch8ri0s/PersonalFlow/issues/new?template=alpha-feedback.md&labels=alpha-feedback';
```

Requires also creating `.github/ISSUE_TEMPLATE/alpha-feedback.md` (see Task 3b below).

**Option B — mailto link (simpler, immediate):**

```typescript
const feedbackUrl =
  'mailto:your@email.com?subject=PersonalFLOW%20Alpha%20Feedback';
```

**Decision needed from Olivier:** Which option to use. If Option A, also create the issue template below.

---

**Optional Task 3b — GitHub Issue template** (only if Option A chosen):

**File:** `.github/ISSUE_TEMPLATE/alpha-feedback.md`

```markdown
---
name: Alpha Feedback
about: Share feedback or report a bug during the closed alpha
title: '[Alpha] '
labels: alpha-feedback
assignees: ch8ri0s
---

## What happened?

<!-- Describe what you observed -->

## Steps to reproduce (if a bug)

1.
2.
3.

## Expected behavior

<!-- What did you expect to happen? -->

## Platform

- [ ] macOS
- [ ] Windows

## App version

<!-- Found in Help menu or About -->

## Additional context

<!-- Screenshots, logs, anything else helpful -->
```

**Notes:**

- No i18n changes needed — "Share Your Feedback" and "Send Feedback" button text are hardcoded strings in the component; they can stay as-is for alpha
- No structural changes to the component — FAB behavior, animation, and Electron IPC call are identical
- The `window.kg.invoke('system:openExternal', { url })` call already handles opening any URL in the system browser

---

## Completion Notes

**Decision:** Option A (GitHub Issue form) selected.

**Changes made (2026-03-22):**

- [x] AC1: Replaced Google Form URL with GitHub Issue form URL in `FeedbackWidget.tsx` (line 18)
- [x] AC2: URL points to `https://github.com/ch8ri0s/PersonalFlow/issues/new?template=alpha-feedback.md&labels=alpha-feedback`
- [x] AC3: No structural changes to the component — only the `feedbackUrl` constant value changed
- [x] Task 3b: Created `.github/ISSUE_TEMPLATE/alpha-feedback.md` with fields: What happened, Steps to reproduce, Expected behavior, Platform, App version, Additional context
- [x] TypeScript typecheck passes (zero errors)
- [x] ESLint lint passes (zero errors, only pre-existing warnings in other files)
- [x] No existing FeedbackWidget tests found — no regressions to check
