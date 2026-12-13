// SPDX-License-Identifier: EUPL-1.2
/**
 * The skill fingerprint ignores the version the skill declares, so a release
 * that changes only the version is not a new skill; a text change is.
 */
import { describe, it, expect } from 'vitest';
import {
  skillFingerprint,
  skillVersion,
} from '../../../../src/mcp/skill/skillFingerprint';
import { SKILL_MD } from '../../../../src/mcp/skill/skillContent';

const skill = (version: string, body: string) =>
  `---\nname: use-personalflow\nmetadata:\n  version: ${version}\n---\n\nWritten for PersonalFLOW ${version}.\n${body}\n`;

describe('skillFingerprint', () => {
  it('reads metadata.version from the frontmatter only', () => {
    expect(skillVersion(skill('2.0.4', 'x'))).toBe('2.0.4');
    expect(skillVersion('no frontmatter\nversion: 1.0.0\n')).toBeNull();
    expect(skillVersion('---\nname: x\n---\nversion: 1.0.0\n')).toBeNull();
    expect(skillVersion(SKILL_MD)).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('is the same across versions for the same text', () => {
    expect(skillFingerprint(skill('2.0.4', 'Body'))).toBe(
      skillFingerprint(skill('2.1.0', 'Body'))
    );
  });

  it('changes when the text changes', () => {
    expect(skillFingerprint(skill('2.0.4', 'Body'))).not.toBe(
      skillFingerprint(skill('2.0.4', 'Other body'))
    );
  });

  it('is a sha-256 hex digest', () => {
    expect(skillFingerprint(SKILL_MD)).toMatch(/^[0-9a-f]{64}$/);
  });
});
