// SPDX-License-Identifier: EUPL-1.2
/**
 * Place PersonalFLOW's entry in Codex's `~/.codex/config.toml`, the file the
 * ChatGPT desktop app shares (Story 92.3, AD-30). Pure: text in, plan out.
 *
 * TOML is edited as text, never round-tripped through a parser's stringify
 * (that drops comments) and never through the `codex` CLI. A line scanner
 * finds the `[mcp_servers.personalflow]` table and its subtables, aware of
 * multi-line strings and arrays, and replaces only those lines; when there is
 * none, the table is appended. `smol-toml` only parses, before and after:
 * the result is refused unless just `mcp_servers.personalflow` changed.
 *
 * Layouts a line edit cannot change safely give `unsupported_layout`: an
 * inline or dotted `personalflow`, an inline `mcp_servers`, or an array of
 * tables under either name.
 *
 * Story 92.8: {@link planCodexTomlRemoval} drops the same line spans (plus
 * the blank line the append added), under the same post-check, so placing
 * then removing gives back an appended-to file that ended in a newline.
 */
import { parse } from 'smol-toml';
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

const SERVERS_KEY = 'mcp_servers';
const BARE_KEY = /^[A-Za-z0-9_-]+$/;

/** A TOML basic string (JSON string escapes are valid TOML escapes). */
function tomlString(value: string): string {
  return JSON.stringify(value);
}

function tomlKey(key: string): string {
  return BARE_KEY.test(key) ? key : tomlString(key);
}

/**
 * The entry as a TOML table, the same shape as `buildCodexSnippet`
 * (`mcpLaunchConfig.ts`): header, `command`, `args`, and an inline `env`
 * only when it has variables. Lines joined with `\n`.
 */
export function renderCodexTomlTable(
  serverKey: string,
  entry: HostConfigEntry
): string {
  const lines = [
    `[${SERVERS_KEY}.${tomlKey(serverKey)}]`,
    `command = ${tomlString(entry.command)}`,
    `args = [${entry.args.map(tomlString).join(', ')}]`,
  ];
  const envEntries = Object.entries(entry.env);
  if (envEntries.length > 0) {
    lines.push(
      `env = { ${envEntries
        .map(([key, value]) => `${tomlKey(key)} = ${tomlString(value)}`)
        .join(', ')} }`
    );
  }
  return lines.join('\n');
}

/** The parsed value the rendered table produces. */
function expectedValue(entry: HostConfigEntry): Record<string, unknown> {
  const value: Record<string, unknown> = {
    command: entry.command,
    args: [...entry.args],
  };
  if (Object.keys(entry.env).length > 0) value.env = { ...entry.env };
  return value;
}

