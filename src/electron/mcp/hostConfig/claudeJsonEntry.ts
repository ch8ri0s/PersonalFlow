// SPDX-License-Identifier: EUPL-1.2
/**
 * Place PersonalFLOW's entry in Claude Desktop's `claude_desktop_config.json`
 * (Story 92.3, AD-30). Pure: text in, plan out.
 *
 * The file is validated with strict `JSON.parse`, then edited as text: the
 * `jsonc-parser` tree locates `mcpServers.<serverKey>` (or where it goes) and
 * one `applyEdits` edit replaces or inserts only that value, in the file's
 * own indent and line ending. `modify`'s formatter is not used: it reformats
 * neighbouring entries. A post-check parses the result and refuses it unless
 * only that entry changed.
 *
 * Story 92.8: {@link planClaudeJsonRemoval} deletes the same property, with
 * the comma that separates it from a sibling, under the same post-check.
 */
import {
  applyEdits,
  findNodeAtLocation,
  parseTree,
  type Node,
} from 'jsonc-parser';
import { isDeepStrictEqual } from 'node:util';
import type { HostConfigEntry } from '../assistantHostTable';
import {
  findOtherProxyKey,
  isRecord,
  launchesProxy,
  onlyEntryDiffers,
  removalPrecheck,
  removalResult,
  type EntryPlan,
  type RemovalPlan,
} from './entryPlan';

const SERVERS_KEY = 'mcpServers';

interface Formatting {
  /** One indent level: a tab or N spaces. */
  unit: string;
  eol: string;
}

/** The first indented line decides the indent; CRLF anywhere decides EOL. */
function detectFormatting(text: string): Formatting {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const indent = /^([ \t]+)\S/m.exec(text)?.[1];
  if (indent?.startsWith('\t')) return { unit: '\t', eol };
  return { unit: ' '.repeat(indent ? indent.length : 2), eol };
}

/** Leading whitespace of the line holding `offset`. */
function lineIndent(text: string, offset: number): string {
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  return /^[ \t]*/.exec(text.slice(lineStart))?.[0] ?? '';
}

/** `value` as indented JSON whose continuation lines start at `base`. */
function pretty(value: unknown, base: string, fmt: Formatting): string {
  return JSON.stringify(value, null, fmt.unit).replaceAll('\n', fmt.eol + base);
}

interface TextEdit {
  offset: number;
  length: number;
  content: string;
}

/** Insert `"key": value` as the last property of an object node. */
function insertProperty(
  text: string,
  object: Node,
  property: { key: string; value: unknown },
  fmt: Formatting
): TextEdit {
  const children = object.children ?? [];
  const last = children.at(-1);
  if (last) {
    const indent = lineIndent(text, last.offset);
    return {
      offset: last.offset + last.length,
      length: 0,
      content: `,${fmt.eol}${indent}${JSON.stringify(property.key)}: ${pretty(property.value, indent, fmt)}`,
    };
  }
  const outer = lineIndent(text, object.offset);
  const inner = outer + fmt.unit;
  return {
    offset: object.offset + 1,
    length: object.length - 2,
    content: `${fmt.eol}${inner}${JSON.stringify(property.key)}: ${pretty(property.value, inner, fmt)}${fmt.eol}${outer}`,
  };
}

