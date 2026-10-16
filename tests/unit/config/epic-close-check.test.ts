// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for scripts/check-epic-close.cjs (DW-200) — the epic-close
 * reconciliation between story files, spec files, the tracker's story and
 * epic rows, the epic file and the landed `final_revision`s — plus the
 * check-sprint-status.cjs exports it reuses.
 *
 * Each I/O-matrix row runs `runCheck` against a temp tracker + story/epic
 * files with a fake git; one test drives the real git adapter against a temp
 * repository. CommonJS require — the scripts are CJS, and the real `fs` /
 * `child_process` come through `require` (the vitest setup mocks ESM `fs`).
 */
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const fs: typeof import('node:fs') = require('node:fs');
const os: typeof import('node:os') = require('node:os');
const path: typeof import('node:path') = require('node:path');
const {
  execFileSync,
  spawnSync,
}: typeof import('node:child_process') = require('node:child_process');
const {
  runCheck,
  parseArgs,
  parseEpic,
  createGit,
  resolveGitBinary,
  describe: describeEpicProblem,
  main,
} = require('../../../scripts/check-epic-close.cjs');
const {
  readFrontmatterField,
  listStoryArtifacts,
  describeProblem,
  DEFAULT_EXCEPTIONS,
} = require('../../../scripts/check-sprint-status.cjs');

const SCRIPT = path.join(process.cwd(), 'scripts', 'check-epic-close.cjs');
const DEV_SHA = 'd'.repeat(40);
/** Resolves and is an ancestor of the ref. */
const LANDED = 'aaaaaaaaa';
/** Resolves but is not an ancestor (a squashed branch commit). */
const SQUASHED = 'bbbbbbbbb';
/** Resolves to nothing. */
const STRAY = 'ccccccccc';

interface Problem {
  kind: string;
  key: string;
  [field: string]: unknown;
}

/** Fake git: LANDED and SQUASHED resolve; only LANDED reached the refs. */
function fakeGit(refs: Record<string, string> = { 'origin/dev': DEV_SHA }) {
  const commits: Record<string, string> = {
    ...refs,
    [LANDED]: `${LANDED}-full`,
    [SQUASHED]: `${SQUASHED}-full`,
  };
  return {
    resolve: (rev: string) => commits[rev] ?? null,
    isAncestor: (sha: string, refSha: string) =>
      sha === `${LANDED}-full` && Object.values(refs).includes(refSha),
  };
}

const story = (status: string, revision?: string) =>
  `---\nbaseline_commit: 1234567\n${revision === undefined ? '' : `final_revision: ${revision}\n`}---\n\n# Story\n\nStatus: ${status}\n\n## Story\n`;
const spec = (status: string, revision?: string) =>
  `---\ntitle: 'x'\nstatus: '${status}'\n${revision === undefined ? '' : `final_revision: '${revision}'\n`}---\n\n# Spec\n`;
const epicDoc = (statusLine?: string) =>
  `---\nepicNumber: 9\n${statusLine === undefined ? '' : `status: ${statusLine}\n`}---\n\n## Epic 9\n\nStatus: done\n`;

