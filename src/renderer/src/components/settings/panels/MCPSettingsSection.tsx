// SPDX-License-Identifier: EUPL-1.2
/**
 * MCPSettingsSection - AI Agent Access (MCP) settings section
 * Story 32.6: Settings & Consent — MCP Integration Control
 *
 * Renders within the Integrations tab. Provides:
 * - Enable/disable toggle for MCP server access
 * - Plain-language data access description
 * - Copyable mcp.json configuration snippet
 */
import React, {
  FC,
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { Bot, Copy, Check, ChevronDown, ChevronRight } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Switch,
  Badge,
  Button,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { settingsClient } from '../../../ipc/clients';
import MCPPermissionToggles from './MCPPermissionToggles';

const MCPSettingsSection: FC = () => {
  const { tSettings } = useTranslation();
  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [configExpanded, setConfigExpanded] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [dbPath, setDbPath] = useState<string>('');
  const [mcpConfigJson, setMcpConfigJson] = useState<string>('');
  const [mcpServerPath, setMcpServerPath] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let isMounted = true;
    const loadState = async () => {
      try {
        const [settingResult, dbInfoResult] = await Promise.all([
          settingsClient.get({ key: 'mcp_enabled' }),
          settingsClient.getDatabaseInfo(),
        ]);

        if (!isMounted) return;

        if (
          settingResult?.success &&
          settingResult.data !== null &&
          settingResult.data !== undefined
        ) {
          setMcpEnabled(
            (settingResult.data as any) === true ||
              (settingResult.data as any)?.value === true
          );
        }

        if (dbInfoResult?.success && dbInfoResult.data?.database_path) {
          setDbPath(dbInfoResult.data.database_path);
        }
        if (dbInfoResult?.success && dbInfoResult.data?.mcp_server_path) {
          setMcpServerPath(dbInfoResult.data.mcp_server_path);
        }
        if (dbInfoResult?.success && dbInfoResult.data?.mcp_config_json) {
          setMcpConfigJson(dbInfoResult.data.mcp_config_json);
        }
      } catch {
        // Best-effort — defaults are sensible
      }
    };
    loadState();
    return () => {
      isMounted = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleToggle = useCallback(
    async (checked: boolean) => {
      setIsToggling(true);
      setStatusMessage(null);
      try {
        const result = await settingsClient.update({
          key: 'mcp_enabled',
          value: checked,
        });

        if (result?.success) {
          setMcpEnabled(checked);
          setStatusMessage(
            checked
              ? tSettings('integrations.mcp.enableConfirmation')
              : tSettings('integrations.mcp.disableNote')
          );
        }
      } catch {
        // Revert on failure
        setMcpEnabled(!checked);
      } finally {
        setIsToggling(false);
      }
    },
    [tSettings]
  );

  // Rendered in the main process (#737) so the command, path and env always
  // match the actual install — packaged builds launch the app binary with
  // ELECTRON_RUN_AS_NODE=1, dev runs plain `node`. The renderer must not
  // reconstruct any of that.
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

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(mcpJsonSnippet);
      setCopied(true);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may fail in some contexts
    }
  }, [mcpJsonSnippet]);

  return (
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
          data-testid="mcp-data-access-description"
        >
          {tSettings('integrations.mcp.dataAccess')}
        </p>

        <MCPPermissionToggles mcpEnabled={mcpEnabled} />

        {statusMessage && (
          <p
            className="text-sm text-muted-foreground bg-muted p-2 rounded"
            data-testid="mcp-status-message"
          >
            {statusMessage}
          </p>
        )}

        <div data-testid="mcp-config-section">
          <button
            type="button"
            className="flex items-center gap-1 text-sm font-medium text-foreground hover:text-foreground/80 w-full text-left"
            onClick={() => setConfigExpanded((prev) => !prev)}
            aria-expanded={configExpanded}
            data-testid="mcp-config-toggle"
          >
            {configExpanded ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            )}
            {tSettings('integrations.mcp.configTitle')}
          </button>

          {configExpanded && (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium">
                  {tSettings('integrations.mcp.binaryPath')}:
                </span>
                <code className="bg-muted px-1.5 py-0.5 rounded text-xs">
                  {mcpServerPath || 'dist-mcp/mcp/server.js'}
                </code>
              </div>

              {dbPath && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium">
                    {tSettings('integrations.mcp.dbPath')}:
                  </span>
                  <code className="bg-muted px-1.5 py-0.5 rounded text-xs break-all">
                    {dbPath}
                  </code>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">
                    {tSettings('integrations.mcp.mcpJsonTitle')}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCopy}
                    className="h-7 px-2 text-xs"
                    aria-label={tSettings('integrations.mcp.copyButton')}
                    data-testid="mcp-copy-button"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 mr-1" aria-hidden="true" />
                        {tSettings('integrations.mcp.copiedMessage')}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 mr-1" aria-hidden="true" />
                        {tSettings('integrations.mcp.copyButton')}
                      </>
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {tSettings('integrations.mcp.mcpJsonHint')}
                </p>
                <pre
                  className="bg-muted p-3 rounded text-xs overflow-x-auto"
                  data-testid="mcp-json-snippet"
                >
                  {mcpJsonSnippet}
                </pre>
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default MCPSettingsSection;
