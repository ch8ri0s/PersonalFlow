// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Agent Access panel parts — Story 69.9
 * Consent dialog, demystifier dialog, and config snippet block.
 */
import { FC, Ref, useCallback, useEffect, useRef, useState } from 'react';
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
import { AgentSkillLink } from './AgentSkillView';
import {
  DEFAULT_REDACTED_FIELDS,
  type RedactionField,
} from '../../../../../shared/agentSurface/agentHostGrant';
import type { LaunchRefusal } from '../../../../../shared/agentSurface/agentSurfaceTypes';

/** What an assistant reads under the default grant (Story 72.4 filter). */
const RECEIVES_ITEMS = [
  { id: 'profile', key: 'integrations.mcp.consent.receivesProfile' },
  {
    id: 'relationships',
    key: 'integrations.mcp.consent.receivesRelationships',
  },
  { id: 'details', key: 'integrations.mcp.consent.receivesDetails' },
] as const;

/**
 * What an assistant never receives by default: one line per redaction kind
 * of a new grant (Story 72.4, DW-288). Exhaustive over the vocabulary.
 */
const NEVER_KEYS: Readonly<Record<RedactionField, string>> = {
  email: 'integrations.mcp.consent.neverEmail',
  phone: 'integrations.mcp.consent.neverPhone',
  notes: 'integrations.mcp.consent.neverNotes',
  observations: 'integrations.mcp.consent.neverObservations',
};
const NEVER_ITEMS = DEFAULT_REDACTED_FIELDS.map((field) => ({
  id: field,
  key: NEVER_KEYS[field],
}));

const CHANGES_ITEMS = [
  { id: 'write', key: 'integrations.mcp.consent.changesWrite' },
  { id: 'delete', key: 'integrations.mcp.consent.changesDelete' },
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
  /** True while the enable request is in flight — blocks a second confirm. */
  confirming?: boolean;
}> = ({ open, onOpenChange, onConfirm, onOpenDemystifier, confirming }) => {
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
          className="space-y-2"
          data-testid="agent-access-consent-changes"
        >
          <h4 className="text-sm font-semibold">
            {tSettings('integrations.mcp.consent.changesTitle')}
          </h4>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {CHANGES_ITEMS.map((item) => (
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
          <Button
            onClick={onConfirm}
            disabled={confirming}
            data-testid="agent-access-confirm-enable"
          >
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

/** One copyable snippet: title, hint, copy button and the text itself. */
const CopyableSnippet: FC<{
  title: string;
  hint: string;
  snippet: string;
  testId: string;
  copyTestId: string;
}> = ({ title, hint, snippet, testId, copyTestId }) => {
  const { tSettings } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may fail in some contexts
    }
  }, [snippet]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">
          {title}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleCopy}
          className="h-7 px-2 text-xs"
          aria-label={tSettings('integrations.mcp.copySnippetLabel', {
            snippet: title,
          })}
          data-testid={copyTestId}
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
      <p className="text-xs text-muted-foreground">{hint}</p>
      <pre
        className="bg-muted p-3 rounded text-xs overflow-x-auto"
        data-testid={testId}
      >
        {snippet}
      </pre>
    </div>
  );
};

export const AgentAccessConfigSnippet: FC<{
  mcpJsonSnippet: string;
  /** Story 70.5: `--host claude-code`, rendered by `mcpLaunchConfig.ts`. */
  claudeCodeSnippet: string;
  /** Story 70.5: `--host codex-cli`, rendered by `mcpLaunchConfig.ts`. */
  codexSnippet: string;
  /**
   * Story 92.1 (AD-26): why the main process refused every snippet. When
   * set, a note replaces the snippets and the placeholder `mcp.json`.
   */
  snippetsRefused?: LaunchRefusal | null;
  mcpServerPath: string;
  dbPath: string;
  /** Story 92.4 (D1): the focus target of an assistant guide pick. */
  areaRef?: Ref<HTMLDivElement>;
  /** Each new non-zero value expands the snippets (Story 92.4, D1). */
  expandRequest?: number;
}> = ({
  mcpJsonSnippet,
  claudeCodeSnippet,
  codexSnippet,
  snippetsRefused = null,
  mcpServerPath,
  dbPath,
  areaRef,
  expandRequest,
}) => {
  const { tSettings } = useTranslation();
  const [configExpanded, setConfigExpanded] = useState(false);

  useEffect(() => {
    if (expandRequest) setConfigExpanded(true);
  }, [expandRequest]);

  return (
    <div
      ref={areaRef}
      id="mcp-config-section"
      tabIndex={-1}
      className="outline-none"
      data-testid="mcp-config-section"
    >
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
          {/* Story 92.1: a refused path would move, so it is not shown. */}
          {!snippetsRefused && (
            <div
              className="flex items-center gap-2 text-xs text-muted-foreground"
              data-testid="mcp-server-path"
            >
              <span className="font-medium">
                {tSettings('integrations.mcp.binaryPath')}:
              </span>
              <code className="bg-muted px-1.5 py-0.5 rounded text-xs">
                {mcpServerPath || 'dist-mcp/mcp/server.js'}
              </code>
            </div>
          )}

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

          {snippetsRefused ? (
            <p
              className="text-sm text-muted-foreground bg-muted p-2 rounded"
              data-testid="mcp-snippets-refused"
              data-reason={snippetsRefused}
            >
              {tSettings(SNIPPETS_REFUSED_KEYS[snippetsRefused])}
            </p>
          ) : (
            <NamedHostSnippets
              mcpJsonSnippet={mcpJsonSnippet}
              claudeCodeSnippet={claudeCodeSnippet}
              codexSnippet={codexSnippet}
            />
          )}

          <AgentSkillLink />
        </div>
      )}
    </div>
  );
};

/** Locale key per refusal reason (Story 92.1). */
const SNIPPETS_REFUSED_KEYS: Record<LaunchRefusal, string> = {
  translocated: 'integrations.mcp.snippetsRefused.translocated',
  'unstable-path': 'integrations.mcp.snippetsRefused.unstablePath',
};

const NamedHostSnippets: FC<{
  mcpJsonSnippet: string;
  claudeCodeSnippet: string;
  codexSnippet: string;
}> = ({ mcpJsonSnippet, claudeCodeSnippet, codexSnippet }) => {
  const { tSettings } = useTranslation();
  return (
    <>
      <p
        className="text-xs text-muted-foreground"
        data-testid="mcp-named-host-note"
      >
        {tSettings('integrations.mcp.namedHostNote')}
      </p>

      {claudeCodeSnippet && (
        <CopyableSnippet
          title={tSettings('integrations.mcp.claudeCodeTitle')}
          hint={tSettings('integrations.mcp.claudeCodeHint')}
          snippet={claudeCodeSnippet}
          testId="mcp-claude-code-snippet"
          copyTestId="mcp-claude-code-copy-button"
        />
      )}

      {codexSnippet && (
        <CopyableSnippet
          title={tSettings('integrations.mcp.codexTitle')}
          hint={tSettings('integrations.mcp.codexHint')}
          snippet={codexSnippet}
          testId="mcp-codex-snippet"
          copyTestId="mcp-codex-copy-button"
        />
      )}

      <CopyableSnippet
        title={tSettings('integrations.mcp.mcpJsonTitle')}
        hint={tSettings('integrations.mcp.mcpJsonHint')}
        snippet={mcpJsonSnippet}
        testId="mcp-json-snippet"
        copyTestId="mcp-copy-button"
      />
    </>
  );
};