const roots: string[] = [];
afterEach(() => {
  for (const dir of roots.splice(0))
    fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function tempDir(prefix: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  roots.push(dir);
  return dir;
}

interface Fixture {
  tracker: string;
  files?: Record<string, string>;
  epicFiles?: Record<string, string>;
}

function setup({ tracker, files = {}, epicFiles = {} }: Fixture) {
  const root = tempDir('epic-close-');
  const dir = path.join(root, 'impl');
  const epicsDir = path.join(root, 'epics');
  fs.mkdirSync(dir);
  fs.mkdirSync(epicsDir);
  fs.writeFileSync(
    path.join(dir, 'sprint-status.yaml'),
    `generated: x\ndevelopment_status:\n${tracker}`
  );
  for (const [name, body] of Object.entries(files))
    fs.writeFileSync(path.join(dir, name), body);
  for (const [name, body] of Object.entries(epicFiles))
    fs.writeFileSync(path.join(epicsDir, name), body);
  return { dir, epicsDir };
}

function check(fixture: Fixture, options: Record<string, unknown> = {}) {
  return runCheck({
    epic: '9',
    exceptions: [],
    git: fakeGit(),
    ...setup(fixture),
    ...options,
  });
}

const kinds = (problems: Problem[]) =>
  problems.map((p) => `${p.kind}:${p.key}`);

/** All story rows done, files done, epic row + file done, revisions landed. */
const CLEAN: Fixture = {
  tracker: [
    '  epic-9: done',
    '  9-1-alpha: done',
    '  9-2-beta: done',
    '  epic-9-retrospective: optional',
    '',
  ].join('\n'),
  files: {
    '9-1-alpha.md': story('done', LANDED),
    '9-2-beta.md': story('done'),
    'spec-9-2-beta.md': spec('done', LANDED),
    '9-2-beta-REVIEW.md': '# Review\n\nStatus: in-progress\n',
  },
  epicFiles: { 'epic-09-thing.md': epicDoc("'done' # closed") },
};

describe('runCheck — clean closed epic', () => {
  it('reports nothing and exits 0, naming the ref it checked', () => {
    const result = check(CLEAN);
    expect(result.problems).toEqual([]);
    expect(result.explained).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.exitCode).toBe(0);
    expect(result.ref).toEqual({ name: 'origin/dev', sha: DEV_SHA });
  });

  it('accepts epic-9 as well as 9', () => {
    expect(check(CLEAN, { epic: 'epic-9' }).exitCode).toBe(0);
  });

  it('loads scripts/sprint-status-exceptions.json when no exceptions are passed', () => {
    // Rebuild a status-mismatch the real file explains: without the default
    // load it would fail instead of being explained.
    const entry = JSON.parse(
      fs.readFileSync(DEFAULT_EXCEPTIONS, 'utf8')
    ).exceptions.find((e: { kind: string }) => e.kind === 'status-mismatch');
    const key: string = entry.key ?? entry.keys[0];
    const epic = key.split('-')[0];
    const result = runCheck({
      epic,
      ...setup({
        tracker: `  epic-${epic}: in-progress\n  ${key}: in-progress\n`,
        files: { [`${key}.md`]: story('review') },
      }),
      git: fakeGit(),
    });
    expect(result.problems).toEqual([]);
    expect(result.explained).toEqual([
      expect.objectContaining({
        kind: 'status-mismatch',
        key,
        reason: entry.reason,
      }),
    ]);
    expect(result.exitCode).toBe(0);
  });
});

describe('runCheck — spec skew hidden by the story file (the 62.2 case)', () => {
  it('reports the spec against the story file and tracker, and counts the story as done', () => {
    const result = check({
      tracker:
        '  epic-9: in-progress\n  9-1-alpha: done\n  9-2-beta: ready-for-dev\n',
      files: {
        '9-1-alpha.md': story('done', LANDED),
        '9-2-beta.md': story('ready-for-dev'),
        'spec-9-2-beta.md': spec('done', SQUASHED),
      },
      epicFiles: { 'epic-09-thing.md': epicDoc("'in-progress'") },
    });
    expect(result.problems).toEqual([
      {
        kind: 'spec-status-mismatch',
        key: '9-2-beta',
        file: 'spec-9-2-beta.md',
        fileStatus: 'done',
        storyFile: '9-2-beta.md',
        storyStatus: 'ready-for-dev',
        tracker: 'ready-for-dev',
      },
      {
        kind: 'revision-not-in-dev',
        key: '9-2-beta',
        revision: SQUASHED,
        file: 'spec-9-2-beta.md',
        ref: 'origin/dev',
      },
    ]);
    expect(result.exitCode).toBe(1);
    expect(describeEpicProblem(result.problems[0])).toBe(
      '9-2-beta: spec-9-2-beta.md says done; 9-2-beta.md says ready-for-dev, tracker=ready-for-dev'
    );
  });

  it('leaves the tracker to status-mismatch when story and spec agree', () => {
    const result = check(
      {
        tracker: '  epic-9: in-progress\n  9-1-alpha: review\n',
        files: {
          '9-1-alpha.md': story('done', LANDED),
          'spec-9-1-alpha.md': spec('done', LANDED),
        },
        epicFiles: { 'epic-09-thing.md': epicDoc("'in-progress'") },
      },
      {
        exceptions: [
          { kind: 'status-mismatch', key: '9-1-alpha', reason: 'pending' },
        ],
      }
    );
    expect(result.problems).toEqual([]);
    expect(kinds(result.explained)).toEqual(['status-mismatch:9-1-alpha']);
    expect(result.exitCode).toBe(0);
  });
});

describe('runCheck — primary-file problems (check:sprint-status kinds, epic-scoped)', () => {
  const PRIMARY: Fixture = {
    tracker: [
      '  epic-8: in-progress',
      '  8-1-other: in-progress',
      '  epic-9: in-progress',
      '  9-1-alpha: review',
      '  9-2-beta: in-progress',
      '  9-3-gamma: ready-for-dev',
      '  9-4-delta: backlog',
      '  91-1-other: done',
      '',
    ].join('\n'),
    files: {
      '9-1-alpha.md': story('done', LANDED),
      '9-3-gamma-renamed.md': story('ready-for-dev'),
      '9-5-epsilon.md': story('backlog'),
      '8-2-stray.md': story('backlog'),
      'spec-90-2-x.md': spec('done', SQUASHED),
    },
    epicFiles: { 'epic-09-thing.md': epicDoc("'in-progress'") },
  };

  it('reports them with check:sprint-status kinds and wording, ignoring other epics', () => {
    const result = check(PRIMARY);
    expect(kinds(result.problems)).toEqual([
      'status-mismatch:9-1-alpha',
      'missing-story-file:9-2-beta',
      'slug-variant:9-3-gamma',
      'untracked-story-file:9-5-epsilon',
    ]);
    expect(result.problems.filter((p: Problem) => /^9\d-/.test(p.key))).toEqual(
      []
    );
    for (const p of result.problems)
      expect(describeEpicProblem(p)).toBe(describeProblem(p));
    expect(describeEpicProblem(result.problems[0])).toBe(
      '9-1-alpha: tracker=review, 9-1-alpha.md says done'
    );
    expect(result.exitCode).toBe(1);
  });

  it('lists excepted problems as explained, and exits 0 once all are explained', () => {
    const reason = 'deliberate';
    const partial = check(PRIMARY, {
      exceptions: [{ kind: 'status-mismatch', key: '9-1-alpha', reason }],
    });
    expect(partial.explained).toEqual([
      expect.objectContaining({
        kind: 'status-mismatch',
        key: '9-1-alpha',
        reason,
      }),
    ]);
    expect(kinds(partial.problems)).not.toContain('status-mismatch:9-1-alpha');
    expect(partial.exitCode).toBe(1);

    const all = check(PRIMARY, {
      exceptions: [
        { kind: 'status-mismatch', key: '9-1-alpha', reason },
        { kind: 'missing-story-file', key: '9-2-beta', reason },
        { kind: 'slug-variant', key: '9-3-gamma', reason },
        { kind: 'untracked-story-file', key: '9-5-epsilon', reason },
        // Another epic's exception is not stale here: that is check:sprint-status's job.
        { kind: 'status-mismatch', key: '7-4-graph-stats', reason },
      ],
    });
    expect(all.problems).toEqual([]);
    expect(all.explained).toHaveLength(4);
    expect(all.exitCode).toBe(0);
  });

  it('checks a slug variant file under its own key, never for the tracker key', () => {
    const result = check({
      tracker: '  epic-9: done\n  9-3-gamma: done\n',
      files: { '9-3-gamma-renamed.md': story('done', SQUASHED) },
      epicFiles: { 'epic-09-thing.md': epicDoc('done') },
    });
    expect(kinds(result.problems)).toEqual([
      'slug-variant:9-3-gamma',
      'missing-final-revision:9-3-gamma',
      'revision-not-in-dev:9-3-gamma-renamed',
    ]);
  });

  it('keeps split stories that share an N-M id apart', () => {
    const result = check({
      tracker: '  epic-9: done\n  9-6a-i-cut: done\n  9-6a-ii-trim: done\n',
      files: {
        'spec-9-6a-i-cut.md': spec('done', LANDED),
        'spec-9-6a-ii-trim.md': spec('done', SQUASHED),
      },
      epicFiles: { 'epic-09-thing.md': epicDoc('done') },
    });
    expect(kinds(result.problems)).toEqual([
      'revision-not-in-dev:9-6a-ii-trim',
    ]);
  });
});

describe('runCheck — epic row', () => {
  it('reports an epic not closed although every story row is done', () => {
    const result = check({
      tracker: '  epic-9: in-progress\n  9-1-alpha: done\n  9-2-beta: done\n',
      files: {
        '9-1-alpha.md': story('done', LANDED),
        '9-2-beta.md': story('done', LANDED),
      },
    });
    expect(result.problems).toEqual([
      {
        kind: 'epic-status-mismatch',
        key: 'epic-9',
        tracker: 'in-progress',
        detail: 'all 2 story rows are done; expected done',
      },
    ]);
    expect(result.exitCode).toBe(1);
  });

  it('never lets an exception explain an epic-close kind', () => {
    const result = check(
      {
        tracker: '  epic-9: in-progress\n  9-1-alpha: done\n',
        files: { '9-1-alpha.md': story('done', LANDED) },
      },
      {
        exceptions: [
          { kind: 'epic-status-mismatch', key: 'epic-9', reason: 'no' },
        ],
      }
    );
    expect(kinds(result.problems)).toEqual(['epic-status-mismatch:epic-9']);
    expect(result.explained).toEqual([]);
  });

  it('reports an epic closed early, naming the open stories', () => {
    const result = check({
      tracker: '  epic-9: done\n  9-1-alpha: done\n  9-2-beta: review\n',
      files: {
        '9-1-alpha.md': story('done', LANDED),
        '9-2-beta.md': story('review'),
      },
      epicFiles: { 'epic-09-thing.md': epicDoc('done') },
    });
    expect(kinds(result.problems)).toEqual(['epic-status-mismatch:epic-9']);
    expect(describeEpicProblem(result.problems[0])).toBe(
      'epic-9: tracker=done, but 1 story row(s) are not done: 9-2-beta (review)'
    );
  });

  it('leaves a never-started backlog epic alone', () => {
    const result = check({
      tracker: '  epic-9: backlog\n  9-1-alpha: ready-for-dev\n',
      files: { '9-1-alpha.md': story('ready-for-dev') },
      epicFiles: { 'epic-09-thing.md': epicDoc("'validated'") },
    });
    expect(result.problems).toEqual([]);
  });
});

describe('runCheck — epic file vs tracker', () => {
  // [case, epic row, 9-1 status, epic-file status line, expected | null]
  it.each([
    [
      'delivery value differs from the row',
      'in-progress',
      'review',
      "'done'",
      'in-progress',
    ],
    ['draft while the row is done', 'done', 'done', "'draft'", 'done'],
    ['validated while the row is done', 'done', 'done', 'validated', 'done'],
    ['no status while the row is done', 'done', 'done', undefined, 'done'],
    [
      'no status while every story is done (Epic 62)',
      'in-progress',
      'done',
      undefined,
      'done',
    ],
    [
      'in-progress while every story is done',
      'in-progress',
      'done',
      "'in-progress'",
      'done',
    ],
    [
      'superseded against a backlog row',
      'backlog',
      'backlog',
      "'superseded' # retired",
      'backlog',
    ],
  ])('mismatch: %s', (_case, row, storyStatus, statusLine, expected) => {
    const result = check({
      tracker: `  epic-9: ${row}\n  9-1-alpha: ${storyStatus}\n`,
      files: { '9-1-alpha.md': story(storyStatus, LANDED) },
      epicFiles: { 'epic-09-thing.md': epicDoc(statusLine) },
    });
    const problem = result.problems.find(
      (p: Problem) => p.kind === 'epic-file-status-mismatch'
    );
    expect(problem).toMatchObject({
      file: 'epic-09-thing.md',
      tracker: row,
      expected,
    });
    expect(result.exitCode).toBe(1);
  });

  it('a done file against a lagging row with every story done is reported once, as the row (PR #966)', () => {
    const result = check({
      tracker: '  epic-9: in-progress\n  9-1-alpha: done\n',
      files: { '9-1-alpha.md': story('done', LANDED) },
      epicFiles: { 'epic-09-thing.md': epicDoc('done') },
    });
    // The file is right; only the epic row lags.
    expect(kinds(result.problems)).toEqual(['epic-status-mismatch:epic-9']);
  });

  it('names a done file against a lagging row without an expected value while stories are open', () => {
    const result = check({
      tracker: '  epic-9: in-progress\n  9-1-alpha: review\n',
      files: { '9-1-alpha.md': story('review') },
      epicFiles: { 'epic-09-thing.md': epicDoc('done') },
    });
    const problem = result.problems.find(
      (p: Problem) => p.kind === 'epic-file-status-mismatch'
    );
    expect(describeEpicProblem(problem)).toBe(
      'epic-09-thing.md: status done, expected in-progress (tracker epic-9=in-progress)'
    );
  });

  it.each([
    ['validated', 'in-progress', 'review', "'validated'"],
    ['draft', 'backlog', 'backlog', 'draft'],
    ['no status', 'in-progress', 'review', undefined],
    [
      'the same delivery value',
      'in-progress',
      'review',
      "'in-progress' # building",
    ],
  ])(
    'no mismatch: %s against an open epic',
    (_case, row, storyStatus, statusLine) => {
      const result = check({
        tracker: `  epic-9: ${row}\n  9-1-alpha: ${storyStatus}\n`,
        files: { '9-1-alpha.md': story(storyStatus) },
        epicFiles: { 'epic-09-thing.md': epicDoc(statusLine) },
      });
      expect(result.problems).toEqual([]);
    }
  );

  it('warns and skips the comparison when no epic file exists', () => {
    const { epicFiles: _ignored, ...noEpicFile } = CLEAN;
    const result = check(noEpicFile);
    expect(result.warnings).toEqual([
      expect.stringMatching(
        /no epic-0\*9-\*\.md in .*epic-file comparison skipped/
      ),
    ]);
    expect(result.problems).toEqual([]);
    expect(result.exitCode).toBe(0);
  });

  it('warns when several epic files match, and compares the first', () => {
    const result = check({
      ...CLEAN,
      epicFiles: {
        'epic-09-a.md': epicDoc('done'),
        'epic-09-b.md': epicDoc('draft'),
      },
    });
    expect(result.warnings).toEqual([
      'several epic files match epic-9: epic-09-a.md, epic-09-b.md; using the first',
    ]);
    expect(result.problems).toEqual([]);
  });

  it('does not take epic-19 for epic-9, and reads --epic-file when given', () => {
    const paths = setup({
      ...CLEAN,
      epicFiles: { 'epic-19-other.md': epicDoc('draft') },
    });
    const options = { epic: '9', ...paths, exceptions: [], git: fakeGit() };
    expect(runCheck(options).warnings).toHaveLength(1);

    const result = runCheck({
      ...options,
      epicFile: path.join(paths.epicsDir, 'epic-19-other.md'),
    });
    expect(result.warnings).toEqual([]);
    expect(kinds(result.problems)).toEqual([
      'epic-file-status-mismatch:epic-9',
    ]);
  });

  it('resolves a relative --epic-file against INIT_CWD, where npm was invoked', () => {
    const paths = setup({
      ...CLEAN,
      epicFiles: { 'epic-19-other.md': epicDoc('draft') },
    });
    vi.stubEnv('INIT_CWD', paths.epicsDir);
    const result = runCheck({
      epic: '9',
      ...paths,
      exceptions: [],
      git: fakeGit(),
      epicFile: 'epic-19-other.md',
    });
    expect(result.error).toBeUndefined();
    expect(result.problems).toEqual([
      expect.objectContaining({
        kind: 'epic-file-status-mismatch',
        file: 'epic-19-other.md',
      }),
    ]);
  });
});

describe('runCheck — landed revisions', () => {
  it.each([
    ['no final_revision key', story('done')],
    ["final_revision: ''", story('done', "''")],
    ['an empty final_revision', story('done', '')],
  ])('reports a done story with %s', (_case, body) => {
    const result = check({
      tracker: '  epic-9: done\n  9-1-alpha: done\n',
      files: { '9-1-alpha.md': body },
      epicFiles: { 'epic-09-thing.md': epicDoc('done') },
    });
    expect(result.problems).toEqual([
      {
        kind: 'missing-final-revision',
        key: '9-1-alpha',
        files: ['9-1-alpha.md'],
      },
    ]);
    expect(result.exitCode).toBe(1);
  });

  it('reports a done story that has no file at all', () => {
    const result = check({
      tracker: '  epic-9: done\n  9-1-alpha: done\n',
      epicFiles: { 'epic-09-thing.md': epicDoc('done') },
    });
    expect(kinds(result.problems)).toEqual([
      'missing-story-file:9-1-alpha',
      'missing-final-revision:9-1-alpha',
    ]);
    expect(describeEpicProblem(result.problems[1])).toMatch(
      /no story or spec file/
    );
  });

  it('reads a quoted revision with a trailing comment', () => {
    const result = check({
      ...CLEAN,
      files: {
        ...CLEAN.files,
        '9-1-alpha.md': story(
          'done',
          `'${LANDED}' # follow-up pass; first at 1f1d16817`
        ),
      },
    });
    expect(result.problems).toEqual([]);
  });

  it('reports a revision that is not an ancestor of the ref, with the fix', () => {
    const result = check({
      ...CLEAN,
      files: { ...CLEAN.files, '9-1-alpha.md': story('done', SQUASHED) },
    });
    expect(kinds(result.problems)).toEqual(['revision-not-in-dev:9-1-alpha']);
    expect(describeEpicProblem(result.problems[0])).toMatch(
      /bbbbbbbbb \(9-1-alpha\.md\) is not an ancestor of origin\/dev — record the commit that landed on dev/
    );
  });

  it('reports a revision that resolves to no local commit', () => {
    const result = check({
      ...CLEAN,
      files: { ...CLEAN.files, '9-1-alpha.md': story('done', STRAY) },
    });
    expect(result.problems).toEqual([
      {
        kind: 'unknown-revision',
        key: '9-1-alpha',
        revision: STRAY,
        file: '9-1-alpha.md',
      },
    ]);
  });

  it('skips stories nobody calls done', () => {
    const result = check({
      tracker: '  epic-9: in-progress\n  9-1-alpha: review\n',
      files: { '9-1-alpha.md': story('review') },
    });
    expect(result.problems).toEqual([]);
  });
});

describe('runCheck — revision and frontmatter edge cases (PR #966)', () => {
  it.each(['HEAD', 'dev', 'origin/dev', 'HEAD~1', 'main'])(
    'a ref name (%s) is rejected as unknown-revision, never resolved',
    (ref) => {
      const resolve = vi.fn(fakeGit().resolve);
      const result = check(
        {
          ...CLEAN,
          files: { ...CLEAN.files, '9-1-alpha.md': story('done', ref) },
        },
        { git: { ...fakeGit(), resolve } }
      );
      expect(result.problems).toEqual([
        {
          kind: 'unknown-revision',
          key: '9-1-alpha',
          revision: ref,
          file: '9-1-alpha.md',
        },
      ]);
      // Resolved at most as the comparison ref itself, never as a revision.
      const asRevision = resolve.mock.calls.filter(([r]) => r === ref).length;
      expect(asRevision).toBe(ref === 'origin/dev' ? 1 : 0);
    }
  );

  it.each(['null', '~', 'Null', 'NULL', 'null # not landed yet'])(
    'a YAML null final_revision (%s) counts as missing',
    (value) => {
      const result = check({
        tracker: '  epic-9: done\n  9-1-alpha: done\n',
        files: { '9-1-alpha.md': story('done', value) },
        epicFiles: { 'epic-09-thing.md': epicDoc('done') },
      });
      expect(kinds(result.problems)).toEqual([
        'missing-final-revision:9-1-alpha',
      ]);
    }
  );

  it("a quoted 'null' is a string, not a SHA: unknown-revision", () => {
    const result = check({
      ...CLEAN,
      files: { ...CLEAN.files, '9-1-alpha.md': story('done', "'null'") },
    });
    expect(kinds(result.problems)).toEqual(['unknown-revision:9-1-alpha']);
  });

  it('reads the frontmatter of a CRLF story file', () => {
    const crlf = story('done', LANDED).replaceAll('\n', '\r\n');
    expect(readFrontmatterField(crlf, 'final_revision')).toBe(LANDED);
    const result = check({
      ...CLEAN,
      files: { ...CLEAN.files, '9-1-alpha.md': crlf },
    });
    expect(result.problems).toEqual([]);
  });

  it('reads a CRLF file whose frontmatter opens after a # title line', () => {
    const crlf = `# Title\r\n\r\n---\r\nfinal_revision: ${LANDED}\r\n---\r\n\r\nStatus: done\r\n\r\n## Story\r\n`;
    expect(readFrontmatterField(crlf, 'final_revision')).toBe(LANDED);
    const result = check({
      ...CLEAN,
      files: { ...CLEAN.files, '9-1-alpha.md': crlf },
    });
    expect(result.problems).toEqual([]);
  });

  it('never looks up git when there is no revision to verify', () => {
    const gitFactory = vi.fn(() => {
      throw new Error('check:epic-close: no git binary in /usr/bin');
    });
    const result = check(
      {
        tracker: '  epic-9: in-progress\n  9-1-alpha: review\n',
        files: { '9-1-alpha.md': story('review') },
      },
      { git: undefined, gitFactory }
    );
    expect(gitFactory).not.toHaveBeenCalled();
    expect(result.exitCode).toBe(0);
    expect(result.ref).toEqual({ name: 'origin/dev', sha: null });
  });

  it('looks git up once there is a revision to verify', () => {
    const gitFactory = vi.fn(() => fakeGit());
    const result = check(CLEAN, { git: undefined, gitFactory });
    expect(gitFactory).toHaveBeenCalledTimes(1);
    expect(result.exitCode).toBe(0);
  });

  it('a missing git binary is a setup error only when git is needed', () => {
    const gitFactory = () => {
      throw new Error('check:epic-close: no git binary in /usr/bin');
    };
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const { dir, epicsDir } = setup(CLEAN);
    expect(main(['9'], { dir, epicsDir, exceptions: [], gitFactory })).toBe(2);
    expect(err).toHaveBeenCalledWith(expect.stringContaining('no git binary'));
  });
});

describe('runCheck — ref and setup errors (exit 2)', () => {
  it('falls back to dev when origin/dev does not resolve', () => {
    const result = check(CLEAN, { git: fakeGit({ dev: DEV_SHA }) });
    expect(result.ref).toEqual({ name: 'dev', sha: DEV_SHA });
    expect(result.exitCode).toBe(0);
  });

  it('checks against an explicit --ref', () => {
    const result = check(CLEAN, {
      ref: 'release',
      git: fakeGit({ release: DEV_SHA, 'origin/dev': 'e'.repeat(40) }),
    });
    expect(result.ref).toEqual({ name: 'release', sha: DEV_SHA });
  });

  it('fails when a revision needs the ref and it does not resolve', () => {
    const result = check(CLEAN, { git: fakeGit({}) });
    expect(result.exitCode).toBe(2);
    expect(result.error).toMatch(/neither origin\/dev nor dev resolves/);
    expect(check(CLEAN, { ref: 'nope' }).error).toMatch(
      /ref nope does not resolve/
    );
  });

  it('does not need the ref when no done story records a revision', () => {
    const result = check(
      {
        tracker: '  epic-9: in-progress\n  9-1-alpha: review\n',
        files: { '9-1-alpha.md': story('review') },
      },
      { git: fakeGit({}) }
    );
    expect(result.exitCode).toBe(0);
    expect(result.ref).toEqual({ name: 'origin/dev', sha: null });
  });

  it('fails for an epic the tracker does not know, a bad epic, or a missing --epic-file', () => {
    expect(check(CLEAN, { epic: '7' })).toMatchObject({
      exitCode: 2,
      error: 'epic-7 is not in sprint-status.yaml',
    });
    expect(check(CLEAN, { epic: 'abc' }).exitCode).toBe(2);
    expect(check(CLEAN, { epicFile: '/nonexistent/epic-09.md' })).toMatchObject(
      {
        exitCode: 2,
        error: expect.stringMatching(/does not exist/),
      }
    );
  });
});

describe('parseArgs / parseEpic', () => {
  it.each([
    [['62'], { epic: '62' }],
    [['epic-62'], { epic: '62' }],
    [['062'], { epic: '62' }],
    [['62', '--ref', 'origin/main'], { epic: '62', ref: 'origin/main' }],
    [
      ['--ref=dev', '62', '--epic-file=x/epic.md'],
      { epic: '62', ref: 'dev', epicFile: 'x/epic.md' },
    ],
  ])('%j → %j', (argv, expected) => {
    expect(parseArgs(argv)).toEqual(expected);
  });

  it.each([
    [[], /missing <epic>/],
    [['abc'], /not an epic number/],
    [['epic-'], /not an epic number/],
    [['62', '63'], /unexpected argument/],
    [['62', '--bogus'], /unknown argument/],
    [['62', '--ref'], /--ref needs a value/],
    [['62', '--ref', '--epic-file', 'x'], /--ref needs a value/],
    [['62', '--epic-file='], /--epic-file needs a value/],
  ])('%j → error', (argv, message) => {
    expect(parseArgs(argv).error).toMatch(message);
  });

  it('parseEpic rejects non-numbers', () => {
    expect(parseEpic('12a')).toBeNull();
    expect(parseEpic(undefined)).toBeNull();
  });
});

describe('main (printed report)', () => {
  function capture(
    argv: string[],
    fixture: Fixture,
    options: Record<string, unknown> = {}
  ) {
    const out: string[] = [];
    const err: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => {
      out.push(line);
    });
    vi.spyOn(console, 'error').mockImplementation((line: string) => {
      err.push(line);
    });
    const code = main(argv, {
      ...setup(fixture),
      exceptions: [],
      git: fakeGit(),
      ...options,
    });
    return { code, out: out.join('\n'), err: err.join('\n') };
  }

  it('prints the ref, the summary and the ✅ line for a clean epic', () => {
    const { code, out } = capture(['9'], CLEAN);
    expect(code).toBe(0);
    expect(out).toContain('ref: origin/dev @ ddddddddd');
    expect(out).toContain('epic-close 9: 0 problem(s), 0 explained.');
    expect(out).toContain('✅ Epic 9 reconciles');
  });

  it('prints ✗ lines and no ✅ line on a mismatch', () => {
    const { code, out } = capture(['epic-9'], {
      ...CLEAN,
      tracker: '  epic-9: in-progress\n  9-1-alpha: done\n  9-2-beta: done\n',
      epicFiles: {},
    });
    expect(code).toBe(1);
    expect(out).toContain(
      '  ✗ [epic-status-mismatch] epic-9: tracker=in-progress, all 2 story rows are done; expected done'
    );
    expect(out).toContain('  ⚠ no epic-0*9-*.md');
    expect(out).toContain('epic-close 9: 1 problem(s), 0 explained.');
    expect(out).not.toContain('✅');
  });

  it('prints usage on stderr and returns 2 for a bad invocation', () => {
    const { code, err } = capture(['abc'], CLEAN);
    expect(code).toBe(2);
    expect(err).toMatch(/"abc" is not an epic number\.\nUsage: /);
  });

  it('prints a setup error on stderr and returns 2', () => {
    const { code, err } = capture(['9'], CLEAN, { git: fakeGit({}) });
    expect(code).toBe(2);
    expect(err).toMatch(/neither origin\/dev nor dev resolves/);
  });

  it('prints an explained problem as a ~ line with its reason', () => {
    const { code, out } = capture(
      ['9'],
      {
        ...CLEAN,
        files: { ...CLEAN.files, '9-1-alpha.md': story('review') },
        tracker: '  epic-9: in-progress\n  9-1-alpha: done\n',
      },
      {
        exceptions: [
          { kind: 'status-mismatch', key: '9-1-alpha', reason: 'pending' },
        ],
      }
    );
    expect(out).toContain(
      '  ~ [status-mismatch] 9-1-alpha: tracker=done, 9-1-alpha.md says review (explained: pending)'
    );
    expect(code).toBe(1);
  });

  it('returns 2 with the error on stderr when sprint-status.yaml is missing', () => {
    const { code, err } = capture(['9'], CLEAN, {
      dir: tempDir('epic-close-empty-'),
    });
    expect(code).toBe(2);
    expect(err).toMatch(/^check:epic-close: /);
  });

  it('returns 2 when git fails beyond a plain not-an-ancestor', () => {
    const git = {
      ...fakeGit(),
      isAncestor: () => {
        throw new Error('fatal: bad object');
      },
    };
    const { code, err } = capture(['9'], CLEAN, { git });
    expect(code).toBe(2);
    expect(err).toBe('check:epic-close: fatal: bad object');
  });
});

