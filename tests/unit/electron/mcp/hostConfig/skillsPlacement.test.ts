// SPDX-License-Identifier: EUPL-1.2
/**
 * The skills step (Story 92.3): Codex copy and Claude ZIP, on `mkdtemp`.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
  placeCodexSkills,
  saveClaudeSkillPack,
} from '../../../../../src/electron/mcp/hostConfig/skillsPlacement';
import { recordingFs, steppingClock, tempDir } from './recordingFs';

const FILES = [{ path: 'use-personalflow/SKILL.md', content: '# Skill é\n' }];

let home: string;
beforeEach(async () => {
  home = await tempDir('skills');
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

// Real tmpdir file I/O: under load on the shared self-hosted runners these
// exceeded the 5 s default (PR #1220, after #1210 covered the sibling files).
const HOST_FS_TEST_TIMEOUT_MS = 20_000;

describe('placeCodexSkills', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  it('copies the files under the skills root, then is up_to_date', async () => {
    const skillsRoot = join(home, '.agents', 'skills');
    const fs = recordingFs();
    const deps = { fs, now: steppingClock() };
    expect(await placeCodexSkills({ skillsRoot, files: FILES }, deps)).toEqual({
      status: 'installed',
      path: skillsRoot,
    });
    expect(
      await readFile(join(skillsRoot, 'use-personalflow', 'SKILL.md'), 'utf8')
    ).toBe('# Skill é\n');
    expect(fs.mutated.every((p) => p.startsWith(home))).toBe(true);
    // No backup lands inside the folder Codex scans.
    expect(await readdir(join(skillsRoot, 'use-personalflow'))).toEqual([
      'SKILL.md',
    ]);

    const again = recordingFs();
    expect(
      await placeCodexSkills(
        { skillsRoot, files: FILES },
        { fs: again, now: steppingClock() }
      )
    ).toEqual({
      status: 'up_to_date',
      path: skillsRoot,
    });
    expect(again.mutated).toEqual([]);
  });

  it('refuses a symlinked skill folder or file', async () => {
    const skillsRoot = join(home, '.agents', 'skills');
    const elsewhere = join(home, 'elsewhere');
    await mkdir(elsewhere, { recursive: true });
    await mkdir(skillsRoot, { recursive: true });
    await symlink(elsewhere, join(skillsRoot, 'use-personalflow'));
    expect(
      await placeCodexSkills(
        { skillsRoot, files: FILES },
        { fs: recordingFs(), now: steppingClock() }
      )
    ).toMatchObject({
      status: 'failed',
      code: 'CONFIG_SYMLINK',
      retryable: true,
    });
    expect(await readdir(elsewhere)).toEqual([]);

    await rm(join(skillsRoot, 'use-personalflow'));
    await mkdir(join(skillsRoot, 'use-personalflow'));
    await writeFile(join(elsewhere, 'target.md'), 'x');
    await symlink(
      join(elsewhere, 'target.md'),
      join(skillsRoot, 'use-personalflow', 'SKILL.md')
    );
    expect(
      await placeCodexSkills(
        { skillsRoot, files: FILES },
        { fs: recordingFs(), now: steppingClock() }
      )
    ).toMatchObject({
      status: 'failed',
      code: 'CONFIG_SYMLINK',
    });
    expect(await readFile(join(elsewhere, 'target.md'), 'utf8')).toBe('x');
  });

  it('refuses a symlinked skills root or ~/.agents', async () => {
    const elsewhere = join(home, 'elsewhere');
    await mkdir(elsewhere, { recursive: true });
    await symlink(elsewhere, join(home, '.agents'));
    expect(
      await placeCodexSkills(
        { skillsRoot: join(home, '.agents', 'skills'), files: FILES },
        { fs: recordingFs(), now: steppingClock() }
      )
    ).toMatchObject({ status: 'failed', code: 'CONFIG_SYMLINK' });
    expect(await readdir(elsewhere)).toEqual([]);

    await rm(join(home, '.agents'));
    await mkdir(join(home, '.agents'));
    await symlink(elsewhere, join(home, '.agents', 'skills'));
    expect(
      await placeCodexSkills(
        { skillsRoot: join(home, '.agents', 'skills'), files: FILES },
        { fs: recordingFs(), now: steppingClock() }
      )
    ).toMatchObject({ status: 'failed', code: 'CONFIG_SYMLINK' });
    expect(await readdir(elsewhere)).toEqual([]);
  });

  it('refuses a pack path that could escape the root', async () => {
    const skillsRoot = join(home, 'skills');
    const result = await placeCodexSkills(
      { skillsRoot, files: [{ path: '../evil.md', content: 'x' }] },
      { fs: recordingFs(), now: steppingClock() }
    );
    expect(result).toMatchObject({ status: 'failed', code: 'WRITE_FAILED' });
    expect(await readdir(home)).toEqual([]);
  });
});

describe('saveClaudeSkillPack', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  it('saves the ZIP to Downloads and reports one_step_left with its path', async () => {
    const downloadsDir = join(home, 'Downloads');
    const zip = Buffer.from([0x50, 0x4b, 0x05, 0x06, 0, 0]);
    const fs = recordingFs();
    const target = join(downloadsDir, 'use-personalflow.zip');
    expect(
      await saveClaudeSkillPack(
        { downloadsDir, fileName: 'use-personalflow.zip', zip },
        { fs, now: steppingClock() }
      )
    ).toEqual({ status: 'one_step_left', path: target });
    expect((await readFile(target)).equals(zip)).toBe(true);
    expect(fs.mutated.every((p) => p.startsWith(home))).toBe(true);
    // A second save still leaves the upload to do.
    expect(
      await saveClaudeSkillPack(
        { downloadsDir, fileName: 'use-personalflow.zip', zip },
        { fs: recordingFs(), now: steppingClock() }
      )
    ).toEqual({ status: 'one_step_left', path: target });
  });
});
