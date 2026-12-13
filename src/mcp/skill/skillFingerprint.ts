// SPDX-License-Identifier: EUPL-1.2
/**
 * A fingerprint of the Skill Pack that changes only when its text does.
 *
 * The rendered SKILL.md names the app version it was written for (in
 * `metadata.version` and in its prose), so its bytes change on every
 * release. Claude Desktop keeps the skill the user uploaded; PersonalFLOW
 * records the fingerprint of the pack it last handed over and compares it
 * at launch. Hashing the raw bytes would call every release a new skill, so
 * every occurrence of the declared version is removed before hashing.
 */
import { createHash } from 'node:crypto';
import type { SkillPackFile } from './skillPack';

/** `metadata.version` in the skill's frontmatter, or null. */
export function skillVersion(markdown: string): string | null {
  if (!markdown.startsWith('---\n')) return null;
  const end = markdown.indexOf('\n---', 4);
  if (end < 0) return null;
  const match = /^[ \t]*version:[ \t]*(\S+)[ \t]*$/m.exec(
    markdown.slice(4, end)
  );
  return match ? match[1] : null;
}

/**
 * sha-256 (hex) of the pack's files, each path and text in list order, with
 * the version its SKILL.md declares removed from every file. Any file of
 * the pack counts, so a file added or changed beside SKILL.md is a new skill.
 */
export function skillPackFingerprint(files: readonly SkillPackFile[]): string {
  const skill = files.find((file) => file.path.endsWith('/SKILL.md'));
  const version = skill ? skillVersion(skill.content) : null;
  const hash = createHash('sha256');
  for (const file of files) {
    const text = version ? file.content.replaceAll(version, '') : file.content;
    hash.update(`${file.path}\u0000${text}\u0000`, 'utf8');
  }
  return hash.digest('hex');
}
