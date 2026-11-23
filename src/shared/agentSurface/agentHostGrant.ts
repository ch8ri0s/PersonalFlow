// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-host grant vocabulary (Story 71.3, AD-25): the one place that names
 * the tool modes, the merge line, the enabled-host defaults (with their one
 * per-tool override) and the 69.9 toggle groups. The main process, the
 * headless MCP server and the renderer all read it.
 *
 * Pure TypeScript with no imports, like `agentSurfaceTypes.ts`: callers pass
 * a tool's catalog class (`read` | `write` | `propose-only`) instead of this
 * file importing the catalog.
 */

/** The catalog classes a mode is resolved against (AD-23). */
export type AgentToolClassName = 'read' | 'write' | 'propose-only';

/** A tool and its class, as the catalog defines it. */
export interface AgentToolClassRef {
  name: string;
  class: AgentToolClassName;
}

/** Modes a read tool can take. */
export const READ_TOOL_MODES = ['on', 'off'] as const;
export type ReadToolMode = (typeof READ_TOOL_MODES)[number];

/**
 * Modes a write or propose-only tool can take. `direct` is part of the
 * vocabulary but never a default and cannot be set yet (Story 79.2).
 */
export const WRITE_TOOL_MODES = ['off', 'propose', 'direct'] as const;
export type WriteToolMode = (typeof WRITE_TOOL_MODES)[number];

export type AgentToolMode = ReadToolMode | WriteToolMode;

/** The merge line (merges an assistant may suggest). */
export const MERGE_MODES = ['off', 'propose'] as const;
export type AgentMergeMode = (typeof MERGE_MODES)[number];

/**
 * The redaction kinds (Story 72.4): a closed set. Grant writes accept only
 * these; the response filter (`src/mcp/catalog/responseFilter/`) is the only
 * place that removes what each kind names.
 */
export const REDACTION_FIELDS = [
  'email',
  'phone',
  'notes',
  'observations',
] as const;
export type RedactionField = (typeof REDACTION_FIELDS)[number];

/** The fields redacted for an enabled host by default: every kind (AD-22). */
export const DEFAULT_REDACTED_FIELDS: readonly RedactionField[] = [
  ...REDACTION_FIELDS,
];

/** True when `value` is one of {@link REDACTION_FIELDS}. */
export function isRedactionField(value: unknown): value is RedactionField {
  return (
    typeof value === 'string' &&
    (REDACTION_FIELDS as readonly string[]).includes(value)
  );
}

/** A host's resolved redaction settings, and which stored columns were malformed. */
export interface RedactionSettings {
  redacted_fields: RedactionField[];
  summaries_only: boolean;
  malformed: ('redacted_fields' | 'summaries_only')[];
}

function decodeRedactedFieldsValue(raw: unknown): RedactionField[] | null {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return null;
    }
  }
  if (!Array.isArray(value) || !value.every(isRedactionField)) return null;
  return REDACTION_FIELDS.filter((field) => value.includes(field));
}

function decodeSummariesOnlyValue(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (raw === 0 || raw === 1) return raw === 1;
  return null;
}

/**
 * The one reading of a host's stored `redacted_fields` / `summaries_only`
 * (Story 72.4, D7). `redacted_fields` may be the decoded array or its JSON
 * text; `summaries_only` a boolean or the stored 0/1. A malformed
 * `redacted_fields` (not JSON, not a string array, an unknown kind, absent)
 * resolves to {@link DEFAULT_REDACTED_FIELDS}; a malformed `summaries_only`
 * (not 0/1) resolves to ON, the strict side. Never throws.
 */
export function parseRedactionSettings(raw: {
  redacted_fields: unknown;
  summaries_only: unknown;
}): RedactionSettings {
  const malformed: RedactionSettings['malformed'] = [];
  let fields = decodeRedactedFieldsValue(raw.redacted_fields);
  if (fields === null) {
    malformed.push('redacted_fields');
    fields = [...DEFAULT_REDACTED_FIELDS];
  }
  let summaries = decodeSummariesOnlyValue(raw.summaries_only);
  if (summaries === null) {
    malformed.push('summaries_only');
    summaries = true;
  }
  return { redacted_fields: fields, summaries_only: summaries, malformed };
}

