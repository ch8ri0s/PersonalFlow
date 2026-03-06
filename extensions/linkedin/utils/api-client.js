// extensions/linkedin/utils/api-client.js
/**
 * API Client for PersonalFLOW communication
 * Handles HTTP transport (primary) and deep link fallback
 */

import {
  DEFAULT_PORT,
  FALLBACK_PORTS,
  API_BASE_PATH,
  DEEP_LINK_SCHEME,
  HEALTH_TIMEOUT_MS,
  REQUEST_TIMEOUT_MS,
  STORAGE_KEYS,
  MAX_QUEUE_SIZE,
} from './constants.js';

/**
 * Get the configured port from storage (default: 8080)
 */
async function getPort() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.PORT);
  return result[STORAGE_KEYS.PORT] || DEFAULT_PORT;
}

/**
 * Get the session auth token from storage
 */
async function getAuthToken() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.AUTH_TOKEN);
  return result[STORAGE_KEYS.AUTH_TOKEN] || null;
}

/**
 * Store the session auth token
 */
async function setAuthToken(token) {
  await chrome.storage.local.set({ [STORAGE_KEYS.AUTH_TOKEN]: token });
}

/**
 * Fetch a fresh auth token from the server's /auth endpoint
 */
async function fetchAuthToken(port) {
  try {
    const response = await fetchWithTimeout(
      apiUrl(port, '/auth'),
      { method: 'GET' },
      HEALTH_TIMEOUT_MS
    );
    if (response.ok) {
      const data = await response.json();
      if (data.token) {
        await setAuthToken(data.token);
        return data.token;
      }
    }
  } catch {
    // Token fetch failed — will be retried on next request
  }
  return null;
}

/**
 * Get auth headers for API requests
 */
async function getAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const token = await getAuthToken();
  if (token) {
    headers['X-PF-Token'] = token;
  }
  return headers;
}

/**
 * Build API URL for given path
 */
function apiUrl(port, path) {
  return `http://localhost:${port}${API_BASE_PATH}${path}`;
}

/**
 * Fetch with timeout
 */
async function fetchWithTimeout(
  url,
  options = {},
  timeoutMs = REQUEST_TIMEOUT_MS
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Check if PersonalFLOW is reachable on the configured port
 * Returns { connected: true, port } or { connected: false }
 */
export async function checkHealth() {
  const port = await getPort();

  try {
    const response = await fetchWithTimeout(
      apiUrl(port, '/health'),
      { method: 'GET' },
      HEALTH_TIMEOUT_MS
    );
    if (response.ok) {
      const data = await response.json();
      // Fetch auth token only if we don't have one yet
      if (!(await getAuthToken())) {
        await fetchAuthToken(port);
      }
      return { connected: true, port, version: data.version };
    }
  } catch {
    // Primary port failed — try fallbacks
  }

  // Try fallback ports
  for (const fallbackPort of FALLBACK_PORTS) {
    if (fallbackPort === port) continue;
    try {
      const response = await fetchWithTimeout(
        apiUrl(fallbackPort, '/health'),
        { method: 'GET' },
        HEALTH_TIMEOUT_MS
      );
      if (response.ok) {
        const data = await response.json();
        // Save working port
        await chrome.storage.local.set({
          [STORAGE_KEYS.PORT]: fallbackPort,
        });
        // Fetch auth token only if we don't have one yet
        if (!(await getAuthToken())) {
          await fetchAuthToken(fallbackPort);
        }
        return { connected: true, port: fallbackPort, version: data.version };
      }
    } catch {
      // Continue to next port
    }
  }

  return { connected: false };
}

/**
 * Send single contact to PersonalFLOW via HTTP
 */
export async function sendContact(contactData, duplicateHandling = 'check') {
  const health = await checkHealth();

  if (health.connected) {
    const headers = await getAuthHeaders();
    const response = await fetchWithTimeout(apiUrl(health.port, '/contact'), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        contact_data: contactData,
        duplicate_handling: duplicateHandling,
      }),
    });
    return await response.json();
  }

  // Fallback: deep link for single contact
  return await sendViaDeepLink(contactData);
}

/**
 * Send batch contacts to PersonalFLOW via HTTP
 */
export async function sendBatchContacts(
  contacts,
  duplicateHandling = 'skip'
) {
  const health = await checkHealth();

  if (health.connected) {
    const headers = await getAuthHeaders();
    const response = await fetchWithTimeout(
      apiUrl(health.port, '/contacts/batch'),
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          contacts,
          duplicate_handling: duplicateHandling,
        }),
      }
    );
    return await response.json();
  }

  // No HTTP — queue contacts and launch app via deep link
  await queueContacts(contacts);
  launchApp();
  return {
    success: true,
    data: {
      imported: 0,
      skipped: 0,
      results: contacts.map((c) => ({
        name: `${c.first_name} ${c.last_name}`,
        status: 'queued',
      })),
    },
    queued: true,
  };
}

/**
 * Check if contact exists by LinkedIn URL
 */
export async function checkDuplicate(linkedinUrl) {
  const health = await checkHealth();
  if (!health.connected) return { exists: false };

  try {
    const headers = await getAuthHeaders();
    const response = await fetchWithTimeout(
      apiUrl(
        health.port,
        `/check?linkedin_url=${encodeURIComponent(linkedinUrl)}`
      ),
      { method: 'GET', headers }
    );
    return await response.json();
  } catch {
    return { exists: false };
  }
}

/**
 * Send contact via deep link (launches PersonalFLOW if not running)
 */
async function sendViaDeepLink(contactData) {
  const encoded = btoa(JSON.stringify(contactData))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const deepLink = `${DEEP_LINK_SCHEME}://linkedin/import?data=${encoded}`;

  // Open deep link (launches PersonalFLOW)
  chrome.tabs.create({ url: deepLink, active: false }, (tab) => {
    // Close the tab after a short delay (deep link opens the app)
    setTimeout(() => {
      if (tab.id) chrome.tabs.remove(tab.id);
    }, 1000);
  });

  // Also queue the contact locally for sync
  await queueContacts([contactData]);

  return {
    success: true,
    data: { is_new: true },
    launched_app: true,
    queued: true,
  };
}

/**
 * Launch PersonalFLOW via deep link (no data)
 */
export function launchApp() {
  chrome.tabs.create(
    { url: `${DEEP_LINK_SCHEME}://launch`, active: false },
    (tab) => {
      setTimeout(() => {
        if (tab.id) chrome.tabs.remove(tab.id);
      }, 1000);
    }
  );
}

/**
 * Queue contacts for later sync (when PersonalFLOW comes online)
 */
async function queueContacts(contacts) {
  const result = await chrome.storage.local.get(STORAGE_KEYS.QUEUE);
  const queue = result[STORAGE_KEYS.QUEUE] || [];
  const newQueue = [...queue, ...contacts].slice(-MAX_QUEUE_SIZE);
  await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: newQueue });
}

/**
 * Get queued contacts
 */
export async function getQueue() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.QUEUE);
  return result[STORAGE_KEYS.QUEUE] || [];
}

/**
 * Sync queued contacts (called when PersonalFLOW comes online)
 */
export async function syncQueue() {
  const queue = await getQueue();
  if (queue.length === 0) return { synced: 0 };

  const health = await checkHealth();
  if (!health.connected)
    return { synced: 0, error: 'PersonalFLOW not connected' };

  const result = await sendBatchContacts(queue, 'skip');
  if (result.success && !result.queued) {
    // Clear queue on successful sync
    await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: [] });
    return { synced: queue.length };
  }

  return { synced: 0, error: 'Sync failed' };
}
