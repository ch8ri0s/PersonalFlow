#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Epic-close reconciliation check — run it before an epic retrospective.
 *
 * For one epic, compares every status record that closing the epic depends
 * on, and verifies that each done story's landed revision reached dev:
 *
 *   status-mismatch, missing-story-file, untracked-story-file, slug-variant
 *       check:sprint-status's own problems, scoped to this epic, with its
 *       wording; scripts/sprint-status-exceptions.json can explain them
 *   spec-status-mismatch       a spec hidden behind the story file of the
 *                              same key disagrees with that file
 *   epic-status-mismatch       every story row is done but the epic row is
 *                              not, or the epic row is done with stories open
 *   epic-file-status-mismatch  the epic file's frontmatter `status` disagrees
 *                              with the epic row, or still holds a planning
 *                              state (draft / validated / none) although the
 *                              epic is closing (epic row done, or every story
 *                              row done)
 *   missing-final-revision     a done story has no non-empty `final_revision`
 *                              in its story or spec frontmatter
 *   revision-not-in-dev        a `final_revision` is not an ancestor of the ref
 *                              (typically a branch commit that was squashed)
 *   unknown-revision           a `final_revision` is not a hex commit SHA (a
 *                              ref name such as HEAD or dev is rejected: it
 *                              moves), or resolves to no local commit
 *
 * A story counts as done for the revision check when its tracker row or any
 * of its files says done. Only the check:sprint-status kinds can be explained
 * by an exception; the epic-close kinds always fail, because an exception for
 * them would be stale to check:sprint-status. Stale exceptions stay its job.
 *
 * Read-only: no `git fetch`, no writes. The ref and its short SHA are printed
 * so a stale origin/dev is visible — fetch first if it looks old. git is only
 * looked up when there is a revision to verify, so an epic with none runs
 * without it. A YAML null `final_revision` (`null`, `~`) counts as missing.
 *
 * Usage: npm run check:epic-close -- <epic> [--ref <git-ref>] [--epic-file <path>]
 *   <epic>       62 or epic-62
 *   --ref        default origin/dev when it resolves, else dev
 *   --epic-file  default _bmad-output/planning-artifacts/epics/epic-0*N-*.md
 * Exit: 0 = clean, 1 = mismatch, 2 = usage or setup error (bad argument, epic
 * unknown to the tracker, ref unresolvable when a revision needs it).
 */
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  parseDevelopmentStatus,
  normalizeStatus,
  readFrontmatterField,
  listStoryArtifacts,
  readStoryArtifacts,
  findProblems,
  applyExceptions,
  describeProblem,
  isStoryKey,
  DEFAULT_DIR,
  DEFAULT_EXCEPTIONS,
} = require('./check-sprint-status.cjs');

const REPO_ROOT = path.join(__dirname, '..');
const DEFAULT_EPICS_DIR = path.join(
  REPO_ROOT,
  '_bmad-output',
  'planning-artifacts',
  'epics'
);
const DEFAULT_REFS = ['origin/dev', 'dev'];
const PLANNING_STATUSES = new Set(['draft', 'validated']);
const USAGE =
  'Usage: npm run check:epic-close -- <epic> [--ref <git-ref>] [--epic-file <path>]   (<epic>: 62 or epic-62)';

/**
 * Fixed directories git is looked up in, system ones first. Running plain
 * `git` would search PATH, which runs whatever `git` an earlier, writable
 * PATH entry holds (Sonar S4036).
 */
const GIT_DIRS = [
  '/usr/bin',
  '/usr/local/bin',
  '/opt/homebrew/bin',
  String.raw`C:\Program Files\Git\cmd`,
];

