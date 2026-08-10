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
 * Machine-readable refusal code the app returns (HTTP 403) when the user has
 * not explicitly allowed Chrome-extension contact capture in PersonalFLOW.
 * Must stay in sync with `CAPTURE_CONSENT_REQUIRED_CODE` in
 * src/plugins/linkedin/server/captureConsentGate.ts.
 *
 * This is a DELIBERATE refusal, not an offline blip: it will never succeed on
 * retry until the user acts, so nothing that hits it is queued for sync.
 */
export const CONSENT_REQUIRED_CODE = 'consent_required';

/** Actionable copy shown to the user whenever capture is refused. */
export const CONSENT_REQUIRED_MESSAGE =
  'PersonalFLOW has not been allowed to capture LinkedIn contacts yet. ' +
  'Open PersonalFLOW → Settings → Integrations → LinkedIn to allow contact capture.';

/** True when an HTTP response + parsed body is the app's consent refusal. */
export function isConsentRefusal(response, payload) {
  return response?.status === 403 && payload?.code === CONSENT_REQUIRED_CODE;
}

/**
 * Uniform refusal object. Every caller returns this shape so the popup can
 * branch on one flag instead of sniffing status codes, and so no code path
 * mistakes a refusal for a transient failure worth queueing.
 */
function consentRefusal(extra = {}) {
  return {
    success: false,
    consent_required: true,
    code: CONSENT_REQUIRED_CODE,
    error: CONSENT_REQUIRED_MESSAGE,
    ...extra,
  };
}

/** Parse a JSON body defensively — a refusal must never throw. */
async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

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
 * Clear the stored auth token (e.g. after a 401 indicating the app restarted)
 */
async function clearAuthToken() {
  await chrome.storage.local.remove(STORAGE_KEYS.AUTH_TOKEN);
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
 * Perform an authenticated fetch. On 401 (stale token after app restart),
 * automatically fetches a fresh token and retries the request once.
 */
async function authenticatedFetch(port, path, options = {}) {
  const headers = await getAuthHeaders();
  const url = apiUrl(port, path);
  const response = await fetchWithTimeout(url, { ...options, headers });

  if (response.status === 401) {
    // Token is stale — app likely restarted. Fetch a fresh one and retry.
    await clearAuthToken();
    const newToken = await fetchAuthToken(port);
    if (newToken) {
      const retryHeaders = { ...headers, 'X-PF-Token': newToken };
      return await fetchWithTimeout(url, { ...options, headers: retryHeaders });
    }
  }

  return response;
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
      // Always refresh the auth token on successful health check.
      // The app generates a new token on each launch, so a cached
      // token from a previous session will be stale.
      await fetchAuthToken(port);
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
        await fetchAuthToken(fallbackPort);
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
    const response = await authenticatedFetch(health.port, '/contact', {
      method: 'POST',
      body: JSON.stringify({
        contact_data: contactData,
        duplicate_handling: duplicateHandling,
      }),
    });
    const payload = await readJson(response);
    // Refused for lack of consent: surface it, do NOT queue and do NOT fall
    // back to the deep link — the app is reachable and said no on purpose.
    if (isConsentRefusal(response, payload)) return consentRefusal();
    return payload;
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
    const response = await authenticatedFetch(health.port, '/contacts/batch', {
      method: 'POST',
      body: JSON.stringify({
        contacts,
        duplicate_handling: duplicateHandling,
      }),
    });
    const payload = await readJson(response);
    // Deliberate refusal — never queue it for a retry that cannot succeed.
    if (isConsentRefusal(response, payload)) return consentRefusal();
    return payload;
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
 * Look up an existing contact by first + last name
 * Returns { found: true, contact: {...} } or { found: false }
 */
export async function lookupContact(firstName, lastName) {
  const health = await checkHealth();
  if (!health.connected) return { found: false };

  try {
    const params = new URLSearchParams({
      first_name: firstName,
      last_name: lastName,
    });
    const response = await authenticatedFetch(
      health.port,
      `/lookup?${params.toString()}`,
      { method: 'GET' }
    );
    const payload = await readJson(response);
    if (isConsentRefusal(response, payload)) {
      return consentRefusal({ found: false });
    }
    return payload;
  } catch {
    return { found: false };
  }
}

/**
 * Update an existing contact by ID
 * Returns { success, data: { contact, updated } }
 */
export async function updateContact(contactId, contactData) {
  const health = await checkHealth();
  if (!health.connected) {
    return { success: false, error: 'PersonalFLOW not connected' };
  }

  const response = await authenticatedFetch(
    health.port,
    `/contact/${contactId}`,
    {
      method: 'PUT',
      body: JSON.stringify(contactData),
    }
  );
  const payload = await readJson(response);
  if (isConsentRefusal(response, payload)) return consentRefusal();
  return payload;
}

/**
 * Check if contact exists by LinkedIn URL
 */
export async function checkDuplicate(linkedinUrl) {
  const health = await checkHealth();
  if (!health.connected) return { exists: false };

  try {
    const response = await authenticatedFetch(
      health.port,
      `/check?linkedin_url=${encodeURIComponent(linkedinUrl)}`,
      { method: 'GET' }
    );
    const payload = await readJson(response);
    if (isConsentRefusal(response, payload)) {
      return consentRefusal({ exists: false });
    }
    return payload;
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

  // Capture is refused on purpose. Keep the queue (the user may allow capture
  // later) but report the refusal instead of a generic "Sync failed", and let
  // the caller stop treating this as a retryable transport error.
  if (result.consent_required) {
    return {
      synced: 0,
      consent_required: true,
      error: CONSENT_REQUIRED_MESSAGE,
    };
  }

  if (result.success && !result.queued) {
    // Clear queue on successful sync
    await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: [] });
    return { synced: queue.length };
  }

  return { synced: 0, error: 'Sync failed' };
}
