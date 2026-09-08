// SPDX-License-Identifier: EUPL-1.2
/**
 * Circular dependency gate (ARCH-03 / modernization Phase 0).
 * Fails if madge finds any cycles under src/.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const ROOT = join(__dirname, '../../..');

describe('Circular dependency gate', () => {
  it('madge reports zero circular dependencies in src/', () => {
    let stdout = '';
    let stderr = '';
    let code = 0;
    try {
      stdout = execFileSync('npx', ['madge', '--circular', '--json', 'src/'], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, npm_config_yes: 'true' },
      });
    } catch (err) {
      const e = err as { status?: number; stdout?: string; stderr?: string };
      code = e.status ?? 1;
      stdout = e.stdout ?? '';
      stderr = e.stderr ?? '';
    }

    let cycles: string[][] = [];
    try {
      // madge --json prints the cycle array (possibly after npm warn lines)
      const jsonStart = stdout.indexOf('[');
      cycles = jsonStart >= 0 ? JSON.parse(stdout.slice(jsonStart)) : [];
    } catch {
      throw new Error(
        `Could not parse madge JSON output.\nstdout:\n${stdout}\nstderr:\n${stderr}`
      );
    }

    expect(
      cycles,
      `Circular dependencies found (${cycles.length}):\n${cycles
        .map((c) => c.join(' → '))
        .join('\n')}`
    ).toEqual([]);
    // madge exits 1 when cycles exist; once clean, exit should be 0
    expect(code).toBe(0);
  }, 60_000);
});
