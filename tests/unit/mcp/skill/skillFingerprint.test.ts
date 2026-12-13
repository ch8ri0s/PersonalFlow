// SPDX-License-Identifier: EUPL-1.2
/**
 * The Skill Pack fingerprint ignores the version the skill declares, so a
 * release that changes only the version is not a new skill; a text change,
 * in SKILL.md or in any other file of the pack, is.
 */
import { describe, it, expect } from 'vitest';
import {
  skillPackFingerprint,
  skillVersion,
} from '../../../../src/mcp/skill/skillFingerprint';
import { SKILL_MD } from '../../../../src/mcp/skill/skillContent';
import { renderSkillPackFiles } from '../../../../src/mcp/skill/skillPack';

const skill = (version: string, body: string) =>
  `---\nname: use-personalflow\nmetadata:\n  version: ${version}\n---\n\nWritten for PersonalFLOW ${version}.\n${body}\n`;
const pack = (version: string, body: string, notes?: string) => [
  { path: 'use-personalflow/SKILL.md', content: skill(version, body) },
  ...(notes === undefined
    ? []
    : [{ path: 'use-personalflow/notes.md', content: notes }]),
];

describe('skillPackFingerprint', () => {
  it('reads metadata.version from the frontmatter only', () => {
    expect(skillVersion(skill('2.0.4', 'x'))).toBe('2.0.4');
    expect(skillVersion('no frontmatter\nversion: 1.0.0\n')).toBeNull();
    expect(skillVersion('---\nname: x\n---\nversion: 1.0.0\n')).toBeNull();
    expect(skillVersion(SKILL_MD)).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('is the same across versions for the same text, in every file', () => {
    expect(skillPackFingerprint(pack('2.0.4', 'Body', 'For 2.0.4'))).toBe(
      skillPackFingerprint(pack('2.1.0', 'Body', 'For 2.1.0'))
    );
  });

  it('changes when SKILL.md changes', () => {
    expect(skillPackFingerprint(pack('2.0.4', 'Body'))).not.toBe(
      skillPackFingerprint(pack('2.0.4', 'Other body'))
    );
  });

  it('changes when another file of the pack is added or changed', () => {
    const alone = skillPackFingerprint(pack('2.0.4', 'Body'));
    const withNotes = skillPackFingerprint(pack('2.0.4', 'Body', 'Notes'));
    expect(withNotes).not.toBe(alone);
    expect(skillPackFingerprint(pack('2.0.4', 'Body', 'Other'))).not.toBe(
      withNotes
    );
  });

  it('is a sha-256 hex digest of the shipped pack', () => {
    expect(skillPackFingerprint(renderSkillPackFiles(SKILL_MD))).toMatch(
      /^[0-9a-f]{64}$/
    );
  });
});
