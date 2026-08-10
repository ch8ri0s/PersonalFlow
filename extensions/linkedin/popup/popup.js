// extensions/linkedin/popup/popup.js
/**
 * Popup Logic
 * Coordinates between content script extraction, API client, and UI states.
 */

import {
  checkHealth,
  sendContact,
  sendBatchContacts,
  launchApp,
  getQueue,
  lookupContact,
  updateContact,
  checkDuplicate,
  CONSENT_REQUIRED_MESSAGE,
} from '../utils/api-client.js';
import {
  computeUpdatePreview,
  normalizeStoredContact,
  matchedDisplayName,
  isCaptureBlocked,
} from './popup-logic.js';

// DOM references
const states = {
  notLinkedin: document.getElementById('state-not-linkedin'),
  offline: document.getElementById('state-offline'),
  loading: document.getElementById('state-loading'),
  error: document.getElementById('state-error'),
  profile: document.getElementById('state-profile'),
  network: document.getElementById('state-network'),
  success: document.getElementById('state-success'),
};

const connectionStatus = document.getElementById('connection-status');
const errorMessage = document.getElementById('error-message');
const successMessage = document.getElementById('success-message');
const queueBadge = document.getElementById('queue-badge');

// Current state
let currentContactData = null;
let networkContacts = [];
let existingContactId = null;
let matchedContact = null;

/**
 * Show a specific state, hide all others
 */
function showState(stateName) {
  Object.entries(states).forEach(([name, el]) => {
    el.hidden = name !== stateName;
  });
  // Retry is meaningful for transient failures only; `showCaptureBlocked()`
  // re-hides it after calling us.
  const retry = document.getElementById('btn-retry');
  if (retry) retry.hidden = false;
}

/**
 * Show PersonalFLOW's deliberate refusal to capture contacts (no in-app
 * consent yet). Distinct from a generic failure in two ways the user can act
 * on: the copy says exactly where to go, and Retry is hidden — retrying can
 * never succeed until the user allows capture in the app.
 */
function showCaptureBlocked() {
  errorMessage.textContent = CONSENT_REQUIRED_MESSAGE;
  showState('error');
  const retry = document.getElementById('btn-retry');
  if (retry) retry.hidden = true;
}

/**
 * Update connection status badge
 */
function setConnectionStatus(status, text) {
  connectionStatus.className = `status-badge status-${status}`;
  connectionStatus.querySelector('.status-text').textContent = text;
}

/**
 * Initialize popup
 */
async function init() {
  showState('loading');

  const health = await checkHealth();
  setConnectionStatus(
    health.connected ? 'connected' : 'offline',
    health.connected ? `Connected (${health.port})` : 'Offline'
  );

  const queue = await getQueue();
  if (queue.length > 0) {
    queueBadge.textContent = `${queue.length} queued`;
    queueBadge.hidden = false;
  }

  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  if (!tab?.url?.includes('linkedin.com')) {
    showState('notLinkedin');
    return;
  }

  try {
    const result = await chrome.runtime.sendMessage({
      type: 'EXTRACT_PROFILE',
      tabId: tab.id,
    });
    // The service worker returns undefined if it has no listener / the
    // message port closed (e.g. not a LinkedIn context). Guard so we show
    // the notLinkedin state instead of throwing on `result.type`.
    if (!result) {
      showState('notLinkedin');
      return;
    }
    await handleExtractResult(result);
  } catch (err) {
    errorMessage.textContent = err.message || 'Failed to extract data';
    showState('error');
  }
}

/**
 * Dispatch the EXTRACT_PROFILE response to the right UI state.
 */
async function handleExtractResult(result) {
  if (result.type === 'profile' && result.data) {
    await handleProfileResult(result.data);
  } else if (result.type === 'network' && result.data) {
    networkContacts = result.data;
    populateNetworkList(result.data);
    showState('network');
  } else if (result.type === 'error') {
    errorMessage.textContent =
      result.error || 'Failed to extract profile data';
    showState('error');
  } else {
    // type === 'unsupported' — not a profile or network page
    showState('notLinkedin');
  }
}

