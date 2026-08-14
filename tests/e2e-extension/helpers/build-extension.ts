// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Build a test-only copy of the LinkedIn Chrome extension.
 *
 * Copies extensions/linkedin/ into tests/e2e-extension/.build/linkedin/ and
 * patches manifest.json so host permissions also match a local fixture page
 * instead of only https://www.linkedin.com/*.
 *
 * The extension declares no `content_scripts`: content/extractor.js is injected
 * on demand via chrome.scripting.executeScript from the service worker. Host
 * permissions are therefore the only manifest surface this harness has to widen
 * for the fixture origin.
 *
 * The patch is deliberately narrow: if the source manifest stops containing
 * the expected strings, patching throws — we'd rather fail loudly than
 * silently diverge from the shipped extension.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..', '..');
const SOURCE_EXTENSION_DIR = resolve(REPO_ROOT, 'extensions', 'linkedin');
const BUILD_ROOT = resolve(REPO_ROOT, 'tests', 'e2e-extension', '.build');
const BUILD_EXTENSION_DIR = resolve(BUILD_ROOT, 'linkedin');

const EXPECTED_LINKEDIN_HOST_PERMISSION = 'https://www.linkedin.com/*';
const FIXTURE_HOST_PERMISSIONS = ['http://127.0.0.1/*', 'http://localhost/*'];

/**
 * Source lines that gate behavior on the linkedin.com hostname. Each entry is
 * rewritten to additionally accept http://localhost/... so the extension can
 * run against fixture pages served by Playwright. The `expected` string must
 * appear verbatim in the source file, otherwise the patch throws.
 */
interface SourcePatch {
  relativePath: string;
  expected: string;
  replacement: string;
}

const SOURCE_PATCHES: SourcePatch[] = [
  {
    // extractor.js — isProfilePage()
    relativePath: 'content/extractor.js',
    expected:
      'return /linkedin\\.com\\/in\\/[^/]+/.test(window.location.href);',
    replacement:
      'return /(linkedin\\.com|localhost(?::\\d+)?|127\\.0\\.0\\.1(?::\\d+)?)\\/in\\/[^/]+/.test(window.location.href);',
  },
  {
    // extractor.js — isNetworkPage()
    relativePath: 'content/extractor.js',
    expected: 'return /linkedin\\.com\\/mynetwork/.test(window.location.href);',
    replacement:
      'return /(linkedin\\.com|localhost(?::\\d+)?|127\\.0\\.0\\.1(?::\\d+)?)\\/mynetwork/.test(window.location.href);',
  },
  {
    // popup.js — active tab gate
    relativePath: 'popup/popup.js',
    expected: "if (!tab?.url?.includes('linkedin.com')) {",
    replacement:
      "if (!tab?.url?.includes('linkedin.com') && !tab?.url?.includes('localhost') && !tab?.url?.includes('127.0.0.1')) {",
  },
  {
    // constants.js — clear FALLBACK_PORTS in the test build so checkHealth
    // does not latch onto a developer's live PersonalFLOW app running on
    // 8080/8081/8082 when the e2e harness is stopped. Tests configure the
    // exact harness port via chrome.storage.local.pf_port.
    relativePath: 'utils/constants.js',
    expected: 'export const FALLBACK_PORTS = [8080, 8081, 8082];',
    replacement: 'export const FALLBACK_PORTS = [];',
  },
];

export interface BuildResult {
  buildPath: string;
}

export function buildTestExtension(): BuildResult {
  if (!existsSync(SOURCE_EXTENSION_DIR)) {
    throw new Error(`Source extension not found at ${SOURCE_EXTENSION_DIR}`);
  }

  // Clean and copy
  rmSync(BUILD_EXTENSION_DIR, { recursive: true, force: true });
  mkdirSync(BUILD_ROOT, { recursive: true });
  cpSync(SOURCE_EXTENSION_DIR, BUILD_EXTENSION_DIR, { recursive: true });

  const manifestPath = resolve(BUILD_EXTENSION_DIR, 'manifest.json');
  const manifestRaw = readFileSync(manifestPath, 'utf-8');
  const manifest = JSON.parse(manifestRaw);

  // Assert expected pre-patch shape — loud failure if the extension is
  // reorganised.
  //
  // The extension injects content/extractor.js on demand via
  // chrome.scripting.executeScript and declares no content_scripts. If a
  // content_scripts block reappears, the injection model has changed and the
  // fixture-origin patching below is no longer sufficient on its own.
  if (manifest.content_scripts !== undefined) {
    throw new Error(
      'manifest.content_scripts reappeared — the extension is expected to inject ' +
        'via chrome.scripting.executeScript. Update build-extension.ts to match ' +
        'the current extension.'
    );
  }
  if (!Array.isArray(manifest.host_permissions)) {
    throw new Error('manifest.host_permissions is missing');
  }
  if (!manifest.host_permissions.includes(EXPECTED_LINKEDIN_HOST_PERMISSION)) {
    throw new Error(
      `manifest.host_permissions does not contain ${EXPECTED_LINKEDIN_HOST_PERMISSION}. ` +
        'Update build-extension.ts to match the current extension.'
    );
  }

  // Patch: widen host_permissions to allow the local fixture page, so
  // executeScript can inject into it. Keep existing entries so the extension
  // still works against linkedin.com when loaded manually.
  for (const permission of FIXTURE_HOST_PERMISSIONS) {
    if (!manifest.host_permissions.includes(permission)) {
      manifest.host_permissions.push(permission);
    }
  }

  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  // Apply source-level patches so the extension accepts our fixture hostname.
  for (const patch of SOURCE_PATCHES) {
    const filePath = resolve(BUILD_EXTENSION_DIR, patch.relativePath);
    const source = readFileSync(filePath, 'utf-8');
    if (!source.includes(patch.expected)) {
      throw new Error(
        `Expected to find the following line in ${patch.relativePath} for test-build patching but it was absent: ${patch.expected}`
      );
    }
    writeFileSync(filePath, source.replace(patch.expected, patch.replacement));
  }

  // Append a test-only bridge so Playwright `worker.evaluate()` can call
  // sendContact / getQueue / syncQueue on the service worker. MV3 service
  // workers disallow dynamic import(), so we expose them via globalThis at
  // load time.
  const swPath = resolve(BUILD_EXTENSION_DIR, 'background/service-worker.js');
  const swSource = readFileSync(swPath, 'utf-8');
  const testBridge = `
// --- test-only bridge (added by tests/e2e-extension/helpers/build-extension.ts) ---
import {
  sendContact as __pfSendContact,
  lookupContact as __pfLookupContact,
  updateContact as __pfUpdateContact,
} from '../utils/api-client.js';
globalThis.__pfTest = {
  sendContact: __pfSendContact,
  lookupContact: __pfLookupContact,
  updateContact: __pfUpdateContact,
  getQueue,
  syncQueue,
  checkHealth,
};
`;
  writeFileSync(swPath, swSource + testBridge);

  return { buildPath: BUILD_EXTENSION_DIR };
}

// Allow direct CLI invocation (`tsx tests/e2e-extension/helpers/build-extension.ts`)
if (import.meta.url === `file://${process.argv[1]}`) {
  const { buildPath } = buildTestExtension();
  console.log(`Test extension built at ${buildPath}`);
}
