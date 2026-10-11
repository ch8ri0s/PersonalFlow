// SPDX-License-Identifier: EUPL-1.2
/**
 * Process-level fail-closed test for the nightly ratchet CLI (Story 51.7,
 * AC3/AC6). The pure `decideRatchet` unit tests (ratchet.test.ts) cover the
 * decision logic; this file drives the ACTUAL `node eval/prompts/ratchet.mjs`
 * entry point — `main()` — end to end, because the exit-code contract and the
 * `out/candidate-baseline.json` artifact are what CI depends on and neither is
 * exercised by importing the pure function.
 *
 * ratchet.mjs reads `<evalRoot>/out/latest-metrics.json` and
 * `<evalRoot>/baselines/baseline.json` at fixed relative paths — there is no
 * arg/env override (see `main()`), so the harness stages a THROWAWAY copy of
 * `eval/prompts/` in a temp dir (the two input files under `out/` and
 * `baselines/`) and spawns the real script FROM that copy. Nothing under the
 * repo's own `eval/prompts/out/` is touched, and the temp dir is removed after
 * each case.
 *
 * `node:fs`/`os`/`path`/`child_process` are globally mocked in the node test
 * project, so this uses `createRequire` to reach the REAL modules (same pattern
 * as MacContactsBridge.test.ts).
 */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const realRequire = createRequire(import.meta.url);
const fs: typeof import('fs') = realRequire('fs');
const os: typeof import('os') = realRequire('os');
const path: typeof import('path') = realRequire('path');
const { spawnSync }: typeof import('child_process') =
  realRequire('child_process');

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const realRatchet = path.join(repoRoot, 'eval', 'prompts', 'ratchet.mjs');

let tmpDirs: string[] = [];

/**
 * Stage a temp `eval/prompts/`-shaped tree with a copy of the real ratchet.mjs
 * plus the given latest/baseline JSON, and return the copied script path so we
 * spawn it from a location whose `../../..` resolves back to the real repo (git
 * SHA lookup) but whose `out/`/`baselines/` are the temp ones.
 *
 * ratchet.mjs computes evalRoot from its OWN file location and repoRoot as
 * `evalRoot/../..`. To keep the git-metadata read working (candidate-baseline
 * provenance) while isolating the IO files, we place the script at
 * `<tmp>/eval/prompts/ratchet.mjs` and symlink `<tmp>/.git` to the real one —
 * but git provenance degrades to 'unknown' gracefully, so a plain temp tree
 * with no .git is sufficient and simpler.
 */
function stage(latest: unknown, baseline: unknown | null): string {
  // realpathSync resolves the /tmp → /private/tmp symlink on macOS: ratchet.mjs
  // only runs `main()` when `import.meta.url === pathToFileURL(argv[1])`, and a
  // symlinked spawn path breaks that equality (isMain would be false and the
  // script would exit 0 doing nothing).
  const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), 'ratchet-cli-'))
  );
  tmpDirs.push(root);
  const evalPrompts = path.join(root, 'eval', 'prompts');
  fs.mkdirSync(path.join(evalPrompts, 'out'), { recursive: true });
  fs.mkdirSync(path.join(evalPrompts, 'baselines'), { recursive: true });
  fs.copyFileSync(realRatchet, path.join(evalPrompts, 'ratchet.mjs'));
  if (latest !== null) {
    fs.writeFileSync(
      path.join(evalPrompts, 'out', 'latest-metrics.json'),
      JSON.stringify(latest)
    );
  }
  if (baseline !== null) {
    fs.writeFileSync(
      path.join(evalPrompts, 'baselines', 'baseline.json'),
      JSON.stringify(baseline)
    );
  }
  return path.join(evalPrompts, 'ratchet.mjs');
}

function runRatchet(script: string): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const res = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function candidatePath(script: string): string {
  return path.join(path.dirname(script), 'out', 'candidate-baseline.json');
}

describe('ratchet.mjs CLI (Story 51.7, AC3/AC6) — process-level fail-closed', () => {
  beforeAll(() => {
    // Sanity: the real script must exist where we copy it from.
    expect(fs.existsSync(realRatchet)).toBe(true);
  });

  afterEach(() => {
    for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true });
    tmpDirs = [];
  });

  it('exits 1 when a gating metric regressed below its floor', () => {
    const script = stage(
      {
        model: 'test-model',
        fixtures_total: 12,
        metrics: { extraction_f1: { score: 0.5, fixtures: 12 } },
      },
      { metrics: { extraction_f1: { score: 0.73, tolerance: 0.05 } } }
    );
    const { status, stdout } = runRatchet(script);
    expect(status).toBe(1);
    expect(stdout).toContain('extraction_f1');
    // No candidate baseline is written on a regression.
    expect(fs.existsSync(candidatePath(script))).toBe(false);
  });

  it('exits 1 when the latest-metrics file is missing entirely (fail closed)', () => {
    const script = stage(null, {
      metrics: { extraction_f1: { score: 0.73, tolerance: 0.05 } },
    });
    const { status, stderr } = runRatchet(script);
    expect(status).toBe(1);
    expect(stderr).toContain('not found');
    expect(fs.existsSync(candidatePath(script))).toBe(false);
  });

  it('exits 0 and writes candidate-baseline.json with provenance on improvement', () => {
    const script = stage(
      {
        model: 'test-model (dtype: q4)',
        fixtures_total: 12,
        metrics: { classification_accuracy: { score: 0.9, fixtures: 12 } },
      },
      {
        notes: 'test baseline',
        metrics: {
          classification_accuracy: { score: 0.25, tolerance: 0.05 },
        },
      }
    );
    const { status } = runRatchet(script);
    expect(status).toBe(0);

    const candidateFile = candidatePath(script);
    expect(fs.existsSync(candidateFile)).toBe(true);
    const candidate = JSON.parse(fs.readFileSync(candidateFile, 'utf8'));
    // Provenance fields the AC6 diff requires.
    expect(candidate).toHaveProperty('git_sha');
    expect(candidate).toHaveProperty('model', 'test-model (dtype: q4)');
    expect(candidate).toHaveProperty('generated_at');
    expect(typeof candidate.generated_at).toBe('string');
    // The improved metric's floor advanced to the observed value.
    expect(candidate.metrics.classification_accuracy.score).toBe(0.9);
  });
});
