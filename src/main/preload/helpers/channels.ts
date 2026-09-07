// SPDX-License-Identifier: EUPL-1.2
/**
 * Preload invoke/on allowlists. Values live in src/shared/ipcChannelAllowlist.ts
 * (same lists as channelRegistry + handler security). The preload bundle
 * inlines this import; do not duplicate the arrays here.
 */
import {
  IPC_CHANNEL_PREFIXES,
  IPC_EVENT_CHANNEL_PREFIXES,
  IPC_EVENT_CHANNELS,
  IPC_EXACT_INVOKE_CHANNELS,
  isIpcEventChannelAllowed,
  isIpcInvokeChannelAllowed,
} from '../../../shared/ipcChannelAllowlist';

export const ALLOWED_CHANNEL_PREFIXES = IPC_CHANNEL_PREFIXES;

export const ALLOWED_EXACT_CHANNELS = new Set<string>(
  IPC_EXACT_INVOKE_CHANNELS
);

export const VALID_EVENT_CHANNELS = new Set<string>(IPC_EVENT_CHANNELS);

export const VALID_EVENT_CHANNEL_PREFIXES = IPC_EVENT_CHANNEL_PREFIXES;

export function isAllowedChannel(channel: string): boolean {
  return isIpcInvokeChannelAllowed(channel);
}

export function isValidEventChannel(channel: string): boolean {
  return isIpcEventChannelAllowed(channel);
}
