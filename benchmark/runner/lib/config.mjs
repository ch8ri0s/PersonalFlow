// SPDX-License-Identifier: EUPL-1.2
/**
 * Config + env loading for the benchmark harness.
 */
import fs from 'node:fs';
import path from 'node:path';

export const BENCH_ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../..'
);

/** Minimal .env parser (KEY=VALUE lines, # comments). No dependency. */
export function loadEnv(envPath = path.join(BENCH_ROOT, '.env')) {
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) env[key] = val;
  }
  return env;
}

export function loadModelsConfig() {
  return JSON.parse(
    fs.readFileSync(path.join(BENCH_ROOT, 'config', 'models.json'), 'utf8')
  );
}

export function loadRunnerConfig() {
  return JSON.parse(
    fs.readFileSync(path.join(BENCH_ROOT, 'config', 'runner.json'), 'utf8')
  );
}

/** List task directories (absolute) sorted by id. */
export function listTasks() {
  const tasksDir = path.join(BENCH_ROOT, 'tasks');
  return fs
    .readdirSync(tasksDir)
    .filter((d) => fs.existsSync(path.join(tasksDir, d, 'meta.json')))
    .sort()
    .map((d) => path.join(tasksDir, d));
}

export function loadTask(taskDir) {
  const meta = JSON.parse(
    fs.readFileSync(path.join(taskDir, 'meta.json'), 'utf8')
  );
  const prompt = fs.readFileSync(path.join(taskDir, 'prompt.md'), 'utf8');
  const contextDir = path.join(taskDir, 'context');
  const contextFiles = fs.existsSync(contextDir)
    ? fs
        .readdirSync(contextDir)
        .filter((f) => fs.statSync(path.join(contextDir, f)).isFile())
        .map((f) => ({
          name: f,
          content: fs.readFileSync(path.join(contextDir, f), 'utf8'),
          readonly: (meta.readonly_context ?? []).includes(f),
        }))
    : [];
  return { taskDir, meta, prompt, contextFiles };
}

/**
 * Assemble the full model-facing prompt from prompt.md + context files.
 */
export function buildPrompt(task) {
  const parts = [task.prompt.trimEnd(), ''];
  for (const cf of task.contextFiles) {
    const label = cf.readonly
      ? `CONTEXT FILE (read-only, do NOT modify): ${cf.name}`
      : `CONTEXT FILE: ${cf.name}`;
    parts.push(`=== ${label} ===`);
    parts.push('```ts');
    parts.push(cf.content.trimEnd());
    parts.push('```');
    parts.push('');
  }
  return parts.join('\n');
}
