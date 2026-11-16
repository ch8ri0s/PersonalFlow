// SPDX-License-Identifier: EUPL-1.2
/**
 * MCPPermissionToggles — "What assistants may do": the read / write / delete
 * switches behind the `mcp_allow_*` keys the agent server still enforces
 * (`src/mcp/consent.ts`). Restored inside the AI Agent Access panel (Story
 * 69.9, D3) until Story 71.4's per-host matrix replaces them.
 *
 * Enforcement differs per direction, and the notes say so:
 * - turning a category ON needs the assistant to reconnect (tools are
 *   registered when the server starts);
 * - turning write/delete OFF is refused on the next call (call-time re-check);
 * - turning read OFF only drops read tools on reconnect — the master switch
 *   above is the immediate off.
 */
import { FC, useState, useCallback, useEffect } from 'react';
import { Switch } from '../../../ui';
import { useTranslation } from '../../../hooks';
import { settingsClient } from '../../../ipc/clients';

type Category = 'read' | 'write' | 'delete';

/** Mirrors `CONSENT_DEFAULTS` in src/mcp/consent.ts. */
const CATEGORIES: ReadonlyArray<{
  id: Category;
  key: string;
  fallback: boolean;
}> = [
  { id: 'read', key: 'mcp_allow_read', fallback: true },
  { id: 'write', key: 'mcp_allow_write', fallback: true },
  { id: 'delete', key: 'mcp_allow_delete', fallback: false },
];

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
    // Best-effort — defaults mirror the agent server's own defaults
  }
  return fallback;
}

function noteKeyFor(category: Category, checked: boolean): string {
  if (checked) return 'integrations.mcp.permissions.enabledNote';
  return category === 'read'
    ? 'integrations.mcp.permissions.readDisabledNote'
    : 'integrations.mcp.permissions.disabledNote';
}

const MCPPermissionToggles: FC = () => {
  const { tSettings } = useTranslation();
  const [values, setValues] = useState<Record<Category, boolean>>({
    read: true,
    write: true,
    delete: false,
  });
  const [pending, setPending] = useState<Category | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      const [read, write, del] = await Promise.all(
        CATEGORIES.map((c) => loadSetting(c.key, c.fallback))
      );
      if (isMounted) setValues({ read, write, delete: del });
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleToggle = useCallback(
    async (category: Category, key: string, checked: boolean) => {
      setPending(category);
      setNote(null);
      try {
        const result = await settingsClient.update({ key, value: checked });
        if (!result?.success) {
          setNote(tSettings('integrations.mcp.permissions.updateFailed'));
          return;
        }
        setValues((prev) => ({ ...prev, [category]: checked }));
        setNote(tSettings(noteKeyFor(category, checked)));
      } catch {
        setNote(tSettings('integrations.mcp.permissions.updateFailed'));
      } finally {
        setPending(null);
      }
    },
    [tSettings]
  );

  return (
    <section className="space-y-3" data-testid="mcp-permission-toggles">
      <h4 className="text-sm font-medium text-foreground">
        {tSettings('integrations.mcp.permissions.title')}
      </h4>
      {CATEGORIES.map(({ id, key }) => {
        const label = tSettings(`integrations.mcp.permissions.${id}.label`);
        return (
          <div key={key} className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-foreground">{label}</p>
              <p className="text-xs text-muted-foreground">
                {tSettings(`integrations.mcp.permissions.${id}.description`)}
              </p>
            </div>
            <Switch
              id={`mcp-allow-${id}-toggle`}
              checked={values[id]}
              onCheckedChange={(checked: boolean) =>
                void handleToggle(id, key, checked)
              }
              disabled={pending !== null}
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
