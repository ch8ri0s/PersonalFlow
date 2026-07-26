// extensions/linkedin/background/service-worker.js
/**
 * Background Service Worker
 * Handles messaging between content scripts and popup,
 * manages offline queue sync, and coordinates with PersonalFLOW.
 */

import {
  checkHealth,
  syncQueue,
  getQueue,
  reportDiagnostics,
  isConnectivityBackoffActive,
  recordConnectivityOutcome,
} from '../utils/api-client.js';
import { getOverflow, clearOverflowWarning } from '../utils/telemetry.js';

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'EXTRACT_PROFILE') {
    // Inject content script and extract data from active tab
    handleExtraction(message.tabId)
      .then(sendResponse)
      .catch((err) => sendResponse({ error: err.message }));
    return true; // Keep channel open for async response
  }

  if (message.type === 'CHECK_HEALTH') {
    checkHealth()
      .then(sendResponse)
      .catch((err) => sendResponse({ connected: false, error: err.message }));
    return true;
  }

  if (message.type === 'SYNC_QUEUE') {
    syncQueue()
      .then((result) => {
        // Story 57.2: a successful drain changes the queue depth the app's
        // Diagnostics panel shows — refresh the snapshot rather than leaving
        // it stale until the next alarm tick.
        //
        // Fire-and-forget ON PURPOSE: awaiting it would make the popup wait
        // out a health check + token refresh + POST before learning its sync
        // succeeded. reportDiagnostics() never throws, and the extra .catch()
        // guarantees nothing here can turn a successful drain into an error
        // response.
        if (result?.synced > 0) {
          void reportDiagnostics().catch(() => {});
        }
        sendResponse(result);
      })
      .catch((err) => sendResponse({ synced: 0, error: err.message }));
    return true;
  }

  if (message.type === 'GET_QUEUE_COUNT') {
    getQueue()
      .then((queue) => sendResponse({ count: queue.length }))
      .catch(() => sendResponse({ count: 0 }));
    return true;
  }

  if (message.type === 'GET_QUEUE_OVERFLOW') {
    getOverflow()
      .then(sendResponse)
      .catch(() =>
        sendResponse({ totalDropped: 0, lastDroppedCount: 0, lastOverflowAt: null })
      );
    return true;
  }

  if (message.type === 'CLEAR_QUEUE_OVERFLOW') {
    clearOverflowWarning()
      .then(() => sendResponse({ success: true }))
      .catch(() => sendResponse({ success: false }));
    return true;
  }
});

/**
 * Inject content script into tab and extract data.
 *
 * Step 1a: Inject `_shared-extractor.bundle.js` into the default
 *   ISOLATED world (Story 57.3). The bundle is the esbuild-bundled
 *   mirror of `src/shared/linkedin/profileExtractor.ts` (Story 44.4);
 *   it exposes `globalThis.__pf_extract_profile_fields` and
 *   `globalThis.__pf_linkedin_selectors`. It is co-located in the SAME
 *   isolated world as `extractor.js` so the extractor can call
 *   `globalThis.__pf_extract_profile_fields(...)` directly — one live
 *   selector surface, no MAIN→ISOLATED bridge. The bundle only reads
 *   the DOM (shared with the page across worlds), so nothing about the
 *   parse changes by moving worlds.
 * Step 1b: Inject `extractor.js` into the same default ISOLATED world,
 *   AFTER the bundle so `globalThis.__pf_extract_profile_fields` is
 *   assigned before it runs. The extractor stores its result on
 *   `window.__personalflow_extraction_result` in that isolated world
 *   so only the next `executeScript` call (also ISOLATED) can read it
 *   back — keeps the existing read flow unchanged.
 * Step 2: Read the result from `window.__personalflow_extraction_result`
 *   (same ISOLATED world as step 1a/1b).
 */
async function handleExtraction(tabId) {
  try {
    // Step 1a — shared bundle into the default ISOLATED world, so its
    // `globalThis.__pf_*` globals are visible to extractor.js (same world).
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/_shared-extractor.bundle.js'],
    });
    // Step 1b — extractor into the same default ISOLATED world.
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
    });

    // Poll for the async result (extractor waits for h1 before writing result).
    // Poll every 200ms for up to 6 seconds total.
    const readResults = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        return new Promise((resolve) => {
          const maxWait = 6000;
          const interval = 200;
          let elapsed = 0;

          function check() {
            if (window.__personalflow_extraction_result !== undefined) {
              const result = window.__personalflow_extraction_result;
              delete window.__personalflow_extraction_result;
              resolve(result);
            } else if (elapsed >= maxWait) {
              resolve({ type: 'error', data: null, error: 'Extraction timed out' });
            } else {
              elapsed += interval;
              setTimeout(check, interval);
            }
          }
          check();
        });
      },
    });

    const result = readResults[0]?.result || { type: 'error', data: null, error: 'No result from extractor' };
    console.log('[PersonalFLOW] Extraction result:', result.type, result.error || '');
    return result;
  } catch (error) {
    console.error('[PersonalFLOW] Extraction failed:', error.message);
    return { type: 'error', data: null, error: error.message };
  }
}

// Periodic health check — try to sync queue when PersonalFLOW comes online
chrome.alarms.create('healthCheck', { periodInMinutes: 1 });

/**
 * Drain the offline queue when there is something to drain. The caller has
 * already confirmed the app is reachable, so this does NOT re-check health.
 * Extracted from the alarm handler (Story 57.2) so the diagnostics push can
 * run even on an empty queue — the pre-57.2 handler short-circuited there,
 * so an idle extension never reported.
 */
async function drainQueueIfPending() {
  const queue = await getQueue();
  if (queue.length === 0) return;

  await syncQueue();
  // Update badge
  const remaining = await getQueue();
  if (remaining.length === 0) {
    chrome.action.setBadgeText({ text: '' });
  }
}

/**
 * One periodic cycle: a SINGLE health check, then (if the app is up) a queue
 * drain and a diagnostics push that reuses the same health result.
 *
 * Gated by an exponential connectivity backoff so an idle browser with
 * PersonalFLOW closed stops probing all three fallback ports every minute
 * for the whole session.
 */
async function runHealthCycle() {
  if (await isConnectivityBackoffActive()) return;

  const health = await checkHealth();
  await recordConnectivityOutcome(health.connected);
  if (!health.connected) return;

  try {
    await drainQueueIfPending();
  } catch (error) {
    console.warn('[PersonalFLOW] Queue drain failed:', error.message);
  }

  // Story 57.2: report on every reachable tick — the app's Diagnostics panel
  // is fed only by this push, so an idle extension (empty queue) must still
  // keep the snapshot fresh. reportDiagnostics() short-circuits when nothing
  // changed and never throws.
  await reportDiagnostics({ health });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== 'healthCheck') return;
  try {
    await runHealthCycle();
  } catch (error) {
    console.warn('[PersonalFLOW] Health cycle failed:', error.message);
  }
});
