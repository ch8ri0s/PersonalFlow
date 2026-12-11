// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy-side `start-personalflow` tool (Story 70.5).
 *
 * - It acts only when called: never at connect, never on another tool. Its
 *   description says to call it only after a not-running answer and when the
 *   user asks to open the app (FR-L30, Story 92.10).
 * - If a ledger answers, it reports "already running" and spawns nothing.
 * - Otherwise it launches the app in the background (Story 70.6, superseding
 *   70.5 D3): `process.execPath --background`, detached, with
 *   `ELECTRON_RUN_AS_NODE` removed from the child's environment so the binary
 *   starts as the app rather than as a Node runtime. The app keeps its window
 *   hidden and shows its tray when agent access is on, and shows the window
 *   otherwise; a running instance takes the launch over and stays hidden. It
 *   returns once the process is spawned, without waiting for the app.
 * - Under plain Node (a development config, no `process.versions.electron`)
 *   there is no app binary to launch: it spawns nothing and returns
 *   `NOT_AVAILABLE_TO_HOSTS`.
 */
import {
  spawn as nodeSpawn,
  type ChildProcess,
  type SpawnOptions,
} from 'node:child_process';
import {
  agentErrorResult,
  type AgentErrorResult,
} from '../../shared/agentSurface/agentSurfaceTypes';
import { BACKGROUND_ARG } from '../../shared/appLaunch';

export const START_PERSONALFLOW_TOOL_NAME = 'start-personalflow';

/** The app's hidden-start flag (Story 70.6, D5), shared with Electron main. */
export { BACKGROUND_ARG };

/** The `tools/list` entry of `start-personalflow`. */
export const START_PERSONALFLOW_TOOL = {
  name: START_PERSONALFLOW_TOOL_NAME,
  title: 'Start PersonalFLOW',
  description:
    'Open the PersonalFLOW app on this computer so its contact tools can answer. Call it only after a PersonalFLOW tool reported that the app is not running, and only when the user asks you to open PersonalFLOW.',
  inputSchema: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false },
} as const;

export const ALREADY_RUNNING_MESSAGE = 'PersonalFLOW is already running.';
export const STARTING_MESSAGE =
  'PersonalFLOW is starting. Try your request again in a few seconds.';
export const NO_APP_BINARY_MESSAGE =
  'This PersonalFLOW connection runs on a development setup with no app to start. Open PersonalFLOW yourself.';
export const SPAWN_FAILED_MESSAGE =
  'PersonalFLOW could not be started from here. Open PersonalFLOW yourself, then try again.';

/** The `MCP_DISABLED` text, shared with the relay's refusals. */
export const MCP_DISABLED_MESSAGE =
  'AI agent access is turned off in PersonalFLOW. The user can turn it on in Settings → Integrations → AI Agent Access.';

export interface StartPersonalflowDeps {
  /** True when a ledger answers `hello`. */
  isRunning: () => Promise<boolean>;
  /**
   * True when the app runs with agent access off (a live D2 marker, or a
   * `notify disabled` on the last session): spawning would only start a
   * second instance, so the tool refuses `MCP_DISABLED` instead.
   */
  isDisabled?: () => boolean;
  spawn?: (
    command: string,
    args: string[],
    options: SpawnOptions
  ) => ChildProcess;
  execPath?: string;
  versions?: NodeJS.ProcessVersions;
  env?: NodeJS.ProcessEnv;
}

export interface StartPersonalflowResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

function textResult(text: string): StartPersonalflowResult {
  return { content: [{ type: 'text', text }] };
}

/** The child's environment: ours without `ELECTRON_RUN_AS_NODE`. */
export function appLaunchEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { ELECTRON_RUN_AS_NODE: _removed, ...rest } = env;
  return rest;
}

/** Runs `start-personalflow`. Never throws; never returns a stack. */
export async function startPersonalflow(
  deps: StartPersonalflowDeps
): Promise<StartPersonalflowResult | AgentErrorResult> {
  if (await deps.isRunning()) return textResult(ALREADY_RUNNING_MESSAGE);
  if (deps.isDisabled?.()) {
    return agentErrorResult('MCP_DISABLED', MCP_DISABLED_MESSAGE);
  }
  const versions = deps.versions ?? process.versions;
  if (!versions.electron) {
    return agentErrorResult('NOT_AVAILABLE_TO_HOSTS', NO_APP_BINARY_MESSAGE);
  }
  const spawn = deps.spawn ?? nodeSpawn;
  try {
    const child = spawn(deps.execPath ?? process.execPath, [BACKGROUND_ARG], {
      detached: true,
      stdio: 'ignore',
      env: appLaunchEnv(deps.env ?? process.env),
    });
    // Wait for the spawn itself (or its failure), never for the app.
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    child.unref();
    return textResult(STARTING_MESSAGE);
  } catch {
    return agentErrorResult('LEDGER_NOT_RUNNING', SPAWN_FAILED_MESSAGE);
  }
}
