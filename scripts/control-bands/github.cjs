// SPDX-License-Identifier: EUPL-1.2
/**
 * Thin, read-only GitHub source for the control bands, backed by `gh api`
 * (authenticated locally by `gh auth`, in CI by GH_TOKEN = the default
 * GITHUB_TOKEN). Only GET requests; nothing here writes to GitHub or to the
 * repository. Job lists of completed runs are immutable, so they are cached
 * as files in `cacheDir` (default: the OS temp dir, never the repo).
 *
 * The orchestrator receives this object injected; tests pass a fake with the
 * same three methods and never reach this file.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

/** Fixed lookup dirs — running a bare `gh` would search PATH (Sonar S4036). */
const GH_DIRS = [
  '/usr/bin',
  '/usr/local/bin',
  '/opt/homebrew/bin',
  String.raw`C:\Program Files\GitHub CLI`,
];
const DEFAULT_CACHE_DIR = path.join(os.tmpdir(), 'personalflow-control-bands');
const RUNS_API_CAP = 1000;
const MAX_PR_PAGES = 30;

function resolveGhBinary(dirs = GH_DIRS) {
  for (const dir of dirs) {
    for (const name of ['gh', 'gh.exe']) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  throw new Error(`control-bands: no gh binary in ${dirs.join(', ')}`);
}

const parseLines = (stdout) =>
  stdout
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));

const RUN_FIELDS =
  '{id, event, status, conclusion, created_at, run_started_at, updated_at, head_branch}';
const JOB_FIELDS =
  '[.jobs[] | {name, conclusion, started_at, completed_at, steps: [(.steps // [])[] | {number}]}]';

/**
 * @param {{repo?: string, cacheDir?: string|null, ghBinary?: string,
 *   exec?: (bin: string, args: string[]) => Promise<string>}} [opts]
 *   cacheDir null disables the job cache.
 */
function createGhSource(opts = {}) {
  const cacheDir =
    opts.cacheDir === undefined ? DEFAULT_CACHE_DIR : opts.cacheDir;
  const exec =
    opts.exec ||
    (async (bin, args) =>
      (await execFileAsync(bin, args, { maxBuffer: 256 * 1024 * 1024 }))
        .stdout);
  let gh = opts.ghBinary;
  let repo = opts.repo;
  const api = (args) => {
    gh = gh || resolveGhBinary();
    return exec(gh, ['api', ...args]);
  };
  const repoName = async () => {
    repo =
      repo ||
      (await api(['repos/{owner}/{repo}', '--jq', '.full_name'])).trim();
    return repo;
  };

  async function workflowId(name) {
    const r = await repoName();
    const out = await api([
      '--paginate',
      `repos/${r}/actions/workflows?per_page=100`,
      '--jq',
      '.workflows[] | {id, name} | tojson',
    ]);
    const match = parseLines(out).find((w) => w.name === name);
    if (!match)
      throw new Error(`control-bands: no workflow named "${name}" in ${r}`);
    return match.id;
  }

  return {
    async listWorkflowRuns({ workflow, since }) {
      const r = await repoName();
      const id = await workflowId(workflow);
      const out = await api([
        '--paginate',
        `repos/${r}/actions/workflows/${id}/runs?per_page=100&created=>=${since}`,
        '--jq',
        `.workflow_runs[] | ${RUN_FIELDS} | tojson`,
      ]);
      const runs = parseLines(out);
      // The runs API returns at most 1000 results for a filtered query; a
      // full page count means older runs were dropped and the baseline would
      // be silently truncated.
      if (runs.length >= RUNS_API_CAP) {
        throw new Error(
          `control-bands: "${workflow}" returned ${runs.length} runs since ${since} — the API cap; lower history_days or --days`
        );
      }
      return runs;
    },

    async listRunJobs(runId) {
      const file =
        cacheDir && path.join(cacheDir, `jobs-${Number(runId)}.json`);
      if (file && fs.existsSync(file))
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      const r = await repoName();
      const out = await api([
        '--paginate',
        `repos/${r}/actions/runs/${Number(runId)}/jobs?per_page=100`,
        '--jq',
        `${JOB_FIELDS} | tojson`,
      ]);
      const jobs = parseLines(out).flat();
      if (file) {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(jobs));
      }
      return jobs;
    },

    /**
     * Merged PRs into `base` merged on or after `since`. Uses the pulls list
     * (covered by `pull-requests: read`; the search API is not guaranteed for
     * a private repo's GITHUB_TOKEN), newest-updated first, paging by hand
     * and stopping at the first page older than `since` — a PR merged after
     * `since` was necessarily updated after it.
     */
    async listMergedPrs({ base, since }) {
      const r = await repoName();
      const merged = [];
      for (let page = 1; page <= MAX_PR_PAGES; page++) {
        const out = await api([
          `repos/${r}/pulls?state=closed&base=${encodeURIComponent(base)}&sort=updated&direction=desc&per_page=100&page=${page}`,
          '--jq',
          '.[] | {number, created_at, merged_at, updated_at} | tojson',
        ]);
        const prs = parseLines(out);
        for (const pr of prs) {
          if (pr.merged_at && pr.merged_at.slice(0, 10) >= since) {
            merged.push({
              number: pr.number,
              created_at: pr.created_at,
              merged_at: pr.merged_at,
            });
          }
        }
        if (prs.length < 100 || prs.at(-1).updated_at.slice(0, 10) < since)
          return merged;
      }
      throw new Error(
        `control-bands: more than ${MAX_PR_PAGES} pages of closed PRs since ${since}`
      );
    },
  };
}

module.exports = { createGhSource, resolveGhBinary, DEFAULT_CACHE_DIR };
