// extensions/linkedin/options/options.js
import { checkHealth, getQueue, syncQueue } from '../utils/api-client.js';
import { STORAGE_KEYS } from '../utils/constants.js';

const portInput = document.getElementById('port');
const autoTagCheckbox = document.getElementById('auto-tag');
const defaultTagInput = document.getElementById('default-tag');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const queueCount = document.getElementById('queue-count');
const pfVersion = document.getElementById('pf-version');
const savedMsg = document.getElementById('saved-msg');

// Load saved settings
async function loadSettings() {
  const result = await chrome.storage.local.get([
    STORAGE_KEYS.PORT,
    STORAGE_KEYS.AUTO_TAG,
    STORAGE_KEYS.DEFAULT_TAG,
  ]);

  portInput.value = result[STORAGE_KEYS.PORT] || 8080;
  autoTagCheckbox.checked = result[STORAGE_KEYS.AUTO_TAG] !== false;
  defaultTagInput.value =
    result[STORAGE_KEYS.DEFAULT_TAG] || 'linkedin-import';
}

// Save settings on change
function saveSettings() {
  chrome.storage.local.set({
    [STORAGE_KEYS.PORT]: parseInt(portInput.value) || 8080,
    [STORAGE_KEYS.AUTO_TAG]: autoTagCheckbox.checked,
    [STORAGE_KEYS.DEFAULT_TAG]: defaultTagInput.value || 'linkedin-import',
  });

  savedMsg.classList.add('show');
  setTimeout(() => savedMsg.classList.remove('show'), 2000);
}

// Check connection
async function updateStatus() {
  const health = await checkHealth();
  if (health.connected) {
    statusDot.className = 'dot dot-green';
    statusText.textContent = `Connected (port ${health.port})`;
    pfVersion.textContent = `PersonalFLOW ${health.version} detected`;
  } else {
    statusDot.className = 'dot dot-red';
    statusText.textContent = 'Not connected';
    pfVersion.textContent = '';
  }
}

// Update queue count
async function updateQueue() {
  const queue = await getQueue();
  queueCount.textContent = queue.length;
}

// Event listeners
portInput.addEventListener('change', saveSettings);
autoTagCheckbox.addEventListener('change', saveSettings);
defaultTagInput.addEventListener('change', saveSettings);

document.getElementById('btn-sync').addEventListener('click', async () => {
  const result = await syncQueue();
  await updateQueue();
  if (result.synced > 0) {
    alert(`Synced ${result.synced} contacts`);
  } else {
    alert(result.error || 'Nothing to sync');
  }
});

document
  .getElementById('btn-clear')
  .addEventListener('click', async () => {
    await chrome.storage.local.set({ [STORAGE_KEYS.QUEUE]: [] });
    await updateQueue();
  });

// Initialize
loadSettings();
updateStatus();
updateQueue();