/** Parse to plain objects (smol-toml returns null-prototype tables). */
function parseToml(text: string): Record<string, unknown> | null {
  try {
    return globalThis.structuredClone(parse(text)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Line scanner
// ---------------------------------------------------------------------------

type Statement =
  | { kind: 'trivia'; start: number; end: number }
  | {
      kind: 'header';
      start: number;
      end: number;
      path: string[];
      arrayTable: boolean;
    }
  | { kind: 'kv'; start: number; end: number; keyPath: string[] };

class ScanError extends Error {}

const WHITESPACE = new Set([' ', '\t']);

function skipWhitespace(line: string, pos: number): number {
  let i = pos;
  while (i < line.length && WHITESPACE.has(line[i])) i++;
  return i;
}

/** A quoted key part, decoded; `pos` is on the opening quote. */
function readQuotedKey(
  line: string,
  pos: number
): { part: string; pos: number } {
  const quote = line[pos];
  let i = pos + 1;
  while (i < line.length && line[i] !== quote) {
    if (quote === '"' && line[i] === '\\') i++;
    i++;
  }
  if (i >= line.length) throw new ScanError('unterminated key');
  const raw = line.slice(pos, i + 1);
  if (quote === "'") return { part: raw.slice(1, -1), pos: i + 1 };
  try {
    return { part: JSON.parse(raw) as string, pos: i + 1 };
  } catch {
    return { part: raw.slice(1, -1), pos: i + 1 };
  }
}

/** A dotted key starting at `pos`: its parts and the index after it. */
function readKey(line: string, pos: number): { parts: string[]; pos: number } {
  const parts: string[] = [];
  let i = pos;
  for (;;) {
    i = skipWhitespace(line, i);
    if (line[i] === '"' || line[i] === "'") {
      const quoted = readQuotedKey(line, i);
      parts.push(quoted.part);
      i = quoted.pos;
    } else {
      const bare = /^[A-Za-z0-9_-]+/.exec(line.slice(i));
      if (!bare) throw new ScanError('bad key');
      parts.push(bare[0]);
      i += bare[0].length;
    }
    i = skipWhitespace(line, i);
    if (line[i] !== '.') return { parts, pos: i };
    i++;
  }
}

function parseHeader(line: string): { path: string[]; arrayTable: boolean } {
  const open = skipWhitespace(line, 0);
  const arrayTable = line.startsWith('[[', open);
  const key = readKey(line, open + (arrayTable ? 2 : 1));
  const close = arrayTable ? ']]' : ']';
  if (!line.startsWith(close, key.pos)) throw new ScanError('bad header');
  return { path: key.parts, arrayTable };
}

type StringMode = 'none' | 'basic' | 'literal' | 'ml-basic' | 'ml-literal';

interface ValueState {
  mode: StringMode;
  depth: number;
}

function countRun(line: string, pos: number, char: string): number {
  let n = 0;
  while (line[pos + n] === char) n++;
  return n;
}

/** Outside any string: open a string or track bracket depth. */
function stepOutside(line: string, i: number, state: ValueState): number {
  const ch = line[i];
  if (ch === '#') return line.length; // comment to end of line
  if (ch === '"' || ch === "'") {
    const basic = ch === '"';
    if (line.startsWith(ch.repeat(3), i)) {
      state.mode = basic ? 'ml-basic' : 'ml-literal';
      return i + 3;
    }
    state.mode = basic ? 'basic' : 'literal';
  } else if (ch === '[' || ch === '{') {
    state.depth++;
  } else if (ch === ']' || ch === '}') {
    state.depth--;
  }
  return i + 1;
}

/** Inside a single-line string. */
function stepSingleLine(line: string, i: number, state: ValueState): number {
  const ch = line[i];
  if (state.mode === 'basic' && ch === '\\') return i + 2;
  if (ch === (state.mode === 'basic' ? '"' : "'")) state.mode = 'none';
  return i + 1;
}

/** Inside a multi-line string. */
function stepMultiLine(line: string, i: number, state: ValueState): number {
  const quote = state.mode === 'ml-basic' ? '"' : "'";
  const ch = line[i];
  if (quote === '"' && ch === '\\') return i + 2;
  if (ch !== quote) return i + 1;
  const run = countRun(line, i, quote);
  if (run >= 3) {
    // Up to two quotes may sit right before the closing delimiter.
    state.mode = 'none';
    return i + Math.min(run, 5);
  }
  return i + run;
}

/** Advance the value state over one line (or its tail from `from`). */
function scanValueLine(line: string, from: number, state: ValueState): void {
  let i = from;
  while (i < line.length) {
    if (state.mode === 'none') i = stepOutside(line, i, state);
    else if (state.mode === 'basic' || state.mode === 'literal') {
      i = stepSingleLine(line, i, state);
    } else i = stepMultiLine(line, i, state);
  }
  // A single-line string cannot cross a line end.
  if (state.mode === 'basic' || state.mode === 'literal') state.mode = 'none';
}

/** Split the lines into statements: trivia, table headers and key/values. */
function scanStatements(lines: readonly string[]): Statement[] {
  const statements: Statement[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].replace(/\r$/, '');
    const first = skipWhitespace(line, 0);
    if (first >= line.length || line[first] === '#') {
      statements.push({ kind: 'trivia', start: index, end: index });
      index++;
      continue;
    }
    if (line[first] === '[') {
      statements.push({
        kind: 'header',
        start: index,
        end: index,
        ...parseHeader(line),
      });
      index++;
      continue;
    }
    const key = readKey(line, first);
    if (line[key.pos] !== '=') throw new ScanError('expected =');
    const state: ValueState = { mode: 'none', depth: 0 };
    const start = index;
    scanValueLine(line, key.pos + 1, state);
    while (state.mode !== 'none' || state.depth > 0) {
      index++;
      if (index >= lines.length) throw new ScanError('unterminated value');
      scanValueLine(lines[index].replace(/\r$/, ''), 0, state);
    }
    statements.push({ kind: 'kv', start, end: index, keyPath: key.parts });
    index++;
  }
  return statements;
}

// ---------------------------------------------------------------------------
// Locating the entry
// ---------------------------------------------------------------------------

interface Span {
  start: number;
  end: number;
}

type Located = { ok: true; spans: Span[] } | { ok: false };

function startsWith(
  path: readonly string[],
  prefix: readonly string[]
): boolean {
  return prefix.every((part, i) => path[i] === part);
}

/** Stretch the newest span to `end` (a key/value inside the entry table). */
function extendLastSpan(spans: Span[], end: number): void {
  const last = spans.at(-1);
  if (last) last.end = end;
}

/**
 * The line spans of every `[mcp_servers.<key>]` table and subtable, each
 * from its header to its last key/value (trailing comments and blank lines
 * belong to whatever follows). `ok: false` for a layout a line edit cannot
 * change safely.
 */
function locateEntry(lines: readonly string[], serverKey: string): Located {
  let statements: Statement[];
  try {
    statements = scanStatements(lines);
  } catch {
    return { ok: false };
  }
  const entryPath = [SERVERS_KEY, serverKey];
  const spans: Span[] = [];
  let table: string[] = [];
  let inEntry = false;
  for (const statement of statements) {
    if (statement.kind === 'header') {
      if (!headerIsSupported(statement, entryPath)) return { ok: false };
      table = statement.path;
      inEntry = startsWith(table, entryPath);
      if (inEntry) spans.push({ start: statement.start, end: statement.end });
    } else if (statement.kind === 'kv') {
      if (inEntry) {
        extendLastSpan(spans, statement.end);
      } else if (!keyIsSupported([...table, ...statement.keyPath], entryPath)) {
        return { ok: false };
      }
    }
  }
  return { ok: true, spans };
}

/** `[[mcp_servers]]` and `[[mcp_servers.<key>]]` cannot be line-edited. */
function headerIsSupported(
  header: { path: string[]; arrayTable: boolean },
  entryPath: readonly string[]
): boolean {
  if (!header.arrayTable) return true;
  return (
    !startsWith(header.path, entryPath) &&
    !isDeepStrictEqual(header.path, [SERVERS_KEY])
  );
}

/**
 * Outside the entry's own tables, a key may not define `mcp_servers` as a
 * value (inline table) nor reach into the entry (dotted or inline key).
 */
function keyIsSupported(
  fullPath: readonly string[],
  entryPath: readonly string[]
): boolean {
  if (isDeepStrictEqual(fullPath, [SERVERS_KEY])) return false;
  return !startsWith(fullPath, entryPath);
}

// ---------------------------------------------------------------------------
// Planning the edit
// ---------------------------------------------------------------------------

function replaceSpans(
  lines: readonly string[],
  spans: readonly Span[],
  rendered: readonly string[]
): string[] {
  const out: string[] = [];
  let cursor = 0;
  spans.forEach((span, i) => {
    out.push(...lines.slice(cursor, span.start));
    if (i === 0) out.push(...rendered);
    cursor = span.end + 1;
  });
  out.push(...lines.slice(cursor));
  return out;
}

function appendTable(
  text: string,
  rendered: readonly string[],
  eol: string
): string {
  const block = rendered.join(eol) + eol;
  if (text === '') return block;
  let base = text.endsWith('\n') ? text : text + eol;
  const lastLine = base.slice(0, -1).split('\n').pop() ?? '';
  if (lastLine.replace(/\r$/, '').trim() !== '') base += eol;
  return base + block;
}

/** The new text: the entry's spans replaced, or the table appended. */
function editedText(
  current: string,
  lines: readonly string[],
  spans: readonly Span[],
  rendered: readonly string[]
): string {
  const eol = current.includes('\r\n') ? '\r\n' : '\n';
  if (spans.length === 0) return appendTable(current, rendered, eol);
  // Lines are split on `\n`, so a CRLF file keeps its `\r` on each line.
  const lineSuffix = eol === '\r\n' ? '\r' : '';
  return replaceSpans(
    lines,
    spans,
    rendered.map((line) => line + lineSuffix)
  ).join('\n');
}

/** What the parsed file says before any text is touched, or `null` to go on. */
function precheck(
  before: Record<string, unknown> | null,
  serverKey: string
): EntryPlan | null {
  if (!before) return { kind: 'malformed' };
  const servers = before[SERVERS_KEY];
  if (servers !== undefined && !isRecord(servers)) {
    return { kind: 'unsupported_layout' };
  }
  const otherKey = findOtherProxyKey(servers, serverKey);
  return otherKey ? { kind: 'already_present', existing_key: otherKey } : null;
}

/**
 * Decide what to write. `text` is the current file, or `null` when it does
 * not exist (an empty file counts as new too).
 */
export function planCodexTomlEntry(
  text: string | null,
  serverKey: string,
  entry: HostConfigEntry
): EntryPlan {
  const current = text ?? '';
  const before = parseToml(current);
  const early = precheck(before, serverKey);
  if (early || !before) return early ?? { kind: 'malformed' };

  const lines = current.split('\n');
  const located = locateEntry(lines, serverKey);
  if (!located.ok) return { kind: 'unsupported_layout' };
  const servers = before[SERVERS_KEY];
  const existing = isRecord(servers) ? servers[serverKey] : undefined;
  if (existing !== undefined && located.spans.length === 0) {
    return { kind: 'unsupported_layout' };
  }
  if (isDeepStrictEqual(existing, expectedValue(entry))) {
    return { kind: 'unchanged' };
  }

  const rendered = renderCodexTomlTable(serverKey, entry).split('\n');
  const next = editedText(current, lines, located.spans, rendered);
  const after = parseToml(next);
  if (
    !after ||
    !hasCodexTomlEntry(next, serverKey, entry) ||
    !onlyEntryDiffers(before, after, SERVERS_KEY, serverKey)
  ) {
    return { kind: 'unsupported_layout' };
  }
  return { kind: 'edit', text: next };
}

/** Is the current entry present in this text? (the post-rename re-read) */
export function hasCodexTomlEntry(
  text: string,
  serverKey: string,
  entry: HostConfigEntry
): boolean {
  const servers = parseToml(text)?.[SERVERS_KEY];
  return (
    isRecord(servers) &&
    isDeepStrictEqual(servers[serverKey], expectedValue(entry))
  );
}

// ---------------------------------------------------------------------------
// Removal (Story 92.8)
// ---------------------------------------------------------------------------

function isBlankLine(line: string | undefined): boolean {
  return line?.replace(/\r$/, '').trim() === '';
}

/**
 * The lines without the entry's spans. When a span ends at the end of the
 * file or before a blank line, one blank line right before it goes too: that
 * is the separator {@link appendTable} added.
 */
function dropSpans(lines: readonly string[], spans: readonly Span[]): string[] {
  const out = [...lines];
  for (const span of [...spans].sort((a, b) => b.start - a.start)) {
    let start = span.start;
    const after = out[span.end + 1];
    // `after` is `''` past a final newline and `undefined` without one.
    if (
      (after === undefined || isBlankLine(after)) &&
      isBlankLine(out[start - 1])
    ) {
      start--;
    }
    out.splice(start, span.end + 1 - start);
  }
  return out;
}

/**
 * Decide how to remove PersonalFLOW's entry (Story 92.8). Only
 * `mcp_servers.<serverKey>` launching the proxy is removed; a proxy entry
 * under another key is reported, never touched. `text` is the current file,
 * or `null` when it does not exist.
 */
export function planCodexTomlRemoval(
  text: string | null,
  serverKey: string
): RemovalPlan {
  if (text === null || text.trim() === '') return { kind: 'absent' };
  const before = parseToml(text);
  if (!before) return { kind: 'malformed' };
  const early = removalPrecheck(before[SERVERS_KEY], serverKey);
  if (early) return early;

  const lines = text.split('\n');
  const located = locateEntry(lines, serverKey);
  if (!located.ok || located.spans.length === 0) {
    return { kind: 'unsupported_layout' };
  }
  const next = dropSpans(lines, located.spans).join('\n');
  return removalResult(before, parseToml(next), {
    serversKey: SERVERS_KEY,
    serverKey,
    text: next,
  });
}

/** Does `mcp_servers.<serverKey>` launch the proxy? (the post-rename re-read) */
export function hasCodexTomlProxyEntry(
  text: string,
  serverKey: string
): boolean {
  const servers = parseToml(text)?.[SERVERS_KEY];
  return isRecord(servers) && launchesProxy(servers[serverKey]);
}
