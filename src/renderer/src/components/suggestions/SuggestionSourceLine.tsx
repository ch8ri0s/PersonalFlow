// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.1 — where a suggestion came from, as one line of text on its card.
 *
 * - An agent proposal (`agent:<host_id>`) reads "via {host}, from {origin}",
 *   with the origin taken from `payload.provenance.origin` (absent or unknown
 *   reads as pasted content, the least trusted origin).
 * - A legacy headless-MCP proposal (`mcp-agent`) reads "via an assistant
 *   (before upgrade)"; those rows are never rewritten.
 * - Any other source keeps the raw "Source: …" line.
 */
import { useTranslation } from 'react-i18next';
import {
  LEGACY_AGENT_SOURCE,
  agentHostOf,
  normalizeAgentOrigin,
  type AgentOrigin,
} from '../../../../shared/agentSurface/agentProposal';
import {
  isAssistantHostId,
  type AssistantHostId,
} from '../../../../shared/agentSurface/agentSurfaceTypes';

const HOST_LABEL_KEYS: Record<AssistantHostId, string> = {
  'claude-desktop': 'suggestions.agentSource.hosts.claude-desktop',
  'claude-code': 'suggestions.agentSource.hosts.claude-code',
  'codex-cli': 'suggestions.agentSource.hosts.codex-cli',
  'chatgpt-desktop': 'suggestions.agentSource.hosts.chatgpt-desktop',
  cursor: 'suggestions.agentSource.hosts.cursor',
  goose: 'suggestions.agentSource.hosts.goose',
  hermes: 'suggestions.agentSource.hosts.hermes',
  'lm-studio': 'suggestions.agentSource.hosts.lm-studio',
  anythingllm: 'suggestions.agentSource.hosts.anythingllm',
  'other-assistant': 'suggestions.agentSource.hosts.other-assistant',
  'legacy-unnamed': 'suggestions.agentSource.hosts.legacy-unnamed',
};

const ORIGIN_LABEL_KEYS: Record<AgentOrigin, string> = {
  user_request: 'suggestions.agentSource.origins.user_request',
  pasted_content: 'suggestions.agentSource.origins.pasted_content',
  host_connector: 'suggestions.agentSource.origins.host_connector',
};

/** `payload.provenance.origin`, whatever case transform the bridge applied. */
function provenanceOrigin(payload: Record<string, unknown>): unknown {
  const provenance = payload.provenance;
  if (typeof provenance !== 'object' || provenance === null) return undefined;
  return (provenance as { origin?: unknown }).origin;
}

export interface SuggestionSourceLineProps {
  sourceContext?: string;
  payload: Record<string, unknown>;
}

export const SuggestionSourceLine = ({
  sourceContext,
  payload,
}: SuggestionSourceLineProps) => {
  const { t } = useTranslation();
  if (!sourceContext) return null;

  let text: string;
  const host = agentHostOf(sourceContext);
  if (host) {
    const origin = normalizeAgentOrigin(provenanceOrigin(payload));
    text = t('suggestions.agentSource.via', {
      host: isAssistantHostId(host)
        ? t(HOST_LABEL_KEYS[host])
        : t('suggestions.agentSource.unknownHost'),
      origin: t(ORIGIN_LABEL_KEYS[origin]),
    });
  } else if (sourceContext === LEGACY_AGENT_SOURCE) {
    text = t('suggestions.agentSource.beforeUpgrade');
  } else {
    text = `${t('suggestions.source')}: ${sourceContext}`;
  }

  return (
    <p
      className="text-xs text-muted-foreground mt-1"
      data-testid="suggestion-source"
    >
      {text}
    </p>
  );
};
