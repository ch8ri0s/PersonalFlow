// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';

describe('Architecture: Entity import guard (ESLint)', () => {
  it('ESLint blocks `import { Entity }` from IEntityRepository', () => {
    const result = spawnSync(
      'npx',
      [
        'eslint',
        '--no-warn-ignored',
        '--no-ignore',
        'tests/fixtures/entity-import-guard/fixture-bad-import.ts',
      ],
      { encoding: 'utf8' }
    );
    const output = (result.stdout ?? '') + (result.stderr ?? '');
    expect(result.status).not.toBe(0);
    expect(output).toMatch(/no-restricted-imports/);
    expect(output).toMatch(/canonical Knowledge Graph shape/);
  });
});
