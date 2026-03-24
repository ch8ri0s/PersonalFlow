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
import React, { FC, useState, useCallback, useEffect } from 'react';
import { Bot, Copy, Check } from 'lucide-react';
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

const MCPSettingsSection: FC = () => {
  const { tSettings } = useTranslation();
  const [mcpEnabled, setMcpEnabled] = useState(true);
  const [isToggling, setIsToggling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [dbPath, setDbPath] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Load initial mcp_enabled state and database path
  useEffect(() => {
    const loadState = async () => {
      try {
        const [settingResult, dbInfoResult] = await Promise.all([
          window.kg.invoke('kg:settings:get', { key: 'mcp_enabled' }),
          window.kg.invoke('kg:settings:get-database-info', {}),
        ]);

        if (settingResult?.success && settingResult.data?.value !== undefined) {
          setMcpEnabled(settingResult.data.value === true);
        }

        if (dbInfoResult?.success && dbInfoResult.data?.database_path) {
          setDbPath(dbInfoResult.data.database_path);
        }
      } catch {
        // Best-effort — defaults are sensible
      }
    };
    loadState();
  }, []);

  const handleToggle = useCallback(
    async (checked: boolean) => {
      setIsToggling(true);
      setStatusMessage(null);
      try {
        const result = await window.kg.invoke('kg:settings:update', {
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

  const handleCopy = useCallback(async () => {
    const snippet = JSON.stringify(
      {
        mcpServers: {
          personalflow: {
            command: 'node',
            args: ['<path-to-personalflow>/dist-mcp/server.js'],
            env: {
              PERSONALFLOW_DB_PATH: dbPath || '<your-database-path>',
            },
          },
        },
      },
      null,
      2
    );

    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may fail in some contexts
    }
  }, [dbPath]);

  const mcpJsonSnippet = JSON.stringify(
    {
      mcpServers: {
        personalflow: {
          command: 'node',
          args: ['<path-to-personalflow>/dist-mcp/server.js'],
          env: {
            PERSONALFLOW_DB_PATH: dbPath || '<your-database-path>',
          },
        },
      },
    },
    null,
    2
  );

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
              variant={mcpEnabled ? 'default' : 'outline'}
              data-testid="mcp-status-badge"
            >
              {mcpEnabled
                ? tSettings('integrations.mcp.enabled')
                : tSettings('integrations.mcp.disabled')}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <label
              htmlFor="mcp-enabled-toggle"
              className="text-sm text-muted-foreground sr-only"
            >
              {tSettings('integrations.mcp.toggleLabel')}
            </label>
            <Switch
              id="mcp-enabled-toggle"
              checked={mcpEnabled}
              onCheckedChange={handleToggle}
              disabled={isToggling}
              aria-label={tSettings('integrations.mcp.toggleLabel')}
              data-testid="mcp-enabled-toggle"
            />
          </div>
        </div>
        <CardDescription className="text-xs">
          {tSettings('integrations.mcp.description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Data access description (FR68) */}
        <p
          className="text-sm text-muted-foreground"
          data-testid="mcp-data-access-description"
        >
          {tSettings('integrations.mcp.dataAccess')}
        </p>

        {/* Status message after toggle */}
        {statusMessage && (
          <p
            className="text-sm text-muted-foreground bg-muted p-2 rounded"
            data-testid="mcp-status-message"
          >
            {statusMessage}
          </p>
        )}

        {/* MCP Configuration section */}
        <div className="space-y-3" data-testid="mcp-config-section">
          <h4 className="text-sm font-medium text-foreground">
            {tSettings('integrations.mcp.configTitle')}
          </h4>

          {/* Binary path */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium">
              {tSettings('integrations.mcp.binaryPath')}:
            </span>
            <code className="bg-muted px-1.5 py-0.5 rounded text-xs">
              dist-mcp/server.js
            </code>
          </div>

          {/* Database path */}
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

          {/* mcp.json snippet */}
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
      </CardContent>
    </Card>
  );
};

export default MCPSettingsSection;
