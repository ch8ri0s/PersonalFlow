// SPDX-License-Identifier: EUPL-1.2
/**
 * A fingerprint of a rendered skill that changes only when its text does.
 *
 * The rendered SKILL.md names the app version it was written for (in
 * `metadata.version` and in its prose), so its bytes change on every
 * release. Claude Desktop keeps the skill the user uploaded; PersonalFLOW
 * records the fingerprint of the skill it last handed over and compares it
 * at launch. Hashing the raw bytes would call every release a new skill, so
 * every occurrence of the declared version is removed before hashing.
 */
import { createHash } from 'node:crypto';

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

/** sha-256 (hex) of `markdown` with its declared version removed. */
export function skillFingerprint(markdown: string): string {
  const version = skillVersion(markdown);
  const text = version ? markdown.replaceAll(version, '') : markdown;
  return createHash('sha256').update(text, 'utf8').digest('hex');
}
