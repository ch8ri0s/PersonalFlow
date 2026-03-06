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
    // Inject extractor — runs immediately and stores result on window
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
    });

    // Read the result from the shared ISOLATED world
    const readResults = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const result = window.__personalflow_extraction_result;
        delete window.__personalflow_extraction_result;
        return result;
      },
    });

    return readResults[0]?.result || { type: 'error', data: null };
  } catch (error) {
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
