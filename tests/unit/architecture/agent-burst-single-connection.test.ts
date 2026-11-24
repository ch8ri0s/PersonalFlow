// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.4 (AD-2, single writer): agent bursts are absorbed by a queue and
 * by chunked yields on main's one SQLite connection, never by a side process
 * or a second database handle. The agent ledger, the dispatcher and every
 * file that gained a chunked yield import no `utilityProcess`, no
 * `worker_threads`, no `child_process` fork and no database opener.
 *
 * Source scans read the real tree through CJS require because the shared
 * setup mocks `fs`.
 */
import { describe, it, expect } from 'vitest';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileUtf8, walkFiles } from './_helpers/walkFiles';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

const DIRECTORIES = [
  'src/electron/main/agentLedger',
  'src/electron/main/agentDispatcher',
];

const CHUNKED_FILES = [
  'src/utils/yieldToEventLoop.ts',
  'src/services/kg/workflows/DuplicateScanService.ts',
  'src/services/kg/relationship/RelationshipNetworkService.ts',
  'src/services/kg/intelligence/CrmSummaryService.ts',
  'src/repositories/CrmSummaryRepository.ts',
  'src/services/kg/agentSurface/AgentReadService.ts',
  'src/mcp/plugins/maintenance/tools/crmSummary.ts',
  'src/mcp/plugins/maintenance/tools/gapAnalysis.ts',
];

/** What a second thread, process or database handle would need. */
const FORBIDDEN: Array<[string, RegExp]> = [
  ['utilityProcess', /\butilityProcess\b/],
  ['worker_threads', /['"](node:)?worker_threads['"]/],
  ['child_process', /['"](node:)?child_process['"]/],
  ['better-sqlite3', /['"]better-sqlite3(-multiple-ciphers)?['"]/],
  ['sqliteLoader', /database\/sqliteLoader['"]/],
  ['MainDatabaseService', /\bMainDatabaseService\b/],
  ['DatabaseManager', /\bDatabaseManager\b/],
];

/** Source without comments, so a doc mention is not a violation. */
function code(file: string): string {
  return readFileUtf8(file)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function scannedFiles(): string[] {
  const inDirectories = DIRECTORIES.flatMap((dir) =>
    walkFiles(join(REPO_ROOT, dir), (name) => name.endsWith('.ts'))
  );
  return [...inDirectories, ...CHUNKED_FILES.map((f) => join(REPO_ROOT, f))];
}

describe('agent bursts stay on main’s single connection (Story 70.4)', () => {
  it('scans the queue and every chunked file', () => {
    const files = scannedFiles().map((file) => relative(REPO_ROOT, file));
    expect(files).toContain('src/electron/main/agentLedger/agentCallQueue.ts');
    expect(files).toContain(
      'src/electron/main/agentDispatcher/agentDispatcher.ts'
    );
    expect(files.length).toBeGreaterThan(CHUNKED_FILES.length);
  });

  it('imports no utilityProcess, worker_threads, child_process or database opener', () => {
    const violations: string[] = [];
    for (const file of scannedFiles()) {
      const source = code(file);
      for (const [name, pattern] of FORBIDDEN) {
        if (pattern.test(source)) {
          violations.push(`${relative(REPO_ROOT, file)}: ${name}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('detects a violation (the scan is not vacuous)', () => {
    const sample = "import { Worker } from 'node:worker_threads';";
    expect(FORBIDDEN.some(([, pattern]) => pattern.test(sample))).toBe(true);
  });
});
