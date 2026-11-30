// SPDX-License-Identifier: EUPL-1.2
/**
 * Labels of the settings host matrix (Story 71.4). Host and tool labels come
 * from i18n keys, never from a stored string: the `legacy-unnamed` grant
 * stores no display name and gets its own key.
 */
import {
  ASSISTANT_HOST_IDS,
  type AssistantHostId,
} from '../../../../../shared/agentSurface/agentSurfaceTypes';

type Translate = (key: string, params?: Record<string, unknown>) => string;

const HOSTS_KEY = 'integrations.mcp.hosts';

/** `hostId → i18n key` (under `settings.`), one entry per known host. */
export const AGENT_HOST_LABEL_KEYS: Readonly<Record<AssistantHostId, string>> =
  Object.fromEntries(
    ASSISTANT_HOST_IDS.map((hostId) => [
      hostId,
      `${HOSTS_KEY}.hostLabels.${hostId}`,
    ])
  ) as Record<AssistantHostId, string>;

/** A host's label; an id outside the closed set shows as itself. */
export function agentHostLabel(hostId: string, tSettings: Translate): string {
  const key = Object.hasOwn(AGENT_HOST_LABEL_KEYS, hostId)
    ? AGENT_HOST_LABEL_KEYS[hostId as AssistantHostId]
    : null;
  return key ? tSettings(key) : hostId;
}

/** A catalog tool's label; a tool without a key shows its name. */
export function agentToolLabel(tool: string, tSettings: Translate): string {
  return tSettings(`${HOSTS_KEY}.tools.${tool}`, { defaultValue: tool });
}

/** A key under `settings.integrations.mcp.hosts`. */
export function hostsKey(suffix: string): string {
  return `${HOSTS_KEY}.${suffix}`;
}
