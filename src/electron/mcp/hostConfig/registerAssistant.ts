// SPDX-License-Identifier: EUPL-1.2
/**
 * Register PersonalFLOW with one assistant (Story 92.3, AD-30): the glue
 * behind `kg:settings:registerAssistant`.
 *
 * Host table row → config location → rendered entry → server step → skills
 * step. Each step reports its own code, and `restart_required` is true only
 * when the assistant's config or a Codex skill file changed (the Claude ZIP
 * in Downloads needs an upload, not a restart).
 *
 * The skills step goes through `assistantSkills.ts`, the writer's one
 * reader of the rendered skill. It writes no consent state, runs no CLI and
 * makes no network call.
 */
import {
  findHostRow,
  renderHostConfigEntry,
  resolveHostConfigLocation,
  type HostTableHostId,
} from '../assistantHostTable';
import type { LaunchRefusal } from '../mcpLaunchConfig';
import type { HostConfigFs } from './configFile';
import { placeHostEntry, type ServerStepResult } from './hostConfigWriter';
import type { SkillsStepResult } from './skillsPlacement';
import {
  placeCodexSkillPack,
  saveClaudeDesktopSkillPack,
  writerDepsFor,
} from './assistantSkills';

export { codexSkillsRoot } from './assistantSkills';

export interface RegisterAssistantEnv {
  platform: NodeJS.Platform;
  homeDir: string;
  appDataDir: string;
  downloadsDir: string;
  fs?: HostConfigFs;
  now?: () => Date;
}

export interface RegisterAssistantResult {
  host_id: HostTableHostId;
  server: ServerStepResult & { refusal?: LaunchRefusal };
  skills: SkillsStepResult;
  restart_required: boolean;
}

function notAttempted(
  hostId: HostTableHostId,
  server: RegisterAssistantResult['server']
): RegisterAssistantResult {
  return {
    host_id: hostId,
    server,
    skills: { status: 'skipped' },
    restart_required: false,
  };
}

/** Place PersonalFLOW's entry and skills for one host-table host. */
export async function registerAssistant(
  hostId: HostTableHostId,
  env: RegisterAssistantEnv
): Promise<RegisterAssistantResult> {
  const deps = writerDepsFor(env);
  const row = findHostRow(hostId);
  const location = row
    ? resolveHostConfigLocation(row, {
        platform: env.platform,
        homeDir: env.homeDir,
        appDataDir: env.appDataDir,
      })
    : null;
  if (!row || !location) {
    return notAttempted(hostId, {
      status: 'failed',
      code: 'UNSUPPORTED_PLATFORM',
      retryable: false,
      path: null,
    });
  }

  const render = renderHostConfigEntry(hostId);
  if (!render?.ok) {
    return notAttempted(hostId, {
      status: 'failed',
      code: 'LAUNCH_REFUSED',
      retryable: false,
      path: location.path,
      ...(render ? { refusal: render.refusal } : {}),
    });
  }

  const server = await placeHostEntry(
    {
      format: render.format,
      path: location.path,
      serverKey: render.serverKey,
      entry: render.entry,
    },
    deps
  );
  if (server.status === 'failed') return notAttempted(hostId, server);

  const skills =
    render.format === 'codex-toml'
      ? await placeCodexSkillPack(env, deps)
      : await saveClaudeDesktopSkillPack(env, deps);

  return {
    host_id: hostId,
    server,
    skills,
    restart_required:
      server.status === 'registered' || skills.status === 'installed',
  };
}
