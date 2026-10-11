// SPDX-License-Identifier: EUPL-1.2
/**
 * Skill CLI flags on the MCP server entry point.
 *
 * These run before the database is opened and before the `mcp_enabled` master
 * gate, so the parser must be a pure function of argv — a flag that needed
 * services could not be honoured at the one moment the user needs it: before
 * they have enabled the server at all.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  parseSkillCommand,
  runSkillCommand,
} from '../../../../src/mcp/skill/skillCli';
import { SKILL_MD } from '../../../../src/mcp/skill/skillContent';

describe('parseSkillCommand', () => {
  it('returns null for a normal server start so the server still boots', () => {
    expect(parseSkillCommand(['node', 'server.js'])).toBeNull();
    expect(
      parseSkillCommand(['node', 'server.js', '--db-path', '/tmp/x.db'])
    ).toBeNull();
  });

  it('parses --install-skill with its target directory', () => {
    expect(
      parseSkillCommand([
        'node',
        'server.js',
        '--install-skill',
        '~/.claude/skills',
      ])
    ).toEqual({ kind: 'install', targetDir: '~/.claude/skills' });
  });

  it('parses --print-skill', () => {
    expect(parseSkillCommand(['node', 'server.js', '--print-skill'])).toEqual({
      kind: 'print',
    });
  });

  it('reports a missing directory rather than silently taking the next flag', () => {
    expect(
      parseSkillCommand(['node', 'server.js', '--install-skill', '--db-path'])
    ).toEqual({ kind: 'install', targetDir: '' });
  });
});

describe('runSkillCommand', () => {
  it('prints the skill document to stdout', () => {
    const stdout = vi.fn();

    runSkillCommand({ kind: 'print' }, { stdout });

    expect(stdout).toHaveBeenCalledWith(SKILL_MD);
  });

  it('installs the document and reports where it landed', () => {
    const stdout = vi.fn();
    const install = vi
      .fn()
      .mockReturnValue('/skills/use-personalflow/SKILL.md');

    runSkillCommand(
      { kind: 'install', targetDir: '/skills' },
      { stdout, install }
    );

    expect(install).toHaveBeenCalledWith('/skills', SKILL_MD);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining('/skills/use-personalflow/SKILL.md')
    );
  });
});