/**
 * Populate the profile form and enter update mode when the captured profile
 * matches an existing contact.
 */
async function handleProfileResult(data) {
  currentContactData = data;
  populateProfileForm(data);

  const { matched, blocked } = await resolveMatchedContact(data);

  // The very first knowledge-graph call already told us capture is refused —
  // say so now instead of letting the user fill in a form that cannot save.
  if (blocked) {
    showCaptureBlocked();
    return;
  }

  if (matched) {
    enterUpdateMode(matched, data);
  }

  showState('profile');
}

/**
 * Look up an existing contact for the captured profile — by canonical
 * LinkedIn URL first (authoritative), falling back to name.
 *
 * Returns `{ matched, blocked }`: `matched` is the existing contact or null
 * (lookup failures fall through to the create flow), and `blocked` is true
 * only when PersonalFLOW refused for lack of capture consent — a deliberate
 * refusal that must surface, not degrade silently into "no match".
 */
async function resolveMatchedContact(data) {
  if (data.linkedin_url) {
    try {
      const check = await checkDuplicate(data.linkedin_url);
      if (isCaptureBlocked(check)) return { matched: null, blocked: true };
      if (check.exists && check.contact?.id) {
        return { matched: check.contact, blocked: false };
      }
    } catch {
      // Duplicate check failed — fall back to normal create flow
    }
    return { matched: null, blocked: false };
  }

  if (data.first_name && data.last_name) {
    try {
      const lookup = await lookupContact(data.first_name, data.last_name);
      if (isCaptureBlocked(lookup)) return { matched: null, blocked: true };
      if (lookup.found && lookup.contact?.id) {
        return { matched: lookup.contact, blocked: false };
      }
    } catch {
      // Lookup failed — fall back to normal create flow
    }
  }

  return { matched: null, blocked: false };
}

/**
 * Populate profile form with extracted data
 */
function populateProfileForm(data) {
  const fields = [
    'first_name',
    'last_name',
    'job_title',
    'company',
    'email',
    'phone',
    'location',
    'linkedin_url',
    'profile_photo_url',
    'company_logo_url',
  ];

  fields.forEach((field) => {
    const input = document.getElementById(field);
    if (input && data[field]) {
      input.value = data[field];
    }
  });

  // Highlight missing optional fields
  ['email', 'phone', 'company'].forEach((field) => {
    const input = document.getElementById(field);
    if (input && !data[field]) {
      input.classList.add('field-missing');
      input.placeholder = 'Not found — add manually';
    }
  });
}

/**
 * Populate network contact list
 */
function populateNetworkList(contacts) {
  const list = document.getElementById('network-list');
  const countEl = document.getElementById('network-count');
  countEl.textContent = `${contacts.length} contacts`;

  list.innerHTML = '';

  contacts.forEach((contact, index) => {
    const item = document.createElement('div');
    item.className = 'network-item';
    item.dataset.index = index;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'network-checkbox';
    checkbox.dataset.index = index;
    checkbox.checked = true;

    const info = document.createElement('div');
    info.className = 'network-item-info';

    const nameDiv = document.createElement('div');
    nameDiv.className = 'network-item-name';
    nameDiv.textContent = `${contact.first_name} ${contact.last_name}`;

    const headlineDiv = document.createElement('div');
    headlineDiv.className = 'network-item-headline';
    headlineDiv.textContent = contact.headline || '';

    info.appendChild(nameDiv);
    info.appendChild(headlineDiv);
    item.appendChild(checkbox);
    item.appendChild(info);

    list.appendChild(item);
  });

  updateBatchButton();
}

/**
 * Get selected network contacts
 */
function getSelectedContacts() {
  const checkboxes = document.querySelectorAll('.network-checkbox:checked');
  return Array.from(checkboxes).map(
    (cb) => networkContacts[parseInt(cb.dataset.index)]
  );
}

/**
 * Update batch save button text
 */
function updateBatchButton() {
  const selected = getSelectedContacts();
  const btn = document.getElementById('btn-save-batch');
  btn.textContent = `Save ${selected.length} contacts`;
  btn.disabled = selected.length === 0;
}