/** Absolute path of the first git binary found in `dirs`. */
function resolveGitBinary(dirs = GIT_DIRS) {
  for (const dir of dirs) {
    for (const name of ['git', 'git.exe']) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error(`check:epic-close: no git binary in ${dirs.join(', ')}`);
}

/**
 * Git through execFileSync. GIT_DIR / GIT_WORK_TREE / GIT_INDEX_FILE are
 * dropped: git hooks export them, and they would point git at another repo.
 * The binary is resolved up front so a missing git fails loudly instead of
 * making every revision look unresolvable.
 */
function createGit(cwd = REPO_ROOT, gitBinary = resolveGitBinary()) {
  const env = { ...process.env };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  delete env.GIT_INDEX_FILE;
  const git = (args) =>
    execFileSync(gitBinary, args, {
      cwd,
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  return {
    /** Full SHA of the commit `rev` names, or null when it names none. */
    resolve(rev) {
      if (!rev || rev.startsWith('-')) return null;
      try {
        const sha = git([
          'rev-parse',
          '--verify',
          '--quiet',
          `${rev}^{commit}`,
        ]);
        return sha.trim() || null;
      } catch {
        return null;
      }
    },
    /** Whether commit `sha` is `refSha` or one of its ancestors. */
    isAncestor(sha, refSha) {
      try {
        git(['merge-base', '--is-ancestor', sha, refSha]);
        return true;
      } catch (error) {
        if (error.status === 1) return false;
        throw error;
      }
    },
  };
}

/** `62`, `062` or `epic-62` → `'62'`; anything else → null. */
function parseEpic(arg) {
  const m = /^(?:epic-)?(\d+)$/.exec(String(arg ?? ''));
  return m ? String(Number(m[1])) : null;
}

const FLAGS = { '--ref': 'ref', '--epic-file': 'epicFile' };

/**
 * Parse CLI arguments (without the node and script paths).
 * @returns {{ epic: string, ref?: string, epicFile?: string } | { error: string }}
 */
function parseArgs(argv) {
  const args = [...argv];
  const options = {};
  let epicArg;
  while (args.length > 0) {
    const arg = args.shift();
    const flag = Object.keys(FLAGS).find(
      (f) => arg === f || arg.startsWith(`${f}=`)
    );
    if (flag === undefined) {
      if (arg.startsWith('-')) return { error: `unknown argument "${arg}"` };
      if (epicArg !== undefined)
        return { error: `unexpected argument "${arg}"` };
      epicArg = arg;
      continue;
    }
    const value = arg === flag ? args.shift() : arg.slice(flag.length + 1);
    if (value === undefined || value === '' || value.startsWith('-')) {
      return { error: `${flag} needs a value` };
    }
    options[FLAGS[flag]] = value;
  }
  if (epicArg === undefined) return { error: 'missing <epic>' };
  const epic = parseEpic(epicArg);
  if (epic === null) return { error: `"${epicArg}" is not an epic number` };
  return { epic, ...options };
}

/** A recorded revision must be a commit SHA: a ref name moves with the branch. */
const COMMIT_SHA = /^[0-9a-f]{7,64}$/i;

/** YAML 1.2 core-schema nulls (an unquoted empty value is null too). */
const YAML_NULL = /^(?:null|Null|NULL|~)?$/;

/** Whether a raw YAML scalar is null: unquoted, after its `# comment`. */
function isYamlNull(raw) {
  return YAML_NULL.test(raw.replace(/\s#.*$/, '').trim());
}

/** A raw YAML scalar without its trailing `# comment` and quotes. */
function yamlScalar(raw) {
  return raw
    .replace(/\s#.*$/, '')
    .trim()
    .replaceAll(/^['"]|['"]$/g, '')
    .trim();
}

/** Epic files named `epic-0*N-<slug>.md` in `epicsDir`, sorted. */
function findEpicFiles(epicsDir, epic) {
  if (!fs.existsSync(epicsDir)) return [];
  const pattern = new RegExp(String.raw`^epic-0*${epic}-.+\.md$`);
  return fs
    .readdirSync(epicsDir)
    .filter((name) => pattern.test(name))
    .sort()
    .map((name) => path.join(epicsDir, name));
}

/** Epic-row rule, done-ness only: all story rows done ⇔ the epic row is done. */
function epicRowProblem(epicKey, epicStatus, storyRows) {
  const open = [...storyRows]
    .filter(([, row]) => row.status !== 'done')
    .map(([key, row]) => `${key} (${row.status})`);
  let detail = null;
  if (storyRows.size > 0 && open.length === 0 && epicStatus !== 'done') {
    detail = `all ${storyRows.size} story rows are done; expected done`;
  } else if (epicStatus === 'done' && open.length > 0) {
    detail = `but ${open.length} story row(s) are not done: ${open.join(', ')}`;
  }
  return detail === null
    ? null
    : {
        kind: 'epic-status-mismatch',
        key: epicKey,
        tracker: epicStatus,
        detail,
      };
}

/**
 * Epic-file rule: a planning state (draft, validated, none) fits any epic row
 * unless the epic is closing (row done, or every story row done); any other
 * value is a delivery claim that must equal the epic row — and be `done` once
 * every story row is.
 */
function epicFileProblem({ epicKey, epicStatus, allDone, file, text }) {
  const raw = readFrontmatterField(text, 'status');
  const fileStatus = (raw === null ? '' : normalizeStatus(raw)) || null;
  const expected = allDone || epicStatus === 'done' ? 'done' : epicStatus;
  const planning = fileStatus === null || PLANNING_STATUSES.has(fileStatus);
  const mismatch = planning
    ? expected === 'done'
    : fileStatus !== epicStatus || fileStatus !== expected;
  if (!mismatch) return null;
  // Every story row done and the file says done: the file is right and only
  // the epic row lags, which epicRowProblem already reports.
  if (allDone && fileStatus === 'done') return null;
  return {
    kind: 'epic-file-status-mismatch',
    key: epicKey,
    file,
    fileStatus,
    tracker: epicStatus,
    expected: fileStatus === expected ? null : expected,
    allDone,
  };
}

/** The epic file: `--epic-file`, else the one `epic-0*N-*.md`; null if none. */
function locateEpicFile({ epic, epicsDir, epicPath, warnings }) {
  if (epicPath) return epicPath;
  const found = findEpicFiles(epicsDir, epic);
  if (found.length > 1) {
    const names = found.map((f) => path.basename(f)).join(', ');
    warnings.push(
      `several epic files match epic-${epic}: ${names}; using the first`
    );
  }
  if (found.length === 0) {
    const where = path.relative(REPO_ROOT, epicsDir) || epicsDir;
    warnings.push(
      `no epic-0*${epic}-*.md in ${where}; epic-file comparison skipped (pass --epic-file)`
    );
  }
  return found[0] ?? null;
}

/**
 * Each story of the epic by exact key — split stories share an N-M id
 * (61-6a-i, 61-6a-ii) — with its tracker row and files. An untracked key's
 * files form their own group; a slug variant's file is never borrowed.
 */
function groupStories(storyRows, artifacts) {
  const stories = new Map();
  for (const [key, row] of storyRows)
    stories.set(key, { key, rows: [row.status], files: [] });
  for (const a of artifacts) {
    if (!stories.has(a.key))
      stories.set(a.key, { key: a.key, rows: [], files: [] });
    stories.get(a.key).files.push(a);
  }
  return [...stories.values()];
}

/**
 * Hidden specs: a spec whose story file of the same key wins the lookup and
 * disagrees with it. Story vs tracker is findProblems' status-mismatch.
 */
function specProblems(artifacts, storyRows) {
  const problems = [];
  for (const spec of artifacts.filter((a) => a.kind === 'spec')) {
    const story = artifacts.find(
      (a) => a.kind === 'story' && a.key === spec.key
    );
    if (!story || spec.status === story.status) continue;
    const tracker = storyRows.get(spec.key)?.status ?? null;
    problems.push({
      kind: 'spec-status-mismatch',
      key: spec.key,
      file: spec.file,
      fileStatus: spec.status,
      storyFile: story.file,
      storyStatus: story.status,
      tracker,
    });
  }
  return problems;
}

/** The `final_revision` values a story's files record, one per revision. */
function storyRevisions(dir, files) {
  const seen = new Map();
  for (const a of files) {
    const raw = readFrontmatterField(
      fs.readFileSync(path.join(dir, a.file), 'utf8'),
      'final_revision'
    );
    const revision = raw === null || isYamlNull(raw) ? '' : yamlScalar(raw);
    if (revision && !seen.has(revision)) seen.set(revision, a.file);
  }
  return [...seen].map(([revision, file]) => ({ revision, file }));
}

/**
 * Revisions to verify for every story that any record calls done; a done
 * story recording none is a `missing-final-revision` problem.
 */
function collectRevisions({ dir, storyRows, artifacts, problems }) {
  const toVerify = [];
  for (const story of groupStories(storyRows, artifacts)) {
    const done =
      story.rows.includes('done') ||
      story.files.some((a) => a.status === 'done');
    if (!done) continue;
    const revisions = storyRevisions(dir, story.files);
    if (revisions.length === 0) {
      problems.push({
        kind: 'missing-final-revision',
        key: story.key,
        files: story.files.map((a) => a.file),
      });
    }
    for (const r of revisions) {
      // A ref name (HEAD, dev, origin/dev) would resolve to wherever that ref
      // points today, not the commit that landed the story.
      if (COMMIT_SHA.test(r.revision)) toVerify.push({ key: story.key, ...r });
      else problems.push({ kind: 'unknown-revision', key: story.key, ...r });
    }
  }
  return toVerify;
}

/** The ref to check against: the requested one, else origin/dev, else dev. */
function resolveRef(git, ref) {
  for (const name of ref ? [ref] : DEFAULT_REFS) {
    const sha = git.resolve(name);
    if (sha) return { name, sha };
  }
  return { name: ref || DEFAULT_REFS[0], sha: null };
}

function loadExceptions() {
  return JSON.parse(fs.readFileSync(DEFAULT_EXCEPTIONS, 'utf8')).exceptions;
}

/**
 * Check that each recorded final_revision reached `ref`, pushing a problem for
 * each one that did not. Returns the resolved target, plus an `error` (and no
 * checks) when there is something to verify but no ref resolves. git is
 * created only when there is something to verify (`createGit` throws when no
 * git binary is found), so an epic with no revisions needs none.
 */
function verifyRevisions({
  git,
  gitFactory = createGit,
  ref,
  toVerify,
  problems,
}) {
  if (toVerify.length === 0) {
    return { target: { name: ref || DEFAULT_REFS[0], sha: null } };
  }
  git ??= gitFactory();
  const target = resolveRef(git, ref);
  if (toVerify.length > 0 && !target.sha) {
    const what = ref
      ? `ref ${ref} does not resolve`
      : `neither ${DEFAULT_REFS.join(' nor ')} resolves`;
    return { target, error: `${what} to a commit; pass --ref <git-ref>` };
  }
  for (const r of toVerify) {
    const sha = git.resolve(r.revision);
    if (!sha) {
      problems.push({ kind: 'unknown-revision', ...r });
    } else if (!git.isAncestor(sha, target.sha)) {
      problems.push({ kind: 'revision-not-in-dev', ...r, ref: target.name });
    }
  }
  return { target };
}

/**
 * Reconcile one epic. A bad epic, epic file or ref comes back as
 * `exitCode: 2` with an `error` instead of problems.
 */
function runCheck({
  epic,
  dir = DEFAULT_DIR,
  epicsDir = DEFAULT_EPICS_DIR,
  epicFile,
  exceptions,
  git,
  gitFactory,
  ref,
} = {}) {
  const warnings = [];
  const n = parseEpic(epic);
  const fail = (error) => ({
    epic: n,
    problems: [],
    explained: [],
    warnings,
    exitCode: 2,
    error,
  });
  if (n === null) return fail(`"${epic}" is not an epic number`);
  const epicKey = `epic-${n}`;
  const tracked = parseDevelopmentStatus(
    fs.readFileSync(path.join(dir, 'sprint-status.yaml'), 'utf8')
  );
  const epicRow = tracked.get(epicKey);
  if (!epicRow) return fail(`${epicKey} is not in sprint-status.yaml`);
  // npm runs scripts from the package root; INIT_CWD is where npm was invoked.
  const explicitEpicFile = epicFile
    ? path.resolve(process.env.INIT_CWD || process.cwd(), epicFile)
    : null;
  if (explicitEpicFile && !fs.existsSync(explicitEpicFile)) {
    return fail(`--epic-file ${epicFile} does not exist`);
  }

  const inEpic = (key) => isStoryKey(key) && key.startsWith(`${n}-`);
  const storyRows = new Map([...tracked].filter(([key]) => inEpic(key)));
  const artifacts = listStoryArtifacts(dir).filter((a) => inEpic(a.key));
  const allDone =
    storyRows.size > 0 &&
    [...storyRows.values()].every((row) => row.status === 'done');

  // check:sprint-status's own problems, scoped to the epic.
  const { unexplained, explained } = applyExceptions(
    findProblems(
      storyRows,
      readStoryArtifacts(dir).filter((a) => inEpic(a.key))
    ),
    exceptions || loadExceptions()
  );
  const problems = [...unexplained, ...specProblems(artifacts, storyRows)];

  const rowProblem = epicRowProblem(epicKey, epicRow.status, storyRows);
  if (rowProblem) problems.push(rowProblem);

  const epicPath = locateEpicFile({
    epic: n,
    epicsDir,
    epicPath: explicitEpicFile,
    warnings,
  });
  const fileProblem =
    epicPath &&
    epicFileProblem({
      epicKey,
      epicStatus: epicRow.status,
      allDone,
      file: path.basename(epicPath),
      text: fs.readFileSync(epicPath, 'utf8'),
    });
  if (fileProblem) problems.push(fileProblem);

  const toVerify = collectRevisions({ dir, storyRows, artifacts, problems });
  const { target, error } = verifyRevisions({
    git,
    gitFactory,
    ref,
    toVerify,
    problems,
  });
  if (error) return fail(error);

  return {
    epic: n,
    problems,
    explained,
    warnings,
    ref: target,
    exitCode: problems.length > 0 ? 1 : 0,
  };
}

const status = (s) => s ?? '(no status)';

function describe(p) {
  switch (p.kind) {
    case 'spec-status-mismatch':
      return `${p.key}: ${p.file} says ${status(p.fileStatus)}; ${p.storyFile} says ${status(p.storyStatus)}, tracker=${p.tracker ?? '(untracked)'}`;
    case 'epic-status-mismatch':
      return `${p.key}: tracker=${p.tracker}, ${p.detail}`;
    case 'epic-file-status-mismatch': {
      const why = `tracker ${p.key}=${p.tracker}${p.allDone ? ', all story rows done' : ''}`;
      return p.expected
        ? `${p.file}: status ${p.fileStatus ?? '(none)'}, expected ${p.expected} (${why})`
        : `${p.file}: status ${p.fileStatus}, but ${why}`;
    }
    case 'missing-final-revision':
      return p.files.length > 0
        ? `${p.key}: done, but no final_revision in ${p.files.join(', ')}`
        : `${p.key}: done, but no story or spec file records a final_revision`;
    case 'revision-not-in-dev':
      return `${p.key}: final_revision ${p.revision} (${p.file}) is not an ancestor of ${p.ref} — record the commit that landed on dev (e.g. the squash merge), or \`git fetch\` if ${p.ref} predates the merge`;
    case 'unknown-revision':
      return `${p.key}: final_revision ${p.revision} (${p.file}) is no local commit — check the SHA, or fetch if it is newer than your clone`;
    default:
      return describeProblem(p);
  }
}

/** CLI entry; `options` (dir, epicsDir, git, …) reach runCheck — for tests. */
function main(argv = process.argv.slice(2), options = {}) {
  const parsed = parseArgs(argv);
  if ('error' in parsed) {
    console.error(`check:epic-close: ${parsed.error}.\n${USAGE}`);
    return 2;
  }
  let result;
  try {
    result = runCheck({ ...options, ...parsed });
  } catch (error) {
    console.error(`check:epic-close: ${error.message}`);
    return 2;
  }
  if (result.error) {
    console.error(`check:epic-close: ${result.error}.`);
    return 2;
  }
  const { epic, problems, explained, warnings, ref, exitCode } = result;
  for (const w of warnings) console.log(`  ⚠ ${w}`);
  for (const p of problems) console.log(`  ✗ [${p.kind}] ${describe(p)}`);
  for (const p of explained)
    console.log(`  ~ [${p.kind}] ${describe(p)} (explained: ${p.reason})`);
  console.log(
    `\nref: ${ref.name} @ ${ref.sha ? ref.sha.slice(0, 9) : '(unresolved, not needed)'}`
  );
  console.log(
    `epic-close ${epic}: ${problems.length} problem(s), ${explained.length} explained.`
  );
  if (exitCode === 0)
    console.log(
      `✅ Epic ${epic} reconciles: statuses agree and every done story's revision is in ${ref.name}.`
    );
  return exitCode;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  runCheck,
  parseArgs,
  parseEpic,
  createGit,
  resolveGitBinary,
  describe,
  main,
  USAGE,
};
