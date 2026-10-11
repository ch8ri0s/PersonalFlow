// SPDX-License-Identifier: EUPL-1.2
/**
 * Installs the PersonalFLOW agent skill into a skills directory.
 *
 * Mirrors `spark skill --install <dir>`: the caller names the directory, we
 * create `<dir>/use-personalflow/SKILL.md`. Nothing is guessed — an agent
 * harness decides where its skills live, and writing to a default we invented
 * would scatter files the user never asked for.
 */

import * as nodeFs from 'node:fs';
import { join } from 'node:path';

/** Subdirectory created inside the caller's skills directory. */
export const SKILL_DIR_NAME = 'use-personalflow';

/** The slice of `node:fs` this module needs — injectable for tests. */
export interface SkillFs {
  mkdirSync(path: string, options: { recursive: true }): string | undefined;
  writeFileSync(path: string, data: string, encoding: 'utf8'): void;
}

/**
 * Write the skill document, returning the path written.
 *
 * @param targetDir Skills directory, e.g. `~/.claude/skills`.
 * @param content   Rendered SKILL.md.
 */
export function installSkill(
  targetDir: string,
  content: string,
  fs: SkillFs = nodeFs
): string {
  if (!targetDir?.trim()) {
    throw new Error(
      'A target directory is required, e.g. --install-skill ~/.claude/skills'
    );
  }

  const dir = join(targetDir.trim(), SKILL_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });

  const file = join(dir, 'SKILL.md');
  fs.writeFileSync(file, content, 'utf8');
  return file;
}
