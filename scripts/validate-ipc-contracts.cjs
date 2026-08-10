#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2

/**
 * IPC Contract Validation (CLI)
 *
 * Reports drift between the renderer IPC contract and the main-process
 * handler registry, measured against `ipc-mirror-baseline.json`.
 *
 * The gate that actually blocks CI is the vitest guard
 * `tests/unit/electron/ipc-contract-mirrors.test.ts`; both share the
 * extraction logic in `scripts/lib/ipc-mirrors.cjs`, so they cannot disagree.
 * This script exists for local use and for the `prep-sprint` task.
 *
 * Usage:
 *   npm run validate:ipc
 *   npm run validate:ipc -- --update-baseline
 *
 * Exit codes:
 *   0 - no new drift, and the baseline is current
 *   1 - new drift, or the baseline lists violations that are already fixed
 */

const fs = require('node:fs');
const {
  BASELINE_FILE,
  compareToBaseline,
  extractDeclaredChannels,
  extractRegisteredChannels,
  findUnservedChannels,
  readBaseline,
} = require('./lib/ipc-mirrors.cjs');

const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
};

function updateBaseline() {
  const channels = findUnservedChannels().map((v) => v.channel);
  const existing = fs.existsSync(BASELINE_FILE)
    ? JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'))
    : {};
  existing.unservedChannels = channels;
  fs.writeFileSync(BASELINE_FILE, `${JSON.stringify(existing, null, 2)}\n`);
  console.log(
    `${colors.green}✓${colors.reset} Baseline updated: ${channels.length} unserved channels recorded.`
  );
  console.log(
    `${colors.dim}  Review the diff — every entry is a feature that fails silently.${colors.reset}`
  );
}

function main() {
  if (process.argv.includes('--update-baseline')) {
    updateBaseline();
    return 0;
  }

  console.log(`${colors.cyan}IPC Contract Validation${colors.reset}\n`);

  const declared = extractDeclaredChannels();
  const registered = extractRegisteredChannels();
  const unserved = findUnservedChannels();
  const { added, removed } = compareToBaseline();

  console.log(
    `  renderer contract : ${declared.size} channels declared`
  );
  console.log(`  main process      : ${registered.size} channels registered`);
  console.log(
    `  unserved          : ${unserved.length} (baseline: ${readBaseline().length})\n`
  );

  if (added.length === 0 && removed.length === 0) {
    console.log(
      `${colors.green}✓ No new IPC drift.${colors.reset} ${colors.dim}${unserved.length} known violations remain — see ${BASELINE_FILE.split('/').pop()}.${colors.reset}\n`
    );
    return 0;
  }

  if (added.length > 0) {
    console.log(
      `${colors.red}✗ NEW channels declared with no handler${colors.reset}`
    );
    console.log(
      `${colors.dim}  Calling these returns { success:false, code:'IPC_ERROR' } — silent failure.${colors.reset}`
    );
    const locations = new Map(unserved.map((v) => [v.channel, v.location]));
    for (const channel of added) {
      console.log(`    ${channel}  ${colors.dim}${locations.get(channel)}${colors.reset}`);
    }
    console.log(
      `\n${colors.dim}  Fix: register a handler (src/electron/CLAUDE.md, 5-step ritual)`
    );
    console.log(
      `  or delete the declaration from src/renderer/src/ipc/operations/.${colors.reset}\n`
    );
  }

  if (removed.length > 0) {
    console.log(
      `${colors.yellow}✗ Baseline lists violations that are already fixed${colors.reset}`
    );
    for (const channel of removed) {
      console.log(`    ${channel}`);
    }
    console.log(
      `\n${colors.dim}  Remove them from the baseline in this change — run:`
    );
    console.log(
      `  npm run validate:ipc -- --update-baseline${colors.reset}\n`
    );
  }

  return 1;
}

process.exit(main());
