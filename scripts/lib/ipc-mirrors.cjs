// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC mirror extraction.
 *
 * PersonalFLOW keeps the same IPC channel name in three places that must
 * agree (see `src/electron/CLAUDE.md`):
 *
 *   1. the renderer contract  — `src/renderer/src/ipc/operations/*.ts`
 *   2. the handler registry   — `factory.register({ channel: '…' })` in main
 *   3. the preload allowlist  — prefixes in `channelRegistry.ts`
 *
 * When they drift, nothing throws at build time: a renderer call to an
 * unregistered channel resolves to `{ success: false, code: 'IPC_ERROR' }`
 * (see `createIPCClient.ts`), so the feature fails silently. This module
 * extracts each mirror so a CI guard can compare them.
 *
 * Extraction is deliberately textual rather than type-driven: the renderer
 * contract is documentation-only (interfaces, erased at runtime) and the
 * handlers are registered through a factory, so there is no single runtime
 * value to inspect.
 *
 * Consumed by `scripts/validate-ipc-contracts.cjs` (CLI) and
 * `tests/unit/electron/ipc-contract-mirrors.test.ts` (CI gate).
 */

const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.join(__dirname, '..', '..');
const OPERATIONS_DIR = path.join(
  REPO_ROOT,
  'src/renderer/src/ipc/operations'
);
const SRC_DIR = path.join(REPO_ROOT, 'src');
const BASELINE_FILE = path.join(REPO_ROOT, 'ipc-mirror-baseline.json');

/**
 * Doc-comment channel markers that are templates rather than real channels.
 * The renderer contract documents some families generically, e.g.
 * `Channel: contact:quick:METHOD`, where METHOD is substituted at call time.
 * These name no single channel, so they are not comparable.
 */
function isTemplateMarker(channel) {
  return (
    channel.includes('METHOD') ||
    channel.includes('${') ||
    channel.startsWith('window.')
  );
}

/** Trailing prose punctuation on a `Channel:` marker is not part of the name. */
const TRAILING_PUNCTUATION = '.,;)';
function normalizeChannel(channel) {
  // Scanned rather than matched with /[.,;)]+$/: an anchored one-or-more
  // quantifier backtracks super-linearly on adversarial input, and a plain
  // scan is both linear and easier to read.
  let end = channel.length;
  while (end > 0 && TRAILING_PUNCTUATION.includes(channel[end - 1])) {
    end -= 1;
  }
  return channel.slice(0, end);
}

function walkSourceFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!/node_modules|__tests__|__mocks__|\.git/.test(full)) {
        walkSourceFiles(full, acc);
      }
    } else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) {
      acc.push(full);
    }
  }
  return acc;
}

/**
 * Channels the renderer says it can call.
 *
 * Source of truth is the `Channel: <name>` doc-comment marker above each
 * operation in the renderer IPC contract. Returns Map<channel, "file:line">.
 */
function extractDeclaredChannels() {
  const declared = new Map();
  const files = fs
    .readdirSync(OPERATIONS_DIR)
    .filter((f) => f.endsWith('.ts') && f !== 'index.ts');

  for (const file of files) {
    const lines = fs
      .readFileSync(path.join(OPERATIONS_DIR, file), 'utf8')
      .split('\n');
    lines.forEach((line, i) => {
      // Trim first so the pattern can be anchored on `*` with no leading
      // variable-length whitespace group to backtrack over.
      const trimmed = line.trim();
      if (!trimmed.startsWith('*')) return;
      const match = trimmed.match(/^\*\s*Channel:\s*(\S+)/);
      if (!match) return;
      const channel = normalizeChannel(match[1]);
      if (isTemplateMarker(channel)) return;
      if (!declared.has(channel)) {
        declared.set(channel, `${file}:${i + 1}`);
      }
    });
  }
  return declared;
}

/**
 * Channels the main process actually serves.
 *
 * Covers both the factory pattern (`factory.register({ channel: '…' })`,
 * used by `handlers/migrated/**` and the plugins) and any surviving raw
 * `ipcMain.handle('…')` call. Returns Map<channel, "relative/path.ts:line">.
 */
function extractRegisteredChannels() {
  const registered = new Map();

  for (const file of walkSourceFiles(SRC_DIR)) {
    const content = fs.readFileSync(file, 'utf8');
    const relative = path.relative(REPO_ROOT, file);

    const patterns = [
      /channel:\s*['"]([^'"]+)['"]/g,
      /ipcMain\.handle\(\s*['"]([^'"]+)['"]/g,
    ];

    for (const pattern of patterns) {
      for (const match of content.matchAll(pattern)) {
        const channel = match[1];
        if (registered.has(channel)) continue;
        const line = content.substring(0, match.index).split('\n').length;
        registered.set(channel, `${relative}:${line}`);
      }
    }
  }
  return registered;
}

/**
 * Renderer-declared channels with no main-process handler.
 *
 * This is the direction that produces silent user-facing breakage, so it is
 * the direction the CI gate enforces. Returns [{ channel, location }] sorted
 * by channel.
 */
function findUnservedChannels() {
  const declared = extractDeclaredChannels();
  const registered = extractRegisteredChannels();

  return [...declared.entries()]
    .filter(([channel]) => !registered.has(channel))
    .map(([channel, location]) => ({ channel, location }))
    .sort((a, b) => a.channel.localeCompare(b.channel, 'en'));
}

function readBaseline() {
  if (!fs.existsSync(BASELINE_FILE)) return [];
  const parsed = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
  return Array.isArray(parsed.unservedChannels) ? parsed.unservedChannels : [];
}

/**
 * Compare current violations against the committed baseline.
 *
 * The baseline is a ratchet, not an allowlist:
 *
 * - `added`   — a channel is declared with no handler and is NOT baselined.
 *               This is new drift; the gate must fail.
 * - `removed` — a baselined channel is no longer a violation. Good news, but
 *               the gate must ALSO fail so the baseline is shrunk in the same
 *               PR. Otherwise a stale baseline silently absorbs future drift
 *               as old entries are fixed.
 */
function compareToBaseline() {
  const current = findUnservedChannels().map((v) => v.channel);
  const baseline = readBaseline();

  const currentSet = new Set(current);
  const baselineSet = new Set(baseline);

  return {
    current,
    baseline,
    added: current.filter((c) => !baselineSet.has(c)),
    removed: baseline.filter((c) => !currentSet.has(c)),
  };
}

module.exports = {
  BASELINE_FILE,
  compareToBaseline,
  extractDeclaredChannels,
  extractRegisteredChannels,
  findUnservedChannels,
  isTemplateMarker,
  normalizeChannel,
  readBaseline,
};
