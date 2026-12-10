// SPDX-License-Identifier: EUPL-1.2
/**
 * What the copyable setup shows for a picked entry (Story 92.6, UX-DR31), as
 * pure data. Every snippet and command is rendered in the main process and
 * delivered by `getDatabaseInfo`; this only chooses which one to show.
 *
 * - Other → `mcp_other_snippet` (`--host other-assistant`, Story 92.7: its
 *   first call waits for approval; the generic `mcp_config_json` is left to
 *   the AI Agent Access panel);
 * - Manual `codex-cli` (ChatGPT desktop + Codex) → `mcp_codex_snippet`;
 * - Manual `claude-desktop` → `mcp_claude_desktop_snippet`;
 * - any other named host → no configuration (none is rendered for it).
 *
 * A refused launch path (`mcp_snippets_refused`) drops both the
 * configuration and the install command; the view shows the refusal note.
 */
import type { ApprovableHostId, DatabaseInfo } from '../../ipc/operations';
import type {
  AssistantHostId,
  LaunchRefusal,
} from '../../../../shared/agentSurface/agentSurfaceTypes';
import type { AssistantEntry } from './assistantEntries';

const COPYABLE_KEY = 'onboarding.assistant.copyable';

/** Which setup the entry gets. */
export type CopyableSetupKind = 'other' | 'claudeDesktop' | 'codex' | 'named';

/** One numbered step: a stable id (React key) and its i18n key. */
export interface CopyableSetupStep {
  id: string;
  key: string;
}

export interface CopyableSetupContent {
  kind: CopyableSetupKind;
  /** The configuration to paste, or `null` (refused, missing or none). */
  configSnippet: string | null;
  configTitleKey: string;
  configHintKey: string;
  /** The Skill Pack install command, or `null` (refused or missing). */
  installCommand: string | null;
  /** Why the main process refused every snippet, or `null`. */
  refused: LaunchRefusal | null;
  steps: CopyableSetupStep[];
}

const STEP_IDS: Readonly<Record<CopyableSetupKind, readonly string[]>> = {
  other: ['openSettings', 'pasteConfig', 'installSkills', 'restart'],
  claudeDesktop: ['openConfig', 'pasteConfig', 'installSkills', 'restart'],
  codex: ['openConfig', 'pasteConfig', 'installSkills', 'restart'],
  named: ['openSettings', 'pasteConfig', 'installSkills', 'restart'],
};

/** The step and snippet wording per kind (`named` reads like Other). */
const WORDING_KIND: Readonly<Record<CopyableSetupKind, string>> = {
  other: 'other',
  claudeDesktop: 'claudeDesktop',
  codex: 'codex',
  named: 'other',
};

export function copyableSetupKind(entry: AssistantEntry): CopyableSetupKind {
  if (entry.isOther) return 'other';
  if (entry.hostId === 'codex-cli') return 'codex';
  if (entry.hostId === 'claude-desktop') return 'claudeDesktop';
  return 'named';
}

/** The id Other's snippet connects under (Story 92.7). */
export const OTHER_ASSISTANT_HOST_ID =
  'other-assistant' satisfies AssistantHostId;

/**
 * The host whose grant the copyable setup watches (Story 92.7): Other →
 * `other-assistant`; Manual `codex-cli` / `claude-desktop` → that id. A
 * named host without a rendered configuration watches nothing (`null`).
 */
export function copyableSetupHostId(
  entry: AssistantEntry
): ApprovableHostId | null {
  switch (copyableSetupKind(entry)) {
    case 'other':
      return OTHER_ASSISTANT_HOST_ID;
    case 'codex':
      return 'codex-cli';
    case 'claudeDesktop':
      return 'claude-desktop';
    case 'named':
      return null;
  }
}

function configSnippetOf(
  kind: CopyableSetupKind,
  info: DatabaseInfo
): string | undefined {
  switch (kind) {
    case 'other':
      return info.mcp_other_snippet;
    case 'codex':
      return info.mcp_codex_snippet;
    case 'claudeDesktop':
      return info.mcp_claude_desktop_snippet;
    case 'named':
      return undefined;
  }
}

/**
 * The content for `entry`. `info` is `null` while it is unknown (loading or
 * failed): the steps still show, with no snippet.
 */
export function copyableSetupContent(
  entry: AssistantEntry,
  info: DatabaseInfo | null
): CopyableSetupContent {
  const kind = copyableSetupKind(entry);
  const wording = WORDING_KIND[kind];
  const refused = info?.mcp_snippets_refused ?? null;
  const usable = info && !refused ? info : null;
  return {
    kind,
    configSnippet: (usable && configSnippetOf(kind, usable)) || null,
    configTitleKey: `${COPYABLE_KEY}.config.${wording}.title`,
    configHintKey: `${COPYABLE_KEY}.config.${wording}.hint`,
    installCommand: usable?.mcp_skill_install_command || null,
    refused,
    steps: STEP_IDS[kind].map((id) => ({
      id,
      key: `${COPYABLE_KEY}.steps.${wording}.${id}`,
    })),
  };
}
