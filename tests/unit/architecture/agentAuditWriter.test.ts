// SPDX-License-Identifier: EUPL-1.2
/**
 * AD-2 for agent call records (Story 71.2): only the dispatcher in Electron
 * main writes `agent_call` rows. `src/shared/agentSurface/agentCallAudit.ts`
 * defines the vocabulary (the proxy and the renderer import it) and must
 * never write; nothing outside `src/electron/main/agentDispatcher/` may.
 */
import { describe, it, expect } from 'vitest';
import { join, relative } from 'path';
import { walkFiles, readFileUtf8 } from './_helpers/walkFiles';

const REPO_ROOT = join(__dirname, '../../..');
const SRC_ROOT = join(REPO_ROOT, 'src');
const DISPATCHER_DIR = 'src/electron/main/agentDispatcher/';
const AUDITOR_FILE = `${DISPATCHER_DIR}agentCallAuditor.ts`;
const VOCABULARY_FILE = 'src/shared/agentSurface/agentCallAudit.ts';

function relPath(file: string): string {
  return relative(REPO_ROOT, file).split('\\').join('/');
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const sources = walkFiles(
  SRC_ROOT,
  (name) => /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)
).map((file) => ({
  path: relPath(file),
  code: stripComments(readFileUtf8(file)),
}));

/** Names the record's action: the constant or its literal. */
const NAMES_AGENT_CALL = /\bAGENT_CALL_ACTION\b|['"`]agent_call['"`]/;
const WRITES_AUDIT = /\blogEvent\s*\(/;

describe('agent_call single writer (AD-2)', () => {
  it('scans a real tree (guard against a vacuous pass)', () => {
    expect(sources.length).toBeGreaterThan(500);
    expect(sources.map((s) => s.path)).toContain(AUDITOR_FILE);
  });

  it('only the dispatcher auditor names agent_call and writes audit rows', () => {
    const writers = sources
      .filter((s) => NAMES_AGENT_CALL.test(s.code) && WRITES_AUDIT.test(s.code))
      .map((s) => s.path);
    expect(writers).toEqual([AUDITOR_FILE]);
  });

  it('the agent_call literal lives in the vocabulary module only', () => {
    const literal = sources
      .filter((s) => /['"`]agent_call['"`]/.test(s.code))
      .map((s) => s.path);
    expect(literal).toEqual([VOCABULARY_FILE]);
  });

  it('files naming agent_call outside the dispatcher only read it', () => {
    const outside = sources.filter(
      (s) => NAMES_AGENT_CALL.test(s.code) && !s.path.startsWith(DISPATCHER_DIR)
    );
    expect(outside.map((s) => s.path)).toContain(VOCABULARY_FILE);
    for (const source of outside) {
      expect(WRITES_AUDIT.test(source.code), source.path).toBe(false);
    }
  });

  it('nothing under src/shared/agentSurface writes audit rows', () => {
    const shared = sources.filter((s) =>
      s.path.startsWith('src/shared/agentSurface/')
    );
    expect(shared.length).toBeGreaterThan(1);
    for (const source of shared) {
      expect(WRITES_AUDIT.test(source.code), source.path).toBe(false);
    }
  });

  it('within the dispatcher, only the auditor writes audit rows', () => {
    const inDispatcher = sources.filter(
      (s) => s.path.startsWith(DISPATCHER_DIR) && WRITES_AUDIT.test(s.code)
    );
    expect(inDispatcher.map((s) => s.path)).toEqual([AUDITOR_FILE]);
  });
});
