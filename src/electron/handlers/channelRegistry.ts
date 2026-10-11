// SPDX-License-Identifier: EUPL-1.2
/**
 * Channel registry for CI — re-exports the shared IPC allowlist.
 * Do not add prefixes here; edit src/shared/ipcChannelAllowlist.ts.
 */

export {
  IPC_CHANNEL_PREFIXES as PRELOAD_PREFIXES,
  IPC_EXACT_INVOKE_CHANNELS as PRELOAD_EXACT_CHANNELS,
  IPC_EVENT_CHANNELS as PRELOAD_EVENT_CHANNELS,
  isIpcInvokeChannelAllowed as isChannelAllowedByPreload,
} from '../../shared/ipcChannelAllowlist';

/**
 * Returns true if the channel matches any pattern in the whitelist.
 *
 * Pattern rules:
 * - `prefix:*` matches any channel starting with `prefix:`
 * - Exact string matches otherwise (no wildcards in other positions)
 */
export function isChannelAllowedBySecurity(
  channel: string,
  whitelist: string[]
): boolean {
  if (!channel || typeof channel !== 'string') return false;

  for (const pattern of whitelist) {
    if (pattern.endsWith(':*')) {
      const prefix = pattern.slice(0, -1); // Remove the '*', keep the ':'
      if (channel.startsWith(prefix)) return true;
    } else if (channel === pattern) {
      return true;
    }
  }

  return false;
}
