// SPDX-License-Identifier: EUPL-1.2
/**
 * personalFlowBroker launchd registration — Epic 64.
 *
 * The broker must be running whether or not PersonalFLOW is open, and must
 * come back when it dies; that is launchd's job, registered through
 * `SMAppService` (macOS 13+) rather than the deprecated `launchctl load` /
 * `SMJobBless` paths.
 *
 * Node cannot call `SMAppService` — it is a Swift/ObjC API — so the policy
 * lives once, in the broker binary itself (`--register` / `--unregister` /
 * `--status`, see `src/macos/personalflow-broker/Sources/main.swift`), and
 * this module drives it. That keeps a single implementation instead of a
 * TypeScript re-write of the registration rules that could drift from the
 * agent it registers.
 *
 * ## The App Group gotcha
 *
 * PersonalFLOW's Electron app is not Mac App Store sandboxed. A non-sandboxed
 * containing app must use a **team-prefixed** group id
 * (`TEAMID.com.personalflow.crm.group`) to resolve the same
 * `~/Library/Group Containers/` directory the sandboxed extensions resolve.
 * With a bare group id both sides succeed and simply never see each other's
 * socket — the failure is silent. {@link resolveAppGroupIdentifier} therefore
 * refuses a group id without a plausible team prefix, and the resolved
 * container path is logged at startup as the debugging aid the spec asks for.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { app } from 'electron';
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';

const execFileAsync = promisify(execFile);

/** Base (un-prefixed) App Group id, shared with the Swift broker. */
export const BASE_APP_GROUP_ID = 'com.personalflow.crm.group';
/** launchd label; must match the bundled plist's `Label`. */
export const BROKER_LAUNCH_AGENT_LABEL = 'com.personalflow.broker';
/** Broker executable name inside the app bundle / dev build directory. */
export const BROKER_EXECUTABLE_NAME = 'personalflowbroker';
/** Overrides for dev / CI, mirrored in the Swift resolver. */
export const APP_GROUP_ID_ENV = 'PERSONALFLOW_APP_GROUP_ID';
export const TEAM_ID_ENV = 'PERSONALFLOW_TEAM_ID';
export const BROKER_PATH_ENV = 'PERSONALFLOW_BROKER_PATH';

/** `sockaddr_un.sun_path` is 104 bytes on Darwin, minus the trailing NUL. */
export const SOCKET_PATH_BYTE_LIMIT = 103;

export type BrokerRegistrationStatus =
  | 'enabled'
  | 'requires_approval'
  | 'not_registered'
  | 'not_found'
  | 'unsupported'
  | 'unknown';

export interface BrokerRegistrationResult {
  status: BrokerRegistrationStatus;
  brokerPath?: string;
  appGroupId?: string;
  containerPath?: string;
}

/** Apple Team IDs are 10 uppercase alphanumeric characters. */
export function isPlausibleTeamIdentifier(candidate: string): boolean {
  return /^[A-Z0-9]{10}$/.test(candidate);
}

/**
 * Resolves the team-prefixed App Group id, or `null` when it cannot be
 * established. Never falls back to the bare group id: that is precisely the
 * mistake that fails silently at runtime.
 */
export function resolveAppGroupIdentifier(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const explicit = env[APP_GROUP_ID_ENV]?.trim();
  if (explicit) {
    const suffix = `.${BASE_APP_GROUP_ID}`;
    if (!explicit.endsWith(suffix)) {
      logger.error('App Group id does not match the PersonalFLOW group', {
        appGroupId: explicit,
        expectedSuffix: BASE_APP_GROUP_ID,
      });
      return null;
    }
    const teamId = explicit.slice(0, -suffix.length);
    if (!isPlausibleTeamIdentifier(teamId)) {
      logger.error(
        'App Group id is missing a valid team prefix; extensions would resolve a different container',
        { appGroupId: explicit, teamId }
      );
      return null;
    }
    return explicit;
  }

  const teamId = env[TEAM_ID_ENV]?.trim();
  if (teamId && isPlausibleTeamIdentifier(teamId)) {
    return `${teamId}.${BASE_APP_GROUP_ID}`;
  }
  if (teamId) {
    logger.error('PERSONALFLOW_TEAM_ID is not a valid Apple Team ID', {
      teamId,
    });
  }
  return null;
}

/**
 * Absolute path of the App Group container, creating it when missing.
 * Returns `null` when the group id is unusable or the socket path inside it
 * would not fit in `sun_path`.
 */
