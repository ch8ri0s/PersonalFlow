// SPDX-License-Identifier: EUPL-1.2
/**
 * MCPSettingsSection — AI Agent Access settings panel
 * Story 69.9: Manage AI agent access from one Settings panel
 * (replaces Story 32.6 category-toggle UI)
 *
 * Renders within the Integrations tab. Provides:
 * - Master switch for mcp_enabled (default off) with consent dialog
 * - Data-flow sentence (assistant provider boundary)
 * - The per-host matrix (Story 71.4; replaced the 69.9 D3 interim switches)
 * - Snippet area (main-process rendered) + the activity entry for 71.6
 * - Story 92.4: "Pick an assistant", which opens the assistant guide; the
 *   snippet area is the guide's pick target (D1)
 */
import {
  FC,
  Ref,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import type { LaunchRefusal } from '../../../../../shared/agentSurface/agentSurfaceTypes';
import {
  AgentAccessConfigSnippet,
  AgentAccessConsentDialog,
  AgentAccessDemystifierDialog,
} from './MCPSettingsSection.parts';
import AgentHostMatrix from './AgentHostMatrix';
import {
  navigateToAgentActivity,
  navigateToPrivacyAudit,
} from '../../../pages/settings/settingsNavigation';

function coerceBoolean(data: unknown): boolean {
  if (data === true || data === false) return data;
  if (data && typeof data === 'object' && 'value' in data) {
    const inner = (data as { value: unknown }).value;
    if (inner === true || inner === false) return inner;
  }
  return false;
}

/**
 * Audit fields `kg:settings:update` returns for an `mcp_*` key (snake_case —
 * the settings client is deliberately untransformed).
 */
interface McpAuditOutcome {
  auditEntryId: string | null;
  unchanged: boolean;
}

function readAuditOutcome(data: unknown): McpAuditOutcome | undefined {
  if (!data || typeof data !== 'object' || !('audit_entry_id' in data)) {
    return undefined;
  }
  const payload = data as { audit_entry_id?: unknown; audit_status?: unknown };
  return {
    auditEntryId:
      typeof payload.audit_entry_id === 'string'
        ? payload.audit_entry_id
        : null,
    unchanged: payload.audit_status === 'unchanged',
  };
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Status copy for a successful switch change, per audit outcome. */
function statusMessageFor(
  checked: boolean,
  outcome: McpAuditOutcome | undefined,
  tSettings: Translate
): string {
  const prefix = checked
    ? 'integrations.mcp.enableConfirmation'
    : 'integrations.mcp.disableNote';
  if (!outcome || outcome.unchanged) return tSettings(prefix);
  if (outcome.auditEntryId) {
    return tSettings(`${prefix}WithAudit`, {
      time: new Date().toLocaleTimeString(),
    });
  }
  return tSettings(`${prefix}AuditFailed`);
}

export interface MCPSettingsSectionProps {
  /** Story 92.4: opens the assistant guide; the button shows only when set. */
  onPickAssistant?: () => void;
  /** The "Pick an assistant" button: Back from the guide focuses it. */
  pickAssistantRef?: Ref<HTMLButtonElement>;
  /** The snippet area: a guide pick scrolls to and focuses it (D1). */
  snippetAreaRef?: Ref<HTMLDivElement>;
  /** Each new non-zero value expands the snippet area. */
  snippetsExpandRequest?: number;
  /**
   * Story 92.5: each new value re-reads `mcp_enabled` and the host grants
   * (after a guided connect wrote them while the panel was hidden).
   */
  reloadRequest?: number;
}

const MCPSettingsSection: FC<MCPSettingsSectionProps> = ({
  onPickAssistant,
  pickAssistantRef,
  snippetAreaRef,
  snippetsExpandRequest,
  reloadRequest = 0,
}) => {
  const { t, tSettings } = useTranslation();
  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [dbPath, setDbPath] = useState('');
  const [mcpConfigJson, setMcpConfigJson] = useState('');
  const [mcpServerPath, setMcpServerPath] = useState('');
  // Story 70.5: named-assistant snippets, rendered in the main process.
  const [hostSnippets, setHostSnippets] = useState({
    claudeCode: '',
    codex: '',
  });
  // Story 92.1 (AD-26): the main process refused every snippet.
  const [snippetsRefused, setSnippetsRefused] = useState<LaunchRefusal | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusAuditId, setStatusAuditId] = useState<string | null>(null);
  const [showConsent, setShowConsent] = useState(false);
  const [showDemystifier, setShowDemystifier] = useState(false);
  // Synchronous re-entry guard: a double click lands before state updates.
  const inFlightRef = useRef(false);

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
          setHostSnippets({
            claudeCode: dbInfoResult.data.mcp_claude_code_snippet ?? '',
            codex: dbInfoResult.data.mcp_codex_snippet ?? '',
          });
          setSnippetsRefused(dbInfoResult.data.mcp_snippets_refused ?? null);
        }
      } catch {
        // Best-effort — defaults are sensible
      }
    };
    loadState();
    return () => {
      isMounted = false;
    };
  }, [reloadRequest]);

  const applyMcpEnabled = useCallback(
    async (checked: boolean) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setIsToggling(true);
      setStatusMessage(null);
      setStatusAuditId(null);
      try {
        const result = await settingsClient.update({
          key: 'mcp_enabled',
          value: checked,
        });
        if (!result?.success) {
          setStatusMessage(tSettings('integrations.mcp.updateFailed'));
          return;
        }
        setMcpEnabled(checked);
        const outcome = readAuditOutcome(result.data);
        setStatusMessage(statusMessageFor(checked, outcome, tSettings));
        setStatusAuditId(outcome?.auditEntryId ?? null);
      } catch {
        // The switch never moved — say so instead of "reverting" it.
        setStatusMessage(tSettings('integrations.mcp.updateFailed'));
      } finally {
        inFlightRef.current = false;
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
    if (inFlightRef.current) return;
    setShowConsent(false);
    void applyMcpEnabled(true);
  }, [applyMcpEnabled]);

  // Story 71.6: the Agent Activity tab, not the raw audit log.
  const openAgentActivity = useCallback(() => navigateToAgentActivity(), []);
  const openAuditEntry = useCallback(
    () => navigateToPrivacyAudit(statusAuditId ?? undefined),
    [statusAuditId]
  );

  // Main-process snippet (#737) — renderer must not invent command/args/env.
  const mcpJsonSnippet = useMemo(
    () =>
      mcpConfigJson ||
      JSON.stringify(
        {
          mcpServers: {
            personalflow: {
              command: 'node',
              args: [
                '<path-to-personalflow>/dist-mcp/mcp/server.js',
                '--descriptor',
                '<path-to-agent-ledger-descriptor>',
              ],
            },
          },
        },
        null,
        2
      ),
    [mcpConfigJson]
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
          {mcpEnabled && (
            <p
              className="text-sm text-muted-foreground"
              data-testid="mcp-keeps-running-in-tray"
            >
              {tSettings('integrations.mcp.keepsRunningInTray')}
            </p>
          )}

          {/* Story 71.4: one row per known Assistant Host */}
          <AgentHostMatrix
            agentAccessEnabled={mcpEnabled}
            reloadRequest={reloadRequest}
          />

          <div className="flex flex-wrap gap-2">
            {onPickAssistant && (
              <Button
                ref={pickAssistantRef}
                type="button"
                variant="outline"
                size="sm"
                onClick={onPickAssistant}
                data-testid="assistant-guide-open"
              >
                {t('onboarding.assistant.open')}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openAgentActivity}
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

          <p
            role="status"
            aria-live="polite"
            className={
              statusMessage
                ? 'text-sm text-muted-foreground bg-muted p-2 rounded'
                : 'sr-only'
            }
            data-testid="mcp-status-message"
          >
            {statusMessage}
            {statusMessage && statusAuditId && (
              <>
                {' '}
                <button
                  type="button"
                  className="underline text-foreground"
                  onClick={openAuditEntry}
                  data-testid="mcp-audit-entry-link"
                >
                  {tSettings('integrations.mcp.viewAuditEntry')}
                </button>
              </>
            )}
          </p>

          <AgentAccessConfigSnippet
            mcpJsonSnippet={mcpJsonSnippet}
            claudeCodeSnippet={hostSnippets.claudeCode}
            codexSnippet={hostSnippets.codex}
            snippetsRefused={snippetsRefused}
            mcpServerPath={mcpServerPath}
            dbPath={dbPath}
            areaRef={snippetAreaRef}
            expandRequest={snippetsExpandRequest}
          />
        </CardContent>
      </Card>

      <AgentAccessConsentDialog
        open={showConsent}
        onOpenChange={setShowConsent}
        onConfirm={confirmEnable}
        onOpenDemystifier={() => setShowDemystifier(true)}
        confirming={isToggling}
      />

      <AgentAccessDemystifierDialog
        open={showDemystifier}
        onOpenChange={setShowDemystifier}
      />
    </>
  );
};

export default MCPSettingsSection;
