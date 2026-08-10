// extensions/linkedin/background/service-worker.js
/**
 * Background Service Worker
 * Handles messaging between content scripts and popup,
 * manages offline queue sync, and coordinates with PersonalFLOW.
 */

import { checkHealth, syncQueue, getQueue } from '../utils/api-client.js';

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
      .then(sendResponse)
      .catch((err) => sendResponse({ synced: 0, error: err.message }));
    return true;
  }

  if (message.type === 'GET_QUEUE_COUNT') {
    getQueue()
      .then((queue) => sendResponse({ count: queue.length }))
      .catch(() => sendResponse({ count: 0 }));
    return true;
  }
});

/**
 * Inject content script into tab and extract data.
 *
 * Step 1a: Inject `_shared-extractor.bundle.js` into the default
 *   ISOLATED world. The bundle is the esbuild build of
 *   `src/shared/linkedin/profileExtractor.ts` (Story 44.4) and exposes
 *   `globalThis.__pf_extract_profile_fields` — which `extractor.js`
 *   CALLS (Task 3.1 swap). Both files must therefore land in the SAME
 *   world, and that world is ISOLATED: an extension has no reason to
 *   place its code on a third party's page next to LinkedIn's own JS.
 *   (It was briefly injected into MAIN so a human could call the global
 *   from the page's devtools console for the AC2 parity smoke. That
 *   smoke is now automated in
 *   `tests/unit/shared/linkedin/profileExtractorParity.test.ts`, so the
 *   MAIN-world exposure is gone.)
 * Step 1b: Inject `extractor.js` into the same ISOLATED world. The
 *   extractor stores its result on
 *   `window.__personalflow_extraction_result` in that isolated world
 *   so only the next `executeScript` call (also ISOLATED) can read it
 *   back — keeps the existing read flow unchanged.
 * Step 2: Read the result from `window.__personalflow_extraction_result`
 *   (same ISOLATED world as step 1a/1b).
 */
async function handleExtraction(tabId) {
  try {
    // Step 1a — shared bundle into the default ISOLATED world, so the
    // extractor injected next can call its globals.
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

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'healthCheck') {
    const queue = await getQueue();
    if (queue.length > 0) {
      const health = await checkHealth();
      if (health.connected) {
        await syncQueue();
        // Update badge
        const remaining = await getQueue();
        if (remaining.length === 0) {
          chrome.action.setBadgeText({ text: '' });
        }
      }
    }
  }
});
