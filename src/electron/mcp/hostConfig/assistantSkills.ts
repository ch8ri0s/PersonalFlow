// SPDX-License-Identifier: EUPL-1.2
/**
 * The skills an assistant gets from PersonalFLOW (Story 92.3, AD-30): the
 * one module of the writer that reads the rendered skill (`SKILL_MD`) and
 * 92.2's Skill Pack.
 *
 * - Codex (and the ChatGPT desktop app): the pack's files are copied into
 *   `<home>/.agents/skills` at Connect ({@link placeCodexSkillPack}) and
 *   refreshed at launch when they are still there
 *   ({@link refreshAssistantSkills}), so an app update reaches them.
 * - Claude Desktop: the ZIP is saved to Downloads
 *   ({@link saveClaudeDesktopSkillPack}) for the user to upload. What the
 *   user uploaded stays as it was, so the writer exposes the fingerprint
 *   of the current skill ({@link currentSkillFingerprint}); the app records
 *   the one it handed over and compares at launch.
 *
 * Loaded with `import()` by its callers: the skill text stays off main's
 * startup path.
 */
import { join } from 'node:path';
import { findHostRow, type HostTableHostId } from '../assistantHostTable';
import { SKILL_MD } from '../../../mcp/skill/skillContent';
import { skillPackFingerprint } from '../../../mcp/skill/skillFingerprint';
import {
  SKILL_PACK_FILE_NAME,
  renderSkillPackFiles,
  renderSkillPackZip,
} from '../../../mcp/skill/skillPack';
import { nodeHostConfigFs, type HostConfigFs } from './configFile';
import type { WriterDeps } from './hostConfigWriter';
import {
  placeCodexSkills,
  refreshCodexSkills,
  saveClaudeSkillPack,
  type SkillsRefreshResult,
  type SkillsStepResult,
} from './skillsPlacement';

/** The folders and seams the skill steps use (a `RegisterAssistantEnv`). */
export interface AssistantSkillsEnv {
  homeDir: string;
  downloadsDir: string;
  fs?: HostConfigFs;
  now?: () => Date;
}

/** Codex's user skills folder (AD-30): `<home>/.agents/skills`. */
export function codexSkillsRoot(homeDir: string): string {
  return join(homeDir, '.agents', 'skills');
}

/** The writer's file system and clock for `env`. */
export function writerDepsFor(env: AssistantSkillsEnv): WriterDeps {
  return {
    fs: env.fs ?? nodeHostConfigFs,
    now: env.now ?? (() => new Date()),
  };
}

/** The fingerprint of the Skill Pack this version of PersonalFLOW hands out. */
export function currentSkillFingerprint(): string {
  return skillPackFingerprint(renderSkillPackFiles(SKILL_MD));
}

/** Codex: copy the current pack's files under the skills folder. */
export function placeCodexSkillPack(
  env: AssistantSkillsEnv,
  deps: WriterDeps = writerDepsFor(env)
): Promise<SkillsStepResult> {
  return placeCodexSkills(
    {
      skillsRoot: codexSkillsRoot(env.homeDir),
      files: renderSkillPackFiles(SKILL_MD),
    },
    deps
  );
}

/** Claude Desktop: save the current Skill Pack ZIP to Downloads. */
export function saveClaudeDesktopSkillPack(
  env: AssistantSkillsEnv,
  deps: WriterDeps = writerDepsFor(env)
): Promise<SkillsStepResult> {
  return saveClaudeSkillPack(
    {
      downloadsDir: env.downloadsDir,
      fileName: SKILL_PACK_FILE_NAME,
      zip: renderSkillPackZip(renderSkillPackFiles(SKILL_MD)),
    },
    deps
  );
}

/**
 * At launch: refresh the skill files the writer placed for `hostId`, when
 * they are still there. A host whose skill the user uploads (Claude
 * Desktop) answers `skipped`.
 */
export async function refreshAssistantSkills(
  hostId: HostTableHostId,
  env: AssistantSkillsEnv
): Promise<SkillsRefreshResult> {
  if (findHostRow(hostId)?.format !== 'codex-toml') {
    return { status: 'skipped' };
  }
  return refreshCodexSkills(
    {
      skillsRoot: codexSkillsRoot(env.homeDir),
      files: renderSkillPackFiles(SKILL_MD),
    },
    writerDepsFor(env)
  );
}