/** The one edit that places `value` at `mcpServers.<serverKey>`. */
function entryEdit(
  text: string,
  serverKey: string,
  value: unknown
): TextEdit | null {
  const root = parseTree(text);
  if (root?.type !== 'object') return null;
  const fmt = detectFormatting(text);
  const current = findNodeAtLocation(root, [SERVERS_KEY, serverKey]);
  if (current?.parent) {
    return {
      offset: current.offset,
      length: current.length,
      content: pretty(value, lineIndent(text, current.parent.offset), fmt),
    };
  }
  const servers = findNodeAtLocation(root, [SERVERS_KEY]);
  if (servers) {
    return servers.type === 'object'
      ? insertProperty(text, servers, { key: serverKey, value }, fmt)
      : null;
  }
  return insertProperty(
    text,
    root,
    { key: SERVERS_KEY, value: { [serverKey]: value } },
    fmt
  );
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function entryValue(entry: HostConfigEntry): HostConfigEntry {
  return {
    command: entry.command,
    args: [...entry.args],
    env: { ...entry.env },
  };
}

/** A new file holding only the entry. */
function freshFile(serverKey: string, entry: HostConfigEntry): string {
  return `${JSON.stringify({ [SERVERS_KEY]: { [serverKey]: entryValue(entry) } }, null, 2)}\n`;
}

/**
 * Decide what to write. `text` is the current file, or `null` when it does
 * not exist (an empty or whitespace-only file counts as new too).
 */
export function planClaudeJsonEntry(
  text: string | null,
  serverKey: string,
  entry: HostConfigEntry
): EntryPlan {
  if (text === null || text.trim() === '') {
    return { kind: 'edit', text: freshFile(serverKey, entry) };
  }
  const before = parseObject(text);
  if (!before) return { kind: 'malformed' };
  const servers = before[SERVERS_KEY];
  if (servers !== undefined && !isRecord(servers)) {
    return { kind: 'unsupported_layout' };
  }
  const otherKey = findOtherProxyKey(servers, serverKey);
  if (otherKey) return { kind: 'already_present', existing_key: otherKey };

  const wanted = entryValue(entry);
  if (servers && isDeepStrictEqual(servers[serverKey], wanted)) {
    return { kind: 'unchanged' };
  }

  const edit = entryEdit(text, serverKey, wanted);
  if (!edit) return { kind: 'unsupported_layout' };
  const next = applyEdits(text, [edit]);
  const after = parseObject(next);
  if (
    !after ||
    !hasClaudeJsonEntry(next, serverKey, entry) ||
    !onlyEntryDiffers(before, after, SERVERS_KEY, serverKey)
  ) {
    return { kind: 'unsupported_layout' };
  }
  return { kind: 'edit', text: next };
}

/** Is the current entry present in this text? (the post-rename re-read) */
export function hasClaudeJsonEntry(
  text: string,
  serverKey: string,
  entry: HostConfigEntry
): boolean {
  const doc = parseObject(text);
  const servers = doc?.[SERVERS_KEY];
  return (
    isRecord(servers) &&
    isDeepStrictEqual(servers[serverKey], entryValue(entry))
  );
}

/**
 * The one edit that deletes the `mcpServers.<serverKey>` property: with the
 * comma before it, or the one after it when it is the first child, or the
 * object's whole inner text when it is the only child. Strict JSON holds no
 * comments, so nothing else sits between siblings.
 */
function removalEdit(text: string, serverKey: string): TextEdit | null {
  const root = parseTree(text);
  if (root?.type !== 'object') return null;
  const property = findNodeAtLocation(root, [SERVERS_KEY, serverKey])?.parent;
  const servers = property?.parent;
  if (property?.type !== 'property' || servers?.type !== 'object') return null;
  const siblings = servers.children ?? [];
  const index = siblings.indexOf(property);
  if (index < 0) return null;
  const end = property.offset + property.length;
  if (siblings.length === 1) {
    return {
      offset: servers.offset + 1,
      length: servers.length - 2,
      content: '',
    };
  }
  if (index === 0) {
    const next = siblings[1];
    return {
      offset: property.offset,
      length: next.offset - property.offset,
      content: '',
    };
  }
  const previous = siblings[index - 1];
  const start = previous.offset + previous.length;
  return { offset: start, length: end - start, content: '' };
}

/**
 * Decide how to remove PersonalFLOW's entry (Story 92.8). Only
 * `mcpServers.<serverKey>` launching the proxy is removed; a proxy entry
 * under another key is reported, never touched. `text` is the current file,
 * or `null` when it does not exist.
 */
export function planClaudeJsonRemoval(
  text: string | null,
  serverKey: string
): RemovalPlan {
  if (text === null || text.trim() === '') return { kind: 'absent' };
  const before = parseObject(text);
  if (!before) return { kind: 'malformed' };
  const early = removalPrecheck(before[SERVERS_KEY], serverKey);
  if (early) return early;

  const edit = removalEdit(text, serverKey);
  if (!edit) return { kind: 'unsupported_layout' };
  const next = applyEdits(text, [edit]);
  return removalResult(before, parseObject(next), {
    serversKey: SERVERS_KEY,
    serverKey,
    text: next,
  });
}

/** Does `mcpServers.<serverKey>` launch the proxy? (the post-rename re-read) */
export function hasClaudeJsonProxyEntry(
  text: string,
  serverKey: string
): boolean {
  const servers = parseObject(text)?.[SERVERS_KEY];
  return isRecord(servers) && launchesProxy(servers[serverKey]);
}
