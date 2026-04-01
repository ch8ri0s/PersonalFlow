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
 * Step 1: Inject extractor.js (runs extraction, stores result on window)
 * Step 2: Read the result from window.__personalflow_extraction_result
 *
 * Both executeScript calls share the same ISOLATED world for the tab,
 * so the func in step 2 can read the global set by step 1.
 */
async function handleExtraction(tabId) {
  try {
    // Inject Voyager interceptor into MAIN world first so it can wrap
    // XHR/fetch before LinkedIn's SPA makes any further API calls.
    // Silently ignored if the interceptor was already injected on this tab.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content/voyager-interceptor.js'],
        world: 'MAIN',
      });
    } catch {
      // Injection may fail on restricted pages — extractor DOM fallback handles it
    }

    // Inject extractor — runs an async IIFE that waits for DOM readiness,
    // then stores result on window.__personalflow_extraction_result.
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
