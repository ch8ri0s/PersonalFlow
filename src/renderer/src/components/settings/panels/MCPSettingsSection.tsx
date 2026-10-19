// SPDX-License-Identifier: EUPL-1.2
/**
 * MCPSettingsSection — AI Agent Access settings panel
 * Story 69.9: Manage AI agent access from one Settings panel
 * (replaces Story 32.6 category-toggle UI)
 *
 * Renders within the Integrations tab. Provides:
 * - Master switch for mcp_enabled (default off) with consent dialog
 * - Data-flow sentence (assistant provider boundary)
 * - Snippet area (main-process rendered) + host/activity slots for 71.4 / 71.6
 */
import { FC, useCallback, useEffect, useMemo, useState } from 'react';
import { Bot } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Switch,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { settingsClient } from '../../../ipc/clients';
import {
  AgentAccessConfigSnippet,
  AgentAccessConsentDialog,
  AgentAccessDemystifierDialog,
  navigateToPrivacyAudit,
} from './MCPSettingsSection.parts';

function coerceBoolean(data: unknown): boolean {
  if (data === true || data === false) return data;
  if (data && typeof data === 'object' && 'value' in data) {
    const inner = (data as { value: unknown }).value;
    if (inner === true || inner === false) return inner;
  }
  return false;
}

interface McpUpdatePayload {
  setting?: unknown;
  audit_entry_id?: string | null;
}

function readAuditEntryId(data: unknown): string | null | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const payload = data as McpUpdatePayload;
  if (!('audit_entry_id' in payload)) return undefined;
  return payload.audit_entry_id ?? null;
}

