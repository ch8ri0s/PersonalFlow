// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for scripts/check-sprint-status.cjs — the consistency check
 * between sprint-status.yaml's development_status and the story files.
 * CommonJS require — the gate script is CJS.
 */
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';

const require = createRequire(import.meta.url);
const {
  parseDevelopmentStatus,
  extractStatus,
  normalizeStatus,
  findProblems,
  applyExceptions,
  readStoryArtifacts,
  runCheck,
} = require('../../../scripts/check-sprint-status.cjs');
// The global test setup vi.mock()s fs (mkdtempSync is faked); CJS require
// bypasses vi.mock and returns the real module, as the script itself sees it.
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');

const TRACKER = `# header comment
last_updated: 10-13-2026 # note
development_status:
  # Epic 5: Gmail
  epic-5: done # all done
  5-12-quick-scan: done
  5-13-sender-filtering: review # in review

  7-4-graph-stats: backlog # frozen
action_items:
  - epic: 53
    status: open
`;

describe('parseDevelopmentStatus', () => {
  it('reads key, status and line number, skipping comments and blank lines', () => {
    const map = parseDevelopmentStatus(TRACKER);
    expect([...map.keys()]).toEqual([
      'epic-5',
      '5-12-quick-scan',
      '5-13-sender-filtering',
      '7-4-graph-stats',
    ]);
    expect(map.get('5-13-sender-filtering')).toEqual({
      status: 'review',
      line: 7,
    });
  });

  it('stops at the next top-level key', () => {
    const map = parseDevelopmentStatus(TRACKER);
    expect(map.has('epic')).toBe(false);
    expect(map.has('status')).toBe(false);
  });

  it('throws when the development_status block is absent', () => {
    expect(() => parseDevelopmentStatus('foo: bar\n')).toThrow(
      /development_status/
    );
  });
});

describe('normalizeStatus', () => {
  it.each([
    ['done', 'done'],
    ['Done', 'done'],
    ['done (reviewed)', 'done'],
    ['done <!-- shipped c9f042466 -->', 'done'],
    ['partially-complete — AC1 BLOCKED', 'partially-complete'],
    ['complete', 'done'],
    ['ready-for-review', 'review'],
    ['in-review', 'review'],
    ["'backlog'", 'backlog'],
    ['done # shipped 90fbaa4b7; review ran', 'done'],
  ])('%s → %s', (raw, expected) => {
    expect(normalizeStatus(raw)).toBe(expected);
  });
});

describe('extractStatus', () => {
  it('reads a BMAD line-3 Status line', () => {
    expect(
      extractStatus('# Story 5.12: X\n\nStatus: review\n\n## Story\n')
    ).toBe('review');
  });

  it('reads a bold **Status:** line', () => {
    expect(
      extractStatus(
        '# Story 31.1: X\n\n**Epic:** 31\n**Status:** ready-for-dev\n'
      )
    ).toBe('ready-for-dev');
  });

  it('prefers the body Status line over frontmatter status', () => {
    const text = '---\nstatus: done\n---\n\n# Story 62.1\n\nStatus: review\n';
    expect(extractStatus(text)).toBe('review');
  });

  it('falls back to frontmatter status (spec files)', () => {
    expect(
      extractStatus("---\ntitle: 'x'\nstatus: 'in-review'\n---\n\n# Spec\n")
    ).toBe('review');
  });

  it('ignores Status lines below the first ## section', () => {
    expect(extractStatus('# Story\n\n## Tasks\n\nStatus: done\n')).toBeNull();
  });
});

describe('findProblems', () => {
  const tracked = parseDevelopmentStatus(TRACKER);

  it('reports nothing when tracker and files agree', () => {
    const artifacts = [
      { key: '5-12-quick-scan', file: '5-12-quick-scan.md', status: 'done' },
      {
        key: '5-13-sender-filtering',
        file: '5-13-sender-filtering.md',
        status: 'review',
      },
    ];
    expect(findProblems(tracked, artifacts)).toEqual([]);
  });

  it('reports a status mismatch with both sides', () => {
    const artifacts = [
      { key: '5-12-quick-scan', file: '5-12-quick-scan.md', status: 'review' },
      {
        key: '5-13-sender-filtering',
        file: '5-13-sender-filtering.md',
        status: 'review',
      },
    ];
    expect(findProblems(tracked, artifacts)).toEqual([
      {
        kind: 'status-mismatch',
        key: '5-12-quick-scan',
        tracker: 'done',
        file: '5-12-quick-scan.md',
        fileStatus: 'review',
      },
    ]);
  });

  it('reports a file with no readable status as a mismatch', () => {
    const artifacts = [
      { key: '5-12-quick-scan', file: '5-12-quick-scan.md', status: null },
      {
        key: '5-13-sender-filtering',
        file: '5-13-sender-filtering.md',
        status: 'review',
      },
    ];
    expect(findProblems(tracked, artifacts)[0]).toMatchObject({
      kind: 'status-mismatch',
      fileStatus: null,
    });
  });

  it('reports a started story with no file, but not a backlog one', () => {
    const artifacts = [
      { key: '5-12-quick-scan', file: '5-12-quick-scan.md', status: 'done' },
    ];
    expect(findProblems(tracked, artifacts)).toEqual([
      {
        kind: 'missing-story-file',
        key: '5-13-sender-filtering',
        tracker: 'review',
      },
    ]);
  });

  it('reports a story file the tracker does not know', () => {
    const artifacts = [
      { key: '5-12-quick-scan', file: '5-12-quick-scan.md', status: 'done' },
      {
        key: '5-13-sender-filtering',
        file: '5-13-sender-filtering.md',
        status: 'review',
      },
      {
        key: '31-1-edge-encoding',
        file: '31-1-edge-encoding.md',
        status: 'review',
      },
    ];
    expect(findProblems(tracked, artifacts)).toEqual([
      {
        kind: 'untracked-story-file',
        key: '31-1-edge-encoding',
        file: '31-1-edge-encoding.md',
        fileStatus: 'review',
      },
    ]);
  });

  it('pairs a file and a key that share an N-M id as one slug variant', () => {
    const artifacts = [
      { key: '5-12-quick-scan', file: '5-12-quick-scan.md', status: 'done' },
      {
        key: '5-13-filtering-llm',
        file: '5-13-filtering-llm.md',
        status: 'review',
      },
    ];
    expect(findProblems(tracked, artifacts)).toEqual([
      {
        kind: 'slug-variant',
        key: '5-13-sender-filtering',
        file: '5-13-filtering-llm.md',
        fileKey: '5-13-filtering-llm',
      },
    ]);
  });

  it('never treats epic or retrospective rows as stories', () => {
    const t = parseDevelopmentStatus(
      'development_status:\n  epic-9: done\n  epic-9-retrospective: done\n'
    );
    expect(findProblems(t, [])).toEqual([]);
  });
});