/**
 * Read form data from profile form
 */
function readFormData() {
  const form = document.getElementById('contact-form');
  const formData = new FormData(form);
  const data = {};

  for (const [key, value] of formData.entries()) {
    if (value) data[key] = value;
  }

  return data;
}

/**
 * Enter update mode for a matched existing contact: stash the match,
 * flip the UI into update mode, and render the field-change preview.
 */
function enterUpdateMode(contact, captured) {
  matchedContact = normalizeStoredContact(contact);
  existingContactId = contact.id;
  setUpdateMode(true);
  renderUpdatePreview(captured, matchedContact);
}

/**
 * Toggle between update mode and create mode
 */
function setUpdateMode(isUpdate) {
  const banner = document.getElementById('existing-contact-banner');
  const bannerText = document.getElementById('existing-banner-text');
  const btnSave = document.getElementById('btn-save');
  const btnSaveNew = document.getElementById('btn-save-new');
  const preview = document.getElementById('update-preview');

  banner.hidden = !isUpdate;

  if (isUpdate) {
    const name = matchedDisplayName(matchedContact);
    btnSave.textContent = name ? `Update ${name}` : 'Update in PersonalFLOW';
    bannerText.textContent = name
      ? `${name} is already in PersonalFLOW — saving will update them.`
      : 'This contact is already in PersonalFLOW — saving will update them.';
  } else {
    btnSave.textContent = 'Save to PersonalFLOW';
  }

  btnSaveNew.hidden = !isUpdate;
  preview.hidden = !isUpdate;

  if (!isUpdate) {
    preview.innerHTML = '';
    matchedContact = null;
  }
}

/**
 * Render the list of fields that will change if the current form data
 * is saved over the matched stored contact.
 */
function renderUpdatePreview(captured, stored) {
  const preview = document.getElementById('update-preview');
  const rows = computeUpdatePreview(captured, stored);

  preview.innerHTML = '';

  if (rows.length === 0) {
    const li = document.createElement('li');
    li.textContent = 'No field changes — email/phone additions still apply.';
    preview.appendChild(li);
    return;
  }

  rows.forEach(({ label, from, to }) => {
    const li = document.createElement('li');
    li.textContent = `${label}: ${from || '—'} → ${to}`;
    preview.appendChild(li);
  });
}

/**
 * Handle save contact
 */
async function handleSaveContact(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-save');
  // Double-click / double-submit guard: ignore while a save is in flight.
  if (btn.classList.contains('loading')) return;
  const isUpdate = !!existingContactId;
  btn.classList.add('loading');
  btn.textContent = isUpdate ? 'Updating...' : 'Saving...';

  try {
    const contactData = readFormData();
    normalizeContactMethods(contactData);

    if (isUpdate) {
      await saveExistingContact(contactData);
      return;
    }

    const result = await sendContact(contactData, 'check');
    handleCreateResult(result, contactData);
  } catch (err) {
    errorMessage.textContent = err.message || 'Save failed';
    showState('error');
  } finally {
    btn.classList.remove('loading');
    setUpdateMode(!!existingContactId);
  }
}

/** Move singular email/phone into the backend's array shape. */
function normalizeContactMethods(contactData) {
  if (contactData.email) {
    contactData.emails = [contactData.email];
    delete contactData.email;
  }
  if (contactData.phone) {
    contactData.phones = [contactData.phone];
    delete contactData.phone;
  }
}

/** PUT an update to the matched contact and show the outcome. */
async function saveExistingContact(contactData) {
  const result = await updateContact(existingContactId, contactData);
  if (isCaptureBlocked(result)) {
    showCaptureBlocked();
    return;
  }
  if (result.success) {
    successMessage.textContent = `${contactData.first_name} ${contactData.last_name} updated!`;
    // Clear the match so the finally-block `setUpdateMode(!!existingContactId)`
    // in handleSaveContact doesn't re-arm update mode over the success screen.
    existingContactId = null;
    matchedContact = null;
    showState('success');
  } else {
    errorMessage.textContent = result.error || 'Update failed';
    showState('error');
  }
}

