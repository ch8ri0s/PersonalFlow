# Story 33.5: Chrome Extension Install Guide

**Epic:** 33 — Closed Alpha Release Readiness
**Story ID:** 33-5
**Story Key:** 33-5-chrome-extension-guide
**Status:** review

---

## User Story

**As a** PersonalFLOW alpha user,
**I want** clear step-by-step instructions for installing the LinkedIn Chrome extension,
**so that** I can capture LinkedIn contacts without needing developer knowledge or Olivier's help.

---

## Business Context

The LinkedIn Chrome extension requires enabling Developer Mode in Chrome and loading an unpacked extension — a process that is invisible to most non-technical users and actively alarming-looking. Without clear instructions, non-technical alpha users will either give up silently or consume 1hr/day support time for a solvable problem. Corporate Chrome users may be blocked by IT policy — this needs to be addressed proactively so they know to use a personal Chrome profile.

---

## Acceptance Criteria

### AC1: Non-technical user can complete install

- **Given** a non-technical user reads the guide
- **When** they follow the steps on a standard personal Chrome install
- **Then** the LinkedIn extension is loaded and visible in the Chrome toolbar without additional help

### AC2: Corporate Chrome case is addressed

- **Given** a user on a corporate Chrome profile where Developer Mode is greyed out
- **When** they read the guide
- **Then** the document explains the IT policy block and provides the workaround (use a personal Chrome profile)

### AC3: Troubleshooting section covers common failures

- **Given** a user encounters one of: extension not appearing, LinkedIn capture not triggering, or local server connection error
- **When** they consult the troubleshooting section
- **Then** they have a concrete next step to try before escalating to support

---

## Implementation Notes

**File:** `docs/alpha/chrome-extension-install.md`

**Extension path**: Confirm the actual unpacked extension path in the installed app before finalising. Likely `~/Library/Application Support/PersonalFLOW/extensions/linkedin` (Mac) or `%APPDATA%\PersonalFLOW\extensions\linkedin` (Windows) — or it may be in the app bundle's resources. Check and update before sending to alpha users.

```markdown
# Installing the LinkedIn Chrome Extension

PersonalFLOW includes a Chrome extension that lets you capture LinkedIn contacts with one click. Follow these steps to install it.

---

## Before You Start

Make sure PersonalFLOW is running. The extension communicates with the app — if the app isn't open, capture won't work.

---

## Step 1: Open Chrome Extensions

1. Open Google Chrome
2. In the address bar, type: `chrome://extensions`
3. Press Enter

---

## Step 2: Enable Developer Mode

In the top-right corner of the Extensions page, toggle **Developer mode** ON.

> ⚠️ **Corporate Chrome?** If the Developer mode toggle is greyed out, your IT policy prevents it. Skip to [Corporate Chrome workaround](#corporate-chrome-workaround) below.

---

## Step 3: Load the Extension

1. Click **"Load unpacked"** (appears after enabling Developer mode)
2. Navigate to the PersonalFLOW extension folder:
   - **macOS:** `~/Library/Application Support/PersonalFLOW/extensions/linkedin`
   - **Windows:** `%APPDATA%\PersonalFLOW\extensions\linkedin`
3. Select the folder and click **Open** (Mac) or **Select Folder** (Windows)

---

## Step 4: Verify Installation

The PersonalFLOW extension should now appear in your extensions list with a green toggle (enabled).

You may also see the extension icon in your Chrome toolbar. If it's hidden, click the puzzle piece icon (🧩) in the toolbar and pin PersonalFLOW.

---

## Step 5: Test It

1. Go to any LinkedIn profile page (e.g. `linkedin.com/in/someone`)
2. The PersonalFLOW extension icon should activate
3. Click it to capture the contact — it will appear in your PersonalFLOW app

---

## Corporate Chrome Workaround

If your work Chrome profile blocks Developer Mode:

1. Open Chrome and click your profile picture (top right)
2. Click **"Add"** to create a new profile
3. Set it up as a personal profile (no need to sign in to Google)
4. In this new profile, follow Steps 1–5 above

Your work browsing stays separate from your personal profile.

---

## Troubleshooting

**Extension not appearing after "Load unpacked":**

- Make sure you selected the correct folder (it should contain a `manifest.json` file)
- Try refreshing the `chrome://extensions` page

**Extension icon is greyed out on LinkedIn:**

- Make sure PersonalFLOW is running in the background
- Try refreshing the LinkedIn page

**"Cannot connect to PersonalFLOW" error:**

- Quit and relaunch PersonalFLOW
- Make sure you're on a LinkedIn profile page (not search results or feed)
- If the error persists, report it via the in-app feedback button with your platform and app version

**Nothing happens after clicking capture:**

- Check that PersonalFLOW is open and you're logged in
- Try clicking the extension icon again
- If it still doesn't work, send us the error via the feedback button

---

Need more help? Use the in-app feedback button or reach out via [SUPPORT_CHANNEL_LINK].
```

**Notes:**

- Confirm exact extension path before Wave 1 launch by checking the installed app bundle on a clean Mac and Windows machine
- Add actual screenshots before sending to non-technical users (placeholder descriptions above)
- Replace `[SUPPORT_CHANNEL_LINK]` with actual channel URL

---

## Completion Notes

- [x] Created `docs/alpha/chrome-extension-install.md` with full content from Implementation Notes
- [x] Added warning note at top: `> ⚠️ **Note:** Confirm the extension path on your installed app before sending this guide to users.`
- [x] Replaced `[SUPPORT_CHANNEL_LINK]` with `[TBD — fill in before Wave 1]`
- Completed: 2026-03-22
