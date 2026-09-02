// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill installation.
 *
 * The shared vitest setup mocks `fs` globally (tests/setup/vitest.setup.base.ts),
 * which would make every write here vacuously "succeed". These tests inject the
 * real `node:fs` through CJS `require` and write into a real temp directory, so
 * they exercise actual filesystem behaviour — directory creation included.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import {
  installSkill,
  SKILL_DIR_NAME,
} from '../../../../src/mcp/skill/installSkill';

const require_ = createRequire(import.meta.url);
const realFs = require_('node:fs');
const os = require_('node:os');
const path = require_('node:path');

let tmp: string;

beforeEach(() => {
  tmp = realFs.mkdtempSync(path.join(os.tmpdir(), 'pf-skill-'));
});

afterEach(() => {
  realFs.rmSync(tmp, { recursive: true, force: true });
});

describe('installSkill', () => {
  it('writes SKILL.md into a use-personalflow subdirectory', () => {
    const written = installSkill(tmp, '# hello', realFs);

    expect(written).toBe(path.join(tmp, SKILL_DIR_NAME, 'SKILL.md'));
    expect(realFs.readFileSync(written, 'utf8')).toBe('# hello');
  });

  it('creates the target directory when it does not exist', () => {
    const nested = path.join(tmp, 'a', 'b');

    const written = installSkill(nested, '# hello', realFs);

    expect(realFs.existsSync(written)).toBe(true);
  });

  it('overwrites a previously installed skill', () => {
    installSkill(tmp, '# old', realFs);
    const written = installSkill(tmp, '# new', realFs);

    expect(realFs.readFileSync(written, 'utf8')).toBe('# new');
  });

  it('refuses an empty target directory rather than writing to cwd', () => {
    expect(() => installSkill('  ', '# hello', realFs)).toThrow(
      /target directory/i
    );
  });
});