/** Map a create/check response to the right success / update / error state. */
function handleCreateResult(result, contactData) {
  const fullName = `${contactData.first_name} ${contactData.last_name}`;

  // Checked FIRST: a refusal must never be reported as a generic save
  // failure, and must never be queued as if the app were offline.
  if (isCaptureBlocked(result)) {
    showCaptureBlocked();
    return;
  }

  if (result.queued) {
    successMessage.textContent = `${contactData.first_name} queued — PersonalFLOW launching...`;
    showState('success');
    return;
  }

  if (result.success && result.data?.is_new) {
    successMessage.textContent = `${fullName} saved!`;
    showState('success');
    return;
  }

  if (result.success && result.data?.duplicates_found?.length > 0) {
    const dup = result.data.duplicates_found[0];
    if (dup?.id) {
      enterUpdateMode(dup, contactData);
    } else {
      errorMessage.textContent =
        'A possible duplicate exists — open PersonalFLOW to review.';
      showState('error');
    }
    return;
  }

  if (result.success && result.data?.was_merged) {
    successMessage.textContent = `${contactData.first_name} merged with existing contact.`;
    showState('success');
    return;
  }

  errorMessage.textContent = result.error || 'Save failed';
  showState('error');
}

/**
 * Handle batch save
 */
async function handleBatchSave() {
  const btn = document.getElementById('btn-save-batch');
  btn.classList.add('loading');

  try {
    const selected = getSelectedContacts();
    const result = await sendBatchContacts(selected, 'skip');

    if (isCaptureBlocked(result)) {
      showCaptureBlocked();
    } else if (result.success) {
      const imported = result.data.imported || 0;
      const skipped = result.data.skipped || 0;
      successMessage.textContent = `${imported} saved, ${skipped} skipped.`;
      showState('success');
    } else {
      errorMessage.textContent = result.error || 'Batch save failed';
      showState('error');
    }
  } catch (err) {
    errorMessage.textContent = err.message || 'Batch save failed';
    showState('error');
  } finally {
    btn.classList.remove('loading');
  }
}

// --- Event Listeners ---

document
  .getElementById('contact-form')
  .addEventListener('submit', handleSaveContact);
document
  .getElementById('contact-form')
  .addEventListener('input', () => {
    if (existingContactId && matchedContact) {
      renderUpdatePreview(readFormData(), matchedContact);
    }
  });
document
  .getElementById('btn-save-batch')
  .addEventListener('click', handleBatchSave);
document
  .getElementById('btn-launch')
  .addEventListener('click', () => launchApp());
document.getElementById('btn-retry').addEventListener('click', init);
document
  .getElementById('btn-done')
  .addEventListener('click', () => window.close());
document.getElementById('btn-options').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

// Save as new contact (bypasses update mode)
document
  .getElementById('btn-save-new')
  .addEventListener('click', async () => {
    const btn = document.getElementById('btn-save-new');
    btn.classList.add('loading');
    try {
      existingContactId = null;
      setUpdateMode(false);
      const contactData = readFormData();
      if (contactData.email) {
        contactData.emails = [contactData.email];
        delete contactData.email;
      }
      if (contactData.phone) {
        contactData.phones = [contactData.phone];
        delete contactData.phone;
      }
      const result = await sendContact(contactData, 'create_anyway');
      if (isCaptureBlocked(result)) {
        showCaptureBlocked();
      } else if (result.success) {
        successMessage.textContent = `${contactData.first_name} ${contactData.last_name} saved!`;
        showState('success');
      } else {
        errorMessage.textContent = result.error || 'Save failed';
        showState('error');
      }
    } catch (err) {
      errorMessage.textContent = err.message || 'Save failed';
      showState('error');
    } finally {
      btn.classList.remove('loading');
    }
  });

// Select all checkbox
document.getElementById('select-all').addEventListener('change', (e) => {
  document.querySelectorAll('.network-checkbox').forEach((cb) => {
    cb.checked = e.target.checked;
  });
  updateBatchButton();
});

// Network checkbox changes
document.getElementById('network-list').addEventListener('change', () => {
  updateBatchButton();
});

// Initialize
init();