describe('applyExceptions', () => {
  const problem = {
    kind: 'status-mismatch',
    key: '7-4-graph-stats',
    tracker: 'backlog',
    file: '7-4-graph-stats.md',
    fileStatus: 'deferred',
  };

  it('moves an excepted problem to explained', () => {
    const result = applyExceptions(
      [problem],
      [
        {
          kind: 'status-mismatch',
          key: '7-4-graph-stats',
          reason: 'frozen on purpose',
        },
      ]
    );
    expect(result.unexplained).toEqual([]);
    expect(result.explained).toEqual([
      { ...problem, reason: 'frozen on purpose' },
    ]);
    expect(result.stale).toEqual([]);
  });

  it('reports an exception that matches no problem as stale', () => {
    const exception = {
      kind: 'status-mismatch',
      key: '1-1-gone',
      reason: 'old',
    };
    const result = applyExceptions([problem], [exception]);
    expect(result.unexplained).toEqual([problem]);
    expect(result.stale).toEqual([exception]);
  });

  it('lets one exception cover several keys', () => {
    const other = { ...problem, key: '7-5-connectivity' };
    const result = applyExceptions(
      [problem, other],
      [
        {
          kind: 'status-mismatch',
          keys: ['7-4-graph-stats', '7-5-connectivity'],
          reason: 'frozen',
        },
      ]
    );
    expect(result.unexplained).toEqual([]);
    expect(result.explained).toHaveLength(2);
  });

  it('reports a group exception as stale when any of its keys matches nothing', () => {
    const exception = {
      kind: 'status-mismatch',
      keys: ['7-4-graph-stats', '1-1-gone'],
      reason: 'x',
    };
    const result = applyExceptions([problem], [exception]);
    expect(result.unexplained).toEqual([]);
    expect(result.stale).toEqual([
      { kind: 'status-mismatch', key: '1-1-gone', reason: 'x' },
    ]);
  });

  it('rejects an exception without a reason', () => {
    expect(() =>
      applyExceptions(
        [problem],
        [{ kind: 'status-mismatch', key: '7-4-graph-stats' }]
      )
    ).toThrow(/reason/);
  });
});

describe('readStoryArtifacts + runCheck (filesystem)', () => {
  let dir: string;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function setup(files: Record<string, string>) {
    dir = mkdtempSync(join(tmpdir(), 'sprint-status-'));
    for (const [name, body] of Object.entries(files))
      writeFileSync(join(dir, name), body);
    return dir;
  }

  it('reads story files and spec files, preferring the story file, skipping reviews and non-stories', () => {
    setup({
      '5-12-quick-scan.md': '# S\n\nStatus: done\n',
      'spec-5-12-quick-scan.md': "---\nstatus: 'review'\n---\n",
      'spec-61-2-tag-mode.md': "---\nstatus: 'done'\n---\n",
      '10-1-import-csv-REVIEW.md':
        '# Review\n\n**Story Status**: ready-for-dev\n',
      'spec-dw-2-calendar.md': "---\nstatus: 'done'\n---\n",
      'spec-62-retro-20-atomic.md': "---\nstatus: 'done'\n---\n",
      'epic-5-retro-2026-02-15.md': '# Retro\n',
    });
    expect(readStoryArtifacts(dir)).toEqual([
      { key: '5-12-quick-scan', file: '5-12-quick-scan.md', status: 'done' },
      { key: '61-2-tag-mode', file: 'spec-61-2-tag-mode.md', status: 'done' },
    ]);
  });

  it('end to end: exit code 0 only when nothing is unexplained or stale', () => {
    setup({
      'sprint-status.yaml': 'development_status:\n  5-12-quick-scan: done\n',
      '5-12-quick-scan.md': '# S\n\nStatus: review\n',
    });
    const failing = runCheck({ dir, exceptions: [] });
    expect(failing.exitCode).toBe(1);
    expect(failing.unexplained).toHaveLength(1);

    const passing = runCheck({
      dir,
      exceptions: [
        {
          kind: 'status-mismatch',
          key: '5-12-quick-scan',
          reason: 'pending review',
        },
      ],
    });
    expect(passing.exitCode).toBe(0);
    expect(passing.explained).toHaveLength(1);
  });
});