describe('CLI', () => {
  it.each([[[]], [['abc']]])(
    '%j prints usage to stderr and exits 2',
    (args) => {
      const result = spawnSync(process.execPath, [SCRIPT, ...args], {
        encoding: 'utf8',
      });
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('Usage: npm run check:epic-close');
      expect(result.stdout).toBe('');
    }
  );
});

describe('createGit (real temporary repository)', () => {
  it('resolves full and short SHAs, tells an ancestor from a side-branch commit, and rejects unknown SHAs', () => {
    const repo = tempDir('epic-close-git-');
    const env = { ...process.env };
    delete env.GIT_DIR;
    delete env.GIT_WORK_TREE;
    delete env.GIT_INDEX_FILE;
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.com',
          '-c',
          'commit.gpgsign=false',
          '-c',
          'core.hooksPath=/dev/null',
          ...args,
        ],
        { cwd: repo, env, encoding: 'utf8' }
      ).trim();
    git('init', '-q', '-b', 'dev');
    git('commit', '-q', '--allow-empty', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    git('checkout', '-q', '-b', 'side');
    git('commit', '-q', '--allow-empty', '-m', 'side');
    const side = git('rev-parse', 'HEAD');
    git('checkout', '-q', 'dev');
    git('commit', '-q', '--allow-empty', '-m', 'tip');
    const tip = git('rev-parse', 'HEAD');

    // A hook-exported GIT_DIR must not redirect the adapter.
    const saved = process.env.GIT_DIR;
    process.env.GIT_DIR = path.join(repo, 'not-a-repo');
    let adapter;
    try {
      adapter = createGit(repo);
    } finally {
      if (saved === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = saved;
    }

    expect(adapter.resolve('dev')).toBe(tip);
    expect(adapter.resolve(base)).toBe(base);
    expect(adapter.resolve(base.slice(0, 9))).toBe(base);
    expect(adapter.isAncestor(base, tip)).toBe(true);
    expect(adapter.isAncestor(tip, tip)).toBe(true);
    expect(adapter.isAncestor(side, tip)).toBe(false);
    // Not "not an ancestor" (exit 1) but a git failure (exit 128): rethrown.
    expect(() => adapter.isAncestor('0'.repeat(40), tip)).toThrow();
    expect(
      adapter.resolve('0123456789abcdef0123456789abcdef01234567')
    ).toBeNull();
    expect(adapter.resolve('deadbeef')).toBeNull();
    expect(adapter.resolve('--all')).toBeNull();
    expect(adapter.resolve('')).toBeNull();
  });
});

