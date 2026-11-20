// SPDX-License-Identifier: EUPL-1.2
/**
 * MCPPermissionToggles — "What assistants may do": three switches over the
 * `legacy-unnamed` host's grant (Story 71.3, decision B), inside the AI
 * Agent Access panel until Story 71.4's per-host matrix replaces them.
 *
 * - Read → every read tool `on` / `off`;
 * - Write → every write and propose-only tool `propose` / `off`;
 * - End relationships (the `delete` key) → `remove-relation` `propose` / `off`.
 *
 * A switch shows on when no tool of its group is `off`. Changes apply from
 * the assistant's next call. With no legacy grant yet the switches are
 * disabled and a note says why, worded by the master switch: turn agent
 * access on, or (on already, from before per-assistant permissions) turn it
 * off and on again. The grant is refetched whenever `agentAccessEnabled`
 * changes, so turning access on in the same panel enables the switches.
 * Reads and writes go through `privacyClient`.
 */
import {
  FC,
  useState,
  useCallback,
  useEffect,
  useMemo,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { Switch } from '../../../ui';
import { useTranslation } from '../../../hooks';
import { privacyClient } from '../../../ipc/clients';
import type { AgentHostGrant } from '../../../ipc/operations';
import {
  isToggleGroupOn,
  toggleGroupWrites,
  type ToggleGroup,
} from '../../../../../shared/agentSurface/agentHostGrant';
import { LEGACY_UNNAMED_HOST_ID } from '../../../../../shared/agentSurface/agentSurfaceTypes';

const LEGACY_HOST = LEGACY_UNNAMED_HOST_ID;

/** Each switch: its i18n / test id (unchanged from 69.9) and its group. */
const SWITCHES: ReadonlyArray<{
  id: 'read' | 'write' | 'delete';
  group: ToggleGroup;
}> = [
  { id: 'read', group: 'read' },
  { id: 'write', group: 'write' },
  { id: 'delete', group: 'end_relationships' },
];

function noteKeyFor(group: ToggleGroup, checked: boolean): string {
  if (checked) return 'integrations.mcp.permissions.enabledNote';
  return group === 'read'
    ? 'integrations.mcp.permissions.readDisabledNote'
    : 'integrations.mcp.permissions.disabledNote';
}

async function loadGrant(): Promise<AgentHostGrant | null> {
  try {
    const result = await privacyClient.getAgentHostGrant({
      hostId: LEGACY_HOST,
    });
    if (result?.success && result.data) return result.data;
  } catch {
    // Unknown grant: the switches stay disabled.
  }
  return null;
}

/** The legacy grant, (re)loaded on mount and whenever agent access flips. */
function useLegacyHostGrant(
  agentAccessEnabled: boolean
): [AgentHostGrant | null, Dispatch<SetStateAction<AgentHostGrant | null>>] {
  const [grant, setGrant] = useState<AgentHostGrant | null>(null);
  useEffect(() => {
    let isMounted = true;
    void loadGrant().then((loaded) => {
      if (isMounted) setGrant(loaded);
    });
    return () => {
      isMounted = false;
    };
  }, [agentAccessEnabled]);
  return [grant, setGrant];
}

export interface MCPPermissionTogglesProps {
  /** The master `mcp_enabled` switch, as the panel shows it. */
  agentAccessEnabled: boolean;
}

const MCPPermissionToggles: FC<MCPPermissionTogglesProps> = ({
  agentAccessEnabled,
}) => {
  const { tSettings } = useTranslation();
  const [grant, setGrant] = useLegacyHostGrant(agentAccessEnabled);
  const [pending, setPending] = useState<ToggleGroup | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const hasLegacyGrant = grant !== null && grant.state !== 'none';
  const entries = useMemo(() => grant?.toolModes ?? [], [grant]);

  const handleToggle = useCallback(
    async (group: ToggleGroup, checked: boolean) => {
      setPending(group);
      setNote(null);
      try {
        const result = await privacyClient.updateAgentHostGrant({
          hostId: LEGACY_HOST,
          toolModes: toggleGroupWrites(group, checked, entries),
        });
        if (!result?.success || !result.data) {
          setNote(tSettings('integrations.mcp.permissions.updateFailed'));
          return;
        }
        setGrant(result.data);
        setNote(tSettings(noteKeyFor(group, checked)));
      } catch {
        setNote(tSettings('integrations.mcp.permissions.updateFailed'));
      } finally {
        setPending(null);
      }
    },
    [entries, setGrant, tSettings]
  );

  return (
    <section className="space-y-3" data-testid="mcp-permission-toggles">
      <h4 className="text-sm font-medium text-foreground">
        {tSettings('integrations.mcp.permissions.title')}
      </h4>
      {!hasLegacyGrant && (
        <p
          className="text-xs text-muted-foreground"
          data-testid="mcp-permission-no-host"
        >
          {tSettings(
            agentAccessEnabled
              ? 'integrations.mcp.permissions.noHostEnabledNote'
              : 'integrations.mcp.permissions.noHostNote'
          )}
        </p>
      )}
      {SWITCHES.map(({ id, group }) => {
        const label = tSettings(`integrations.mcp.permissions.${id}.label`);
        return (
          <div key={id} className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-foreground">{label}</p>
              <p className="text-xs text-muted-foreground">
                {tSettings(`integrations.mcp.permissions.${id}.description`)}
              </p>
            </div>
            <Switch
              id={`mcp-allow-${id}-toggle`}
              checked={hasLegacyGrant && isToggleGroupOn(group, entries)}
              onCheckedChange={(checked: boolean) =>
                void handleToggle(group, checked)
              }
              disabled={!hasLegacyGrant || pending !== null}
              aria-label={label}
              data-testid={`mcp-allow-${id}-toggle`}
            />
          </div>
        );
      })}
      <p
        role="status"
        aria-live="polite"
        className={
          note
            ? 'text-xs text-muted-foreground bg-muted p-2 rounded'
            : 'sr-only'
        }
        data-testid="mcp-permission-note"
      >
        {note}
      </p>
    </section>
  );
};

export default MCPPermissionToggles;
