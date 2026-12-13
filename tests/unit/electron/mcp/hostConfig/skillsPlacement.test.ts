// SPDX-License-Identifier: EUPL-1.2
/**
 * The skills step (Story 92.3): Codex copy and Claude ZIP, on `mkdtemp`;
 * the launch refresh of Codex's copy, which never adds a file.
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
import { dirname, join } from 'node:path';
import {
  namesSkill,
  placeCodexSkills,
  refreshCodexSkills,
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

describe('refreshCodexSkills', { timeout: HOST_FS_TEST_TIMEOUT_MS }, () => {
  const OURS =
    '---\nname: use-personalflow\nmetadata:\n  version: 1.0.0\n---\n';
  const CURRENT = [
    {
      path: 'use-personalflow/SKILL.md',
      content:
        '---\nname: use-personalflow\nmetadata:\n  version: 2.0.0\n---\n',
    },
  ];
  const skillFile = () =>
    join(home, '.agents', 'skills', 'use-personalflow', 'SKILL.md');
  const refresh = (fs = recordingFs()) =>
    refreshCodexSkills(
      { skillsRoot: join(home, '.agents', 'skills'), files: CURRENT },
      { fs, now: steppingClock() }
    );

  it('rewrites an older copy of our skill, then is current', async () => {
    await mkdir(dirname(skillFile()), { recursive: true });
    await writeFile(skillFile(), OURS);
    expect(await refresh()).toEqual({
      status: 'refreshed',
      path: join(home, '.agents', 'skills'),
    });
    expect(await readFile(skillFile(), 'utf8')).toBe(CURRENT[0].content);
    expect(await readdir(dirname(skillFile()))).toEqual(['SKILL.md']);

    const again = recordingFs();
    expect((await refresh(again)).status).toBe('current');
    expect(again.mutated).toEqual([]);
  });

  it('never adds a skill the user removed: no file, no folder', async () => {
    const fs = recordingFs();
    expect(await refresh(fs)).toEqual({
      status: 'absent',
      path: join(home, '.agents', 'skills'),
    });
    expect(fs.mutated).toEqual([]);
    await expect(readdir(join(home, '.agents'))).rejects.toThrow();
  });

  it('leaves a SKILL.md that names another skill untouched', async () => {
    await mkdir(dirname(skillFile()), { recursive: true });
    const theirs = '---\nname: someone-else\n---\nTheirs\n';
    await writeFile(skillFile(), theirs);
    const fs = recordingFs();
    expect(await refresh(fs)).toEqual({
      status: 'not_ours',
      path: skillFile(),
    });
    expect(await readFile(skillFile(), 'utf8')).toBe(theirs);
    expect(fs.mutated).toEqual([]);
  });

  describe('a pack with a file listed before its SKILL.md', () => {
    const notes = () => join(dirname(skillFile()), 'notes.md');
    const PACK = [
      { path: 'use-personalflow/notes.md', content: 'New notes\n' },
      CURRENT[0],
    ];
    const refreshPack = (fs = recordingFs()) =>
      refreshCodexSkills(
        { skillsRoot: join(home, '.agents', 'skills'), files: PACK },
        { fs, now: steppingClock() }
      );

    it('writes nothing in a folder whose SKILL.md names another skill', async () => {
      await mkdir(dirname(skillFile()), { recursive: true });
      await writeFile(skillFile(), '---\nname: someone-else\n---\n');
      await writeFile(notes(), 'Their notes\n');
      const fs = recordingFs();
      expect((await refreshPack(fs)).status).toBe('not_ours');
      expect(await readFile(notes(), 'utf8')).toBe('Their notes\n');
      expect(fs.mutated).toEqual([]);
    });

    it('writes nothing once our SKILL.md is gone', async () => {
      await mkdir(dirname(skillFile()), { recursive: true });
      await writeFile(notes(), 'Old notes\n');
      const fs = recordingFs();
      expect((await refreshPack(fs)).status).toBe('absent');
      expect(await readFile(notes(), 'utf8')).toBe('Old notes\n');
      expect(fs.mutated).toEqual([]);
    });

    it('refreshes every file once the folder is ours', async () => {
      await mkdir(dirname(skillFile()), { recursive: true });
      await writeFile(skillFile(), OURS);
      await writeFile(notes(), 'Old notes\n');
      expect((await refreshPack()).status).toBe('refreshed');
      expect(await readFile(notes(), 'utf8')).toBe('New notes\n');
      expect(await readFile(skillFile(), 'utf8')).toBe(CURRENT[0].content);
    });
  });

  it('refuses a symlinked skill file', async () => {
    await mkdir(dirname(skillFile()), { recursive: true });
    await writeFile(join(home, 'elsewhere.md'), OURS);
    await symlink(join(home, 'elsewhere.md'), skillFile());
    expect(await refresh()).toMatchObject({
      status: 'failed',
      code: 'CONFIG_SYMLINK',
    });
    expect(await readFile(join(home, 'elsewhere.md'), 'utf8')).toBe(OURS);
  });
});

describe('namesSkill', () => {
  it('reads the frontmatter name only', () => {
    const named = (text: string) =>
      namesSkill(Buffer.from(text, 'utf8'), 'use-personalflow');
    expect(named('---\nname: use-personalflow\n---\nbody')).toBe(true);
    expect(named('---\nname: other\n---\nname: use-personalflow')).toBe(false);
    expect(named('name: use-personalflow\n')).toBe(false);
    expect(named('---\nname: use-personalflow\n')).toBe(false);
  });
});