describe('resolveGitBinary (fixed directories, no PATH lookup)', () => {
  it('returns the absolute path from the first directory that holds git', () => {
    const empty = tempDir('epic-close-nogit-');
    const first = tempDir('epic-close-git1-');
    const second = tempDir('epic-close-git2-');
    fs.writeFileSync(path.join(first, 'git'), '');
    fs.writeFileSync(path.join(second, 'git'), '');

    expect(resolveGitBinary([empty, first, second])).toBe(
      path.join(first, 'git')
    );
  });

  it('finds git.exe for Windows installs', () => {
    const dir = tempDir('epic-close-gitexe-');
    fs.writeFileSync(path.join(dir, 'git.exe'), '');

    expect(resolveGitBinary([dir])).toBe(path.join(dir, 'git.exe'));
  });

  it('throws naming the searched directories when none holds git', () => {
    const empty = tempDir('epic-close-nogit-');

    expect(() => resolveGitBinary([empty])).toThrow(
      `check:epic-close: no git binary in ${empty}`
    );
  });
});

describe('check-sprint-status exports reused by epic-close', () => {
  it.each([
    [
      'keeps quotes and a trailing comment (spec-61-6b)',
      "---\nfinal_revision: '214ca670d' # follow-up review pass\n---\n",
      "'214ca670d' # follow-up review pass",
    ],
    [
      "returns '' raw (spec-62-2)",
      "---\nstatus: 'done'\nfinal_revision: ''\n---\n",
      "''",
    ],
    [
      'returns null for a key with no value',
      '---\nfinal_revision:\n---\n',
      null,
    ],
    [
      'returns null without frontmatter',
      '# Story\n\nfinal_revision: abc\n',
      null,
    ],
    ['ignores the body', '---\ntitle: x\n---\nfinal_revision: abc\n', null],
    [
      'reads frontmatter after a # title line (53-4)',
      '# Story 53.4\n\n---\n\nstatus: done\nfinal_revision: f9ccd36b8\n\n---\n\nStatus: Done\n',
      'f9ccd36b8',
    ],
    [
      'takes the last top-level value, not a nested one',
      '---\nmeta:\n  final_revision: nested\nfinal_revision: a\nfinal_revision: b\n---\n',
      'b',
    ],
  ])('readFrontmatterField %s', (_case, text, expected) => {
    expect(readFrontmatterField(text, 'final_revision')).toBe(expected);
  });

  it('listStoryArtifacts returns story and spec files of the same key, story files first', () => {
    const { dir } = setup({
      tracker: '',
      files: {
        'spec-9-1-alpha.md': spec('done'),
        '9-1-alpha.md': story('ready-for-dev'),
        'spec-9-2-beta.md': spec('review'),
        '9-1-alpha-REVIEW.md': '# Review\n\nStatus: done\n',
        'epic-9-retro.md': '# Retro\n',
      },
    });
    expect(listStoryArtifacts(dir)).toEqual([
      {
        key: '9-1-alpha',
        file: '9-1-alpha.md',
        kind: 'story',
        status: 'ready-for-dev',
      },
      {
        key: '9-1-alpha',
        file: 'spec-9-1-alpha.md',
        kind: 'spec',
        status: 'done',
      },
      {
        key: '9-2-beta',
        file: 'spec-9-2-beta.md',
        kind: 'spec',
        status: 'review',
      },
    ]);
  });
});
