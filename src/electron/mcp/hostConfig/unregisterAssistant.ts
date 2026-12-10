// SPDX-License-Identifier: EUPL-1.2
/**
 * Unregister PersonalFLOW from one assistant (Story 92.8, AD-30): the glue
 * behind the removal half of `kg:settings:revokeAssistant`.
 *
 * Host table row → config location → server step → skills step, each with
 * its own code. Mirrors {@link registerAssistant} with one difference: the
 * launch entry is not rendered. Removal decides "ours" from the file alone
 * (`launchesProxy`), so an app that moved since it placed the entry can
 * still remove it.
 *
 * - A host without a row (Other, `legacy-unnamed`, Cursor and the rest) is
 *   `manual`: the user removes PersonalFLOW from that assistant's settings.
 * - Claude Desktop's skills were uploaded by the user (Customize > Skills):
 *   `manual`. The Skill Pack ZIP in Downloads is never touched.
 * - The skills step runs even when the server step failed or is manual: it
 *   is independent and idempotent, and a Try again repeats both.
 *
 * Writes no consent state, runs no CLI and makes no network call.
 */
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import { findHostRow, resolveHostConfigLocation } from '../assistantHostTable';
import { SKILL_MD } from '../../../mcp/skill/skillContent';
import { renderSkillPackFiles } from '../../../mcp/skill/skillPack';
import { nodeHostConfigFs } from './configFile';
import type { WriterDeps } from './hostConfigWriter';
import { removeHostEntry, type ServerRemovalResult } from './hostEntryRemoval';
import {
  codexSkillsRoot,
  type RegisterAssistantEnv,
} from './registerAssistant';
import { removeCodexSkills, type SkillsRemovalResult } from './skillsPlacement';

export interface UnregisterAssistantResult {
  host_id: AssistantHostId;
  server: ServerRemovalResult;
  skills: SkillsRemovalResult;
}

/** Remove PersonalFLOW's entry and copied skills for one host. */
export async function unregisterAssistant(
  hostId: AssistantHostId,
  env: RegisterAssistantEnv
): Promise<UnregisterAssistantResult> {
  const deps: WriterDeps = {
    fs: env.fs ?? nodeHostConfigFs,
    now: env.now ?? (() => new Date()),
  };
  const row = findHostRow(hostId);
  const location = row
    ? resolveHostConfigLocation(row, {
        platform: env.platform,
        homeDir: env.homeDir,
        appDataDir: env.appDataDir,
      })
    : null;
  if (!row || !location) {
    return {
      host_id: hostId,
      server: { status: 'manual', reason: 'no_row', path: null },
      skills: { status: 'skipped' },
    };
  }

  const server = await removeHostEntry(
    { format: row.format, path: location.path, serverKey: row.serverKey },
    deps
  );
  const skills: SkillsRemovalResult =
    row.format === 'codex-toml'
      ? await removeCodexSkills(
          {
            skillsRoot: codexSkillsRoot(env.homeDir),
            files: renderSkillPackFiles(SKILL_MD),
          },
          deps
        )
      : { status: 'manual', path: null };
  return { host_id: hostId, server, skills };
}
