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
 * Inject content script into tab and extract data
 */
async function handleExtraction(tabId) {
  try {
    // Inject the extractor content script
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
    });

    // Now call the extraction function
    const extractionResults = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        // These functions are available from the injected extractor.js
        if (typeof extractProfileData === 'function' && isProfilePage()) {
          return { type: 'profile', data: extractProfileData() };
        }
        if (
          typeof extractNetworkContacts === 'function' &&
          isNetworkPage()
        ) {
          return { type: 'network', data: extractNetworkContacts() };
        }
        return { type: 'unsupported', data: null };
      },
    });

    return extractionResults[0]?.result || { type: 'error', data: null };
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