export function resolveAppGroupContainer(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const appGroupId = resolveAppGroupIdentifier(env);
  if (!appGroupId) return null;

  const containerPath = join(
    homedir(),
    'Library',
    'Group Containers',
    appGroupId
  );

  const socketPath = join(containerPath, '.sock');
  if (Buffer.byteLength(socketPath, 'utf8') > SOCKET_PATH_BYTE_LIMIT) {
    logger.error(
      'App Group socket path exceeds the Unix socket length limit; the broker bridge cannot be used',
      { socketPath, limit: SOCKET_PATH_BYTE_LIMIT }
    );
    return null;
  }

  try {
    if (!existsSync(containerPath)) {
      mkdirSync(containerPath, { recursive: true, mode: 0o700 });
    }
  } catch (error) {
    logger.error('App Group container is not accessible', {
      containerPath,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
  return containerPath;
}

/**
 * Locates the broker executable.
 *
 * Packaged: `Contents/MacOS/personalflowbroker`, beside the Electron binary
 * and alongside `Contents/Library/LaunchAgents/com.personalflow.broker.plist`,
 * which is the layout `SMAppService.agent(plistName:)` requires.
 * Dev: the SwiftPM debug build output.
 */
export function resolveBrokerExecutablePath(
  env: NodeJS.ProcessEnv = process.env,
  isPackaged: boolean = app?.isPackaged ?? false
): string | null {
  const override = env[BROKER_PATH_ENV]?.trim();
  if (override) return existsSync(override) ? override : null;

  const candidates = isPackaged
    ? [join(process.resourcesPath ?? '', '..', 'MacOS', BROKER_EXECUTABLE_NAME)]
    : [
        join(
          process.cwd(),
          'src/macos/personalflow-broker/.build/debug',
          BROKER_EXECUTABLE_NAME
        ),
        join(
          process.cwd(),
          'src/macos/personalflow-broker/.build/release',
          BROKER_EXECUTABLE_NAME
        ),
      ];

  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function toStatus(raw: string): BrokerRegistrationStatus {
  const value = raw.trim().toLowerCase();
  switch (value) {
    case 'enabled':
    case 'requires_approval':
    case 'not_registered':
    case 'not_found':
      return value;
    default:
      return 'unknown';
  }
}

type ExecFileFn = (
  file: string,
  args: string[]
) => Promise<{ stdout: string; stderr: string }>;

export interface BrokerRegistrationOptions {
  env?: NodeJS.ProcessEnv;
  isPackaged?: boolean;
  /** Injected for tests. */
  run?: ExecFileFn;
}

async function invokeBroker(
  flag: '--register' | '--unregister' | '--status',
  options: BrokerRegistrationOptions
): Promise<ServiceResult<BrokerRegistrationResult>> {
  if (process.platform !== 'darwin') {
    return {
      success: true,
      data: { status: 'unsupported' },
      message: 'Broker registration is macOS-only',
    };
  }

  const env = options.env ?? process.env;
  const appGroupId = resolveAppGroupIdentifier(env);
  if (!appGroupId) {
    return {
      success: false,
      error:
        'App Group id is missing or not team-prefixed; refusing to register the broker',
      code: 'APP_GROUP_INVALID',
    };
  }

  const brokerPath = resolveBrokerExecutablePath(env, options.isPackaged);
  if (!brokerPath) {
    return {
      success: false,
      error: 'personalflowbroker executable not found',
      code: 'BROKER_NOT_FOUND',
    };
  }

  const run = options.run ?? (execFileAsync as unknown as ExecFileFn);
  try {
    const { stdout } = await run(brokerPath, [flag, '--group-id', appGroupId]);
    const status = toStatus(stdout);
    const containerPath = resolveAppGroupContainer(env) ?? undefined;

    logger.info('personalFlowBroker launchd operation completed', {
      flag,
      status,
      brokerPath,
      appGroupId,
      containerPath,
    });

    return {
      success: true,
      data: { status, brokerPath, appGroupId, containerPath },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error('personalFlowBroker launchd operation failed', {
      flag,
      brokerPath,
      error: message,
    });
    return {
      success: false,
      error: message,
      code: 'REGISTRATION_FAILED',
    };
  }
}

/**
 * Registers the broker as a launchd agent. Idempotent — the broker no-ops when
 * the agent is already enabled — so it is safe to call on every boot.
 *
 * `requires_approval` is a success: macOS has accepted the registration and is
 * waiting for the user to enable it in System Settings → Login Items.
 */
export async function registerBrokerLaunchAgent(
  options: BrokerRegistrationOptions = {}
): Promise<ServiceResult<BrokerRegistrationResult>> {
  return invokeBroker('--register', options);
}

export async function unregisterBrokerLaunchAgent(
  options: BrokerRegistrationOptions = {}
): Promise<ServiceResult<BrokerRegistrationResult>> {
  return invokeBroker('--unregister', options);
}

export async function getBrokerLaunchAgentStatus(
  options: BrokerRegistrationOptions = {}
): Promise<ServiceResult<BrokerRegistrationResult>> {
  return invokeBroker('--status', options);
}

/**
 * Boot-time entry point: logs the resolved container (the App-Group debugging
 * aid) and registers the agent, swallowing every failure.
 *
 * A missing broker or an un-prefixed group id must degrade to "macOS
 * extensions do not work this run", never to a failed app launch.
 */
export async function ensureBrokerRegistered(
  options: BrokerRegistrationOptions = {}
): Promise<BrokerRegistrationStatus> {
  const containerPath = resolveAppGroupContainer(options.env ?? process.env);
  logger.info('macOS extension bridge configuration', {
    appGroupId: resolveAppGroupIdentifier(options.env ?? process.env),
    containerPath,
    label: BROKER_LAUNCH_AGENT_LABEL,
  });

  const result = await registerBrokerLaunchAgent(options);
  if (!result.success) {
    logger.warn(
      'personalFlowBroker not registered; macOS extensions inactive',
      {
        reason: result.error,
      }
    );
    return 'unknown';
  }
  return result.data?.status ?? 'unknown';
}
