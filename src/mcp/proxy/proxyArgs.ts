// SPDX-License-Identifier: EUPL-1.2
/**
 * Launch arguments of the stdio proxy (Story 70.5).
 *
 *   server.js [--descriptor <path>] [--host <AssistantHostId>] [--profile full|slim]
 *
 * - `--descriptor` names the ledger descriptor. It only ever arrives as an
 *   argument: no environment variable can supply or override it (AD-21).
 * - `--host` defaults to `legacy-unnamed` (an install artefact written before
 *   hosts were named), `--profile` to `full`.
 * - Each flag also takes the `--flag=value` form, with the same validation.
 * - An invalid `--host` or `--profile` is an error: it is never mapped to
 *   the defaults, so a typo cannot silently run as another host.
 *
 * Unknown arguments (an old config's `--db-path`, for one) are ignored, as is
 * every environment variable.
 */
import {
  LEGACY_UNNAMED_HOST_ID,
  isAssistantHostId,
  type AssistantHostId,
} from '../../shared/agentSurface/agentSurfaceTypes';
import { isAgentProfile, type AgentProfile } from '../catalog/types';

export const DESCRIPTOR_FLAG = '--descriptor';
export const HOST_FLAG = '--host';
export const PROFILE_FLAG = '--profile';

export interface ProxyArgs {
  /** Null when no `--descriptor` was given (an old config). */
  descriptorPath: string | null;
  host: AssistantHostId;
  profile: AgentProfile;
}

export type ProxyArgsOutcome =
  { ok: true; args: ProxyArgs } | { ok: false; message: string };

/**
 * The value of `flag` (`--flag value` or `--flag=value`; the last one wins),
 * `undefined` when absent, null when it has none.
 */
function flagValue(
  argv: readonly string[],
  flag: string
): string | null | undefined {
  let found: string | null | undefined;
  const prefix = `${flag}=`;
  argv.forEach((arg, index) => {
    if (arg === flag) {
      const value = argv[index + 1];
      found = value === undefined || value.startsWith('--') ? null : value;
    } else if (arg.startsWith(prefix)) {
      found = arg.slice(prefix.length) || null;
    }
  });
  return found;
}

/** Parses the proxy's arguments (`argv` without the node and script paths). */
export function parseProxyArgs(argv: readonly string[]): ProxyArgsOutcome {
  let host: AssistantHostId = LEGACY_UNNAMED_HOST_ID;
  const hostValue = flagValue(argv, HOST_FLAG);
  if (hostValue !== undefined) {
    if (!isAssistantHostId(hostValue)) {
      return {
        ok: false,
        message:
          'PersonalFLOW proxy: --host must name a known assistant host (for example claude-code or codex-cli).',
      };
    }
    host = hostValue;
  }
  let profile: AgentProfile = 'full';
  const profileValue = flagValue(argv, PROFILE_FLAG);
  if (profileValue !== undefined) {
    if (!isAgentProfile(profileValue)) {
      return {
        ok: false,
        message: 'PersonalFLOW proxy: --profile must be full or slim.',
      };
    }
    profile = profileValue;
  }
  const descriptor = flagValue(argv, DESCRIPTOR_FLAG);
  if (descriptor === null) {
    return {
      ok: false,
      message: 'PersonalFLOW proxy: --descriptor needs a file path.',
    };
  }
  return {
    ok: true,
    args: { descriptorPath: descriptor ?? null, host, profile },
  };
}
