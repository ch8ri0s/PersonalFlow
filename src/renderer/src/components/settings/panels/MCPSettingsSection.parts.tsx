// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Agent Access panel parts — Story 69.9
 * Consent dialog, demystifier dialog, and config snippet block.
 */
import { FC, useCallback, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import {
  AGENT_ACCESS_SAMPLE_REQUEST_JSON,
  AGENT_ACCESS_SAMPLE_RESPONSE_JSON,
  AGENT_ACCESS_SAMPLE_TOOL,
} from './agentAccessDemystifierFixture';

/** Custom event Settings listens for to open Privacy → Audit Log. */
export const SETTINGS_NAVIGATE_EVENT = 'personalflow:settings-navigate';

export function navigateToPrivacyAudit(): void {
  window.dispatchEvent(
    new CustomEvent(SETTINGS_NAVIGATE_EVENT, {
      detail: { tab: 'privacy', section: 'audit' },
    })
  );
}

const RECEIVES_ITEMS = [
  { id: 'name', key: 'integrations.mcp.consent.receivesName' },
  { id: 'company', key: 'integrations.mcp.consent.receivesCompany' },
  { id: 'role', key: 'integrations.mcp.consent.receivesRole' },
  { id: 'summary', key: 'integrations.mcp.consent.receivesSummary' },
] as const;

const NEVER_ITEMS = [
  { id: 'email', key: 'integrations.mcp.consent.neverEmail' },
  { id: 'phone', key: 'integrations.mcp.consent.neverPhone' },
  { id: 'notes', key: 'integrations.mcp.consent.neverNotes' },
] as const;

const YOU_CAN_ITEMS = [
  { id: 'turnOff', key: 'integrations.mcp.consent.youCanTurnOff' },
  { id: 'activity', key: 'integrations.mcp.consent.youCanActivity' },
  { id: 'export', key: 'integrations.mcp.consent.youCanExport' },
] as const;

export const AgentAccessConsentDialog: FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  onOpenDemystifier: () => void;
}> = ({ open, onOpenChange, onConfirm, onOpenDemystifier }) => {
  const { tSettings, tCommon } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="agent-access-consent-dialog">
        <DialogHeader>
          <DialogTitle>
            {tSettings('integrations.mcp.consent.title')}
          </DialogTitle>
          <DialogDescription>
            {tSettings('integrations.mcp.consent.description')}
          </DialogDescription>
        </DialogHeader>

        <section
          className="space-y-2"
          data-testid="agent-access-consent-receives"
        >
          <h4 className="text-sm font-semibold">
            {tSettings('integrations.mcp.consent.receivesTitle')}
          </h4>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {RECEIVES_ITEMS.map((item) => (
              <li key={item.id}>{tSettings(item.key)}</li>
            ))}
          </ul>
        </section>

        <section className="space-y-2" data-testid="agent-access-consent-never">
          <h4 className="text-sm font-semibold">
            {tSettings('integrations.mcp.consent.neverTitle')}
          </h4>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {NEVER_ITEMS.map((item) => (
              <li key={item.id}>{tSettings(item.key)}</li>
            ))}
          </ul>
        </section>

        <section
          className="rounded-md bg-muted/50 p-3 space-y-2"
          data-testid="agent-access-consent-you-can"
        >
          <h4 className="text-sm font-semibold">
            {tSettings('integrations.mcp.consent.youCanTitle')}
          </h4>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {YOU_CAN_ITEMS.map((item) => (
              <li key={item.id}>{tSettings(item.key)}</li>
            ))}
          </ul>
        </section>

        <Button
          type="button"
          variant="link"
          className="h-auto p-0 text-sm"
          onClick={onOpenDemystifier}
          data-testid="agent-access-what-assistant-sees"
        >
          {tSettings('integrations.mcp.consent.whatAssistantSees')}
        </Button>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tCommon('cancel')}
          </Button>
          <Button onClick={onConfirm} data-testid="agent-access-confirm-enable">
            {tSettings('integrations.mcp.consent.confirmEnable')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const AgentAccessDemystifierDialog: FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ open, onOpenChange }) => {
  const { tSettings, tCommon } = useTranslation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-lg"
        data-testid="agent-access-demystifier-dialog"
      >
        <DialogHeader>
          <DialogTitle>
            {tSettings('integrations.mcp.demystifier.title')}
          </DialogTitle>
          <DialogDescription>
            {tSettings('integrations.mcp.demystifier.description', {
              tool: AGENT_ACCESS_SAMPLE_TOOL,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              {tSettings('integrations.mcp.demystifier.requestLabel')}
            </p>
            <pre
              className="bg-muted p-3 rounded text-xs overflow-x-auto"
              data-testid="agent-access-sample-request"
            >
              {AGENT_ACCESS_SAMPLE_REQUEST_JSON}
            </pre>
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              {tSettings('integrations.mcp.demystifier.responseLabel')}
            </p>
            <pre
              className="bg-muted p-3 rounded text-xs overflow-x-auto"
              data-testid="agent-access-sample-response"
            >
              {AGENT_ACCESS_SAMPLE_RESPONSE_JSON}
            </pre>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>
            {tCommon('close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export const AgentAccessConfigSnippet: FC<{
  mcpJsonSnippet: string;
  mcpServerPath: string;
  dbPath: string;
}> = ({ mcpJsonSnippet, mcpServerPath, dbPath }) => {
  const { tSettings } = useTranslation();
  const [configExpanded, setConfigExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(mcpJsonSnippet);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may fail in some contexts
    }
  }, [mcpJsonSnippet]);

  return (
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
            <span className="sr-only" aria-live="polite">
              {copied ? tSettings('integrations.mcp.copiedMessage') : ''}
            </span>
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
  );
};