const MCPSettingsSection: FC = () => {
  const { tSettings } = useTranslation();
  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [dbPath, setDbPath] = useState('');
  const [mcpConfigJson, setMcpConfigJson] = useState('');
  const [mcpServerPath, setMcpServerPath] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusAuditId, setStatusAuditId] = useState<string | null>(null);
  const [showConsent, setShowConsent] = useState(false);
  const [showDemystifier, setShowDemystifier] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadState = async () => {
      try {
        const [settingResult, dbInfoResult] = await Promise.all([
          settingsClient.get({ key: 'mcp_enabled' }),
          settingsClient.getDatabaseInfo(),
        ]);

        if (!isMounted) return;

        if (settingResult?.success) {
          setMcpEnabled(coerceBoolean(settingResult.data));
        }

        if (dbInfoResult?.success && dbInfoResult.data) {
          if (dbInfoResult.data.database_path) {
            setDbPath(dbInfoResult.data.database_path);
          }
          if (dbInfoResult.data.mcp_server_path) {
            setMcpServerPath(dbInfoResult.data.mcp_server_path);
          }
          if (dbInfoResult.data.mcp_config_json) {
            setMcpConfigJson(dbInfoResult.data.mcp_config_json);
          }
        }
      } catch {
        // Best-effort — defaults are sensible
      }
    };
    loadState();
    return () => {
      isMounted = false;
    };
  }, []);

  const applyMcpEnabled = useCallback(
    async (checked: boolean) => {
      setIsToggling(true);
      setStatusMessage(null);
      setStatusAuditId(null);
      try {
        const result = await settingsClient.update({
          key: 'mcp_enabled',
          value: checked,
        });

        if (!result?.success) {
          return;
        }

        setMcpEnabled(checked);
        const auditId = readAuditEntryId(result.data);

        if (checked) {
          if (auditId) {
            setStatusMessage(
              tSettings('integrations.mcp.enableConfirmationWithAudit', {
                id: auditId,
              })
            );
            setStatusAuditId(auditId);
          } else if (auditId === null) {
            setStatusMessage(
              tSettings('integrations.mcp.enableConfirmationAuditFailed')
            );
          } else {
            setStatusMessage(tSettings('integrations.mcp.enableConfirmation'));
          }
        } else {
          setStatusMessage(tSettings('integrations.mcp.disableNote'));
          if (auditId) setStatusAuditId(auditId);
        }
      } catch {
        setMcpEnabled(!checked);
      } finally {
        setIsToggling(false);
      }
    },
    [tSettings]
  );

  const handleToggle = useCallback(
    (checked: boolean) => {
      if (checked) {
        setShowConsent(true);
        return;
      }
      void applyMcpEnabled(false);
    },
    [applyMcpEnabled]
  );

  const confirmEnable = useCallback(() => {
    setShowConsent(false);
    void applyMcpEnabled(true);
  }, [applyMcpEnabled]);

  // Main-process snippet (#737) — renderer must not invent command/args/env.
  const mcpJsonSnippet = useMemo(
    () =>
      mcpConfigJson ||
      JSON.stringify(
        {
          mcpServers: {
            personalflow: {
              command: 'node',
              args: ['<path-to-personalflow>/dist-mcp/mcp/server.js'],
              env: {
                PERSONALFLOW_DB_PATH: dbPath || '<your-database-path>',
              },
            },
          },
        },
        null,
        2
      ),
    [dbPath, mcpConfigJson]
  );

  return (
    <>
      <Card data-testid="mcp-settings-section">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-foreground" aria-hidden="true" />
              <CardTitle className="text-sm font-medium text-foreground">
                {tSettings('integrations.mcp.title')}
              </CardTitle>
              <Badge
                className={mcpEnabled ? 'btn-action' : undefined}
                variant={mcpEnabled ? undefined : 'outline'}
                data-testid="mcp-status-badge"
              >
                {mcpEnabled
                  ? tSettings('integrations.mcp.enabled')
                  : tSettings('integrations.mcp.disabled')}
              </Badge>
            </div>
            <Switch
              id="mcp-enabled-toggle"
              checked={mcpEnabled}
              onCheckedChange={handleToggle}
              disabled={isToggling}
              aria-label={tSettings('integrations.mcp.toggleLabel')}
              data-testid="mcp-enabled-toggle"
            />
          </div>
          <CardDescription className="text-xs">
            {tSettings('integrations.mcp.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p
            className="text-sm text-muted-foreground"
            data-testid="mcp-data-flow-sentence"
          >
            {tSettings('integrations.mcp.dataFlowSentence')}
          </p>

          {/* Host matrix slot — Story 71.4 fills this */}
          <div data-testid="agent-host-settings-slot" />

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={navigateToPrivacyAudit}
              data-testid="agent-activity-entry"
            >
              {tSettings('integrations.mcp.agentActivityLink')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowDemystifier(true)}
              data-testid="agent-access-demystifier-open"
            >
              {tSettings('integrations.mcp.consent.whatAssistantSees')}
            </Button>
          </div>

          {statusMessage && (
            <p
              className="text-sm text-muted-foreground bg-muted p-2 rounded"
              data-testid="mcp-status-message"
            >
              {statusMessage}
              {statusAuditId && (
                <>
                  {' '}
                  <button
                    type="button"
                    className="underline text-foreground"
                    onClick={navigateToPrivacyAudit}
                    data-testid="mcp-audit-entry-link"
                  >
                    {tSettings('integrations.mcp.viewAuditEntry', {
                      id: statusAuditId,
                    })}
                  </button>
                </>
              )}
            </p>
          )}

          <AgentAccessConfigSnippet
            mcpJsonSnippet={mcpJsonSnippet}
            mcpServerPath={mcpServerPath}
            dbPath={dbPath}
          />
        </CardContent>
      </Card>

      <AgentAccessConsentDialog
        open={showConsent}
        onOpenChange={setShowConsent}
        onConfirm={confirmEnable}
        onOpenDemystifier={() => setShowDemystifier(true)}
      />

      <AgentAccessDemystifierDialog
        open={showDemystifier}
        onOpenChange={setShowDemystifier}
      />
    </>
  );
};

export default MCPSettingsSection;
