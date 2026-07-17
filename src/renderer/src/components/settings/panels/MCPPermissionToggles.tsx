// SPDX-License-Identifier: EUPL-1.2
/**
 * MCPPermissionToggles - per-category consent switches for MCP tool access
 * (read / write / delete). Renders inside MCPSettingsSection.
 *
 * Enabling a category requires restarting the MCP server in the AI client
 * (tools are registered at server startup); disabling takes effect
 * immediately (write/delete handlers re-check consent at call time).
 */
import { FC, useState, useCallback, useEffect } from 'react';
import { Switch } from '../../../ui';
import { useTranslation } from '../../../hooks';
import { settingsClient } from '../../../ipc/clients';

interface MCPPermissionTogglesProps {
  mcpEnabled: boolean;
}

/** Interpret a stored setting value (raw boolean or { value }) tolerantly. */
function coerceBoolean(data: unknown, fallback: boolean): boolean {
  if (data === true || data === false) return data;
  if (data && typeof data === 'object' && 'value' in data) {
    const inner = (data as { value: unknown }).value;
    if (inner === true || inner === false) return inner;
  }
  return fallback;
}

async function loadSetting(key: string, fallback: boolean): Promise<boolean> {
  try {
    const result = await settingsClient.get({ key });
    if (result?.success) return coerceBoolean(result.data, fallback);
  } catch {
    // Best-effort — defaults mirror the MCP server's own defaults
  }
  return fallback;
}

const MCPPermissionToggles: FC<MCPPermissionTogglesProps> = ({
  mcpEnabled,
}) => {
  const { tSettings } = useTranslation();
  const [allowRead, setAllowRead] = useState(true);
  const [allowWrite, setAllowWrite] = useState(true);
  const [allowDelete, setAllowDelete] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      const [read, write, del] = await Promise.all([
        loadSetting('mcp_allow_read', true),
        loadSetting('mcp_allow_write', true),
        loadSetting('mcp_allow_delete', false),
      ]);
      if (!isMounted) return;
      setAllowRead(read);
      setAllowWrite(write);
      setAllowDelete(del);
    };
    load();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleToggle = useCallback(
    async (key: string, checked: boolean, apply: (v: boolean) => void) => {
      try {
        const result = await settingsClient.update({ key, value: checked });
        if (result?.success) {
          apply(checked);
          setNote(
            checked
              ? tSettings('integrations.mcp.permissionEnabledNote')
              : tSettings('integrations.mcp.permissionDisabledNote')
          );
        }
      } catch {
        // Leave state unchanged on failure
      }
    },
    [tSettings]
  );

  const rows = [
    {
      key: 'mcp_allow_read',
      testId: 'mcp-allow-read-toggle',
      label: tSettings('integrations.mcp.allowRead.label'),
      description: tSettings('integrations.mcp.allowRead.description'),
      checked: allowRead,
      apply: setAllowRead,
    },
    {
      key: 'mcp_allow_write',
      testId: 'mcp-allow-write-toggle',
      label: tSettings('integrations.mcp.allowWrite.label'),
      description: tSettings('integrations.mcp.allowWrite.description'),
      checked: allowWrite,
      apply: setAllowWrite,
    },
    {
      key: 'mcp_allow_delete',
      testId: 'mcp-allow-delete-toggle',
      label: tSettings('integrations.mcp.allowDelete.label'),
      description: tSettings('integrations.mcp.allowDelete.description'),
      checked: allowDelete,
      apply: setAllowDelete,
    },
  ];

  return (
    <div className="space-y-3" data-testid="mcp-permission-toggles">
      <h4 className="text-sm font-medium text-foreground">
        {tSettings('integrations.mcp.permissionsTitle')}
      </h4>
      {rows.map((row) => (
        <div key={row.key} className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm text-foreground">{row.label}</p>
            <p className="text-xs text-muted-foreground">{row.description}</p>
          </div>
          <Switch
            id={row.testId}
            checked={row.checked}
            onCheckedChange={(checked: boolean) =>
              handleToggle(row.key, checked, row.apply)
            }
            disabled={!mcpEnabled}
            aria-label={row.label}
            data-testid={row.testId}
          />
        </div>
      ))}
      {note && (
        <p
          className="text-xs text-muted-foreground bg-muted p-2 rounded"
          data-testid="mcp-permission-note"
        >
          {note}
        </p>
      )}
    </div>
  );
};

export default MCPPermissionToggles;