/** The four lifecycle states of a host (no row → `none`). */
export const AGENT_HOST_STATES = [
  'none',
  'pending',
  'enabled',
  'revoked',
] as const;
export type AgentHostState = (typeof AGENT_HOST_STATES)[number];

/** The tool whose mode the "End relationships" switch drives. */
export const END_RELATIONSHIP_TOOL = 'remove-relation';

/**
 * Per-tool defaults that differ from the class default (IG1, 2026-11-20).
 * Ending relationships is off by default on every new grant (the product
 * decision of 2026-10-28, and access never wider than before per-host
 * grants); the End relationships switch turns it on.
 */
export const TOOL_DEFAULT_OVERRIDES: Readonly<Record<string, AgentToolMode>> = {
  [END_RELATIONSHIP_TOOL]: 'off',
};

/**
 * A tool's mode on a grant that has no stored mode for it: its per-tool
 * override, else its class default (read `on`, write / propose-only
 * `propose`; never `direct`).
 */
export function defaultToolMode(
  tool: string,
  toolClass: AgentToolClassName
): AgentToolMode {
  if (Object.hasOwn(TOOL_DEFAULT_OVERRIDES, tool)) {
    // eslint-disable-next-line security/detect-object-injection -- own key checked above
    return TOOL_DEFAULT_OVERRIDES[tool];
  }
  return toolClass === 'read' ? 'on' : 'propose';
}

/** True when `mode` is a valid mode for a tool of `toolClass`. */
export function isToolModeForClass(
  mode: unknown,
  toolClass: AgentToolClassName
): mode is AgentToolMode {
  const modes: readonly string[] =
    toolClass === 'read' ? READ_TOOL_MODES : WRITE_TOOL_MODES;
  return typeof mode === 'string' && modes.includes(mode);
}

/**
 * The effective mode of `tool`: the stored mode when it is valid for the
 * class, its default ({@link defaultToolMode}) when the tool is missing, and
 * `off` (fail closed) when a stored value is not a mode of that class.
 */
export function resolveToolMode(
  toolModes: Readonly<Record<string, unknown>>,
  tool: string,
  toolClass: AgentToolClassName
): AgentToolMode {
  if (!Object.hasOwn(toolModes, tool)) return defaultToolMode(tool, toolClass);
  // eslint-disable-next-line security/detect-object-injection -- own key checked above
  const stored = toolModes[tool];
  return isToolModeForClass(stored, toolClass) ? stored : 'off';
}

// ── 69.9 toggle groups ─────────────────────────────────────────────────────

/** The three switches of the 69.9 panel. */
export const TOGGLE_GROUPS = ['read', 'write', 'end_relationships'] as const;
export type ToggleGroup = (typeof TOGGLE_GROUPS)[number];

/** Which switch drives `tool`. */
export function toggleGroupOf(
  tool: string,
  toolClass: AgentToolClassName
): ToggleGroup {
  if (tool === END_RELATIONSHIP_TOOL) return 'end_relationships';
  return toolClass === 'read' ? 'read' : 'write';
}

/** The mode a switch writes to every tool of its group. */
export function toggleGroupMode(
  group: ToggleGroup,
  on: boolean
): AgentToolMode {
  if (!on) return 'off';
  return group === 'read' ? 'on' : 'propose';
}

/** A tool's resolved mode, as the grant bridge carries it. */
export interface ToolModeEntry {
  tool: string;
  mode: string;
  toolClass: AgentToolClassName;
}

/** A switch shows on when no tool in its group is `off` (and the group has one). */
export function isToggleGroupOn(
  group: ToggleGroup,
  entries: readonly ToolModeEntry[]
): boolean {
  const members = entries.filter(
    (entry) => toggleGroupOf(entry.tool, entry.toolClass) === group
  );
  return members.length > 0 && members.every((entry) => entry.mode !== 'off');
}

/** The `{ tool, mode }` writes one switch flip makes. */
export function toggleGroupWrites(
  group: ToggleGroup,
  on: boolean,
  entries: readonly ToolModeEntry[]
): { tool: string; mode: AgentToolMode }[] {
  const mode = toggleGroupMode(group, on);
  return entries
    .filter((entry) => toggleGroupOf(entry.tool, entry.toolClass) === group)
    .map((entry) => ({ tool: entry.tool, mode }));
}
