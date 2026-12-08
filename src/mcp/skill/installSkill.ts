// SPDX-License-Identifier: EUPL-1.2
/**
 * Installs the PersonalFLOW agent skill into a skills directory.
 *
 * Mirrors `spark skill --install <dir>`: the caller names the directory, we
 * create `<dir>/use-personalflow/SKILL.md`. Nothing is guessed — an agent
 * harness decides where its skills live, and writing to a default we invented
 * would scatter files the user never asked for.
 *
 * The files written are the Skill Pack list (`renderSkillPackFiles`, Story
 * 92.2), the same list the Skill Pack ZIP is built from, so the folder cannot
 * drift from the ZIP.
 */

import * as nodeFs from 'node:fs';
import { dirname, join } from 'node:path';
import { renderSkillPackFiles, SKILL_DIR_NAME } from './skillPack';

/** Subdirectory created inside the caller's skills directory. */
export { SKILL_DIR_NAME };

/** The slice of `node:fs` this module needs — injectable for tests. */
export interface SkillFs {
  mkdirSync(path: string, options: { recursive: true }): string | undefined;
  writeFileSync(path: string, data: string, encoding: 'utf8'): void;
}

/**
 * Write the skill folder, returning the path of the SKILL.md written.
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

  const root = targetDir.trim();
  for (const file of renderSkillPackFiles(content)) {
    const target = join(root, ...file.path.split('/'));
    fs.mkdirSync(dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, 'utf8');
  }
  return join(root, SKILL_DIR_NAME, 'SKILL.md');
}
