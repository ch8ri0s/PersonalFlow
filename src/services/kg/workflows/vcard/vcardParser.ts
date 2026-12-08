// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — pure vCard reader (2.1, 3.0, 4.0).
 *
 * Turns the raw bytes of a `.vcf` file into cards plus the entries that could
 * not be read. No dependency, no I/O, no knowledge of contacts: mapping a card
 * to contact data is `vcardToContact`.
 *
 * Bytes are tokenised as latin1 (one char per byte), so every structural
 * character (`:`, `;`, `=`, line breaks) is ASCII whatever the encoding. Each
 * value is turned back into bytes and decoded on its own: quoted-printable
 * first, then the property's `CHARSET` (UTF-8 when absent). That is how a
 * 2.1 `N;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:Z=E9` reads as "Zé" in
 * a file whose other values are UTF-8.
 *
 * Handled: folded lines, QP soft line breaks, bare 2.1 parameters
 * (`TEL;CELL:`), `itemN.` group prefixes, non-indented 2.1 base64 blocks,
 * UTF-16 files (BOM). Escapes (`\,` `\;` `\n`) are left in `raw_value` so
 * structured values can be split on unescaped `;` — use `splitComponents`
 * and `unescapeValue`.
 */

export interface VCardProperty {
  /** Upper-case property name with any `itemN.` group removed (`TEL`). */
  name: string;
  /** The `itemN` group prefix, when present. */
  group?: string;
  /** Upper-case parameter names → values (bare 2.1 params go under TYPE). */
  params: Record<string, string[]>;
  /** Lower-case TYPE values, from `TYPE=a,b` and bare 2.1 params. */
  types: string[];
  /** Charset- and QP-decoded value, vCard escapes still in place. */
  raw_value: string;
}

export interface VCard {
  /** 1-based position of the card in its file. */
  position: number;
  version?: string;
  properties: VCardProperty[];
}

export interface UnreadableVCardEntry {
  /** 1-based position of the entry in its file. */
  position: number;
  /** FN or N of the broken entry, when it got that far. */
  name?: string;
  reason: 'missing_end';
}

export interface VCardParseResult {
  cards: VCard[];
  unreadable: UnreadableVCardEntry[];
}

const BASE64_LINE = /^[A-Za-z0-9+/=]+$/;

/** Read the bytes of one `.vcf` file. */
export function parseVCardBytes(bytes: Uint8Array): VCardParseResult {
  return parseLogicalLines(toLogicalLines(toBinaryString(bytes)));
}

/** Read already-decoded vCard text (tests, callers holding a string). */
export function parseVCardText(text: string): VCardParseResult {
  return parseVCardBytes(new TextEncoder().encode(text));
}

/** Split a structured value (N, ADR, ORG) on unescaped `;`, then unescape. */
export function splitComponents(raw: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      current += ch + raw[i + 1];
      i++;
    } else if (ch === ';') {
      parts.push(unescapeValue(current));
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(unescapeValue(current));
  return parts;
}

/** Undo vCard text escapes: `\n` `\N` → newline, `\,` `\;` `\\` → literal. */
export function unescapeValue(raw: string): string {
  return raw.replaceAll(/\\([nN,;\\:])/g, (_m, ch: string) =>
    ch === 'n' || ch === 'N' ? '\n' : ch
  );
}

// --- byte / line handling -------------------------------------------------

function toBinaryString(bytes: Uint8Array): string {
  // UTF-16 exports (some Windows tools) carry a BOM: re-encode as UTF-8 so
  // the latin1 tokenisation below sees ASCII structure.
  if (bytes.length >= 2) {
    const [a, b] = [bytes[0], bytes[1]];
    if ((a === 0xff && b === 0xfe) || (a === 0xfe && b === 0xff)) {
      const text = new TextDecoder(a === 0xff ? 'utf-16le' : 'utf-16be').decode(
        bytes
      );
      return latin1FromBytes(new TextEncoder().encode(text));
    }
  }
  const start =
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
      ? 3
      : 0;
  return latin1FromBytes(bytes.subarray(start));
}

function latin1FromBytes(bytes: Uint8Array): string {
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return out;
}

function bytesFromLatin1(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}

function isQuotedPrintableLine(line: string): boolean {
  const colon = findValueColon(line);
  if (colon < 0) return false;
  return /QUOTED-PRINTABLE/i.test(line.slice(0, colon));
}

function isBase64Line(line: string): boolean {
  const colon = findValueColon(line);
  if (colon < 0) return false;
  return /ENCODING=(B|BASE64)\b|;BASE64\b/i.test(line.slice(0, colon));
}

/**
 * Physical lines → logical lines: unfold (leading space/tab), join QP soft
 * breaks (trailing `=`), and absorb non-indented 2.1 base64 blocks (which run
 * until a blank line or the next property).
 */
function joinContinuation(current: string, line: string): string | null {
  const softBreak = isQuotedPrintableLine(current) && current.endsWith('=');
  const head = softBreak ? current.slice(0, -1) : current;
  if (line.startsWith(' ') || line.startsWith('\t'))
    return head + line.slice(1);
  return softBreak ? head + line : null;
}

function toLogicalLines(text: string): string[] {
  const physical = text.split(/\r\n|\n|\r/);
  const logical: string[] = [];
  let current: string | null = null;
  let inBase64 = false;

  const flush = () => {
    if (current !== null) logical.push(current);
    current = null;
    inBase64 = false;
  };

  for (const line of physical) {
    const joined = current === null ? null : joinContinuation(current, line);
    if (joined !== null) {
      current = joined;
      continue;
    }
    if (line.trim() === '') {
      flush();
      continue;
    }
    if (inBase64 && BASE64_LINE.test(line.trim())) {
      current += line.trim();
      continue;
    }
    flush();
    current = line;
    inBase64 = isBase64Line(line);
  }
  flush();
  return logical;
}

// --- property parsing -----------------------------------------------------

/** Index of the `:` that separates name+params from the value. */
function findValueColon(line: string): number {
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (ch === ':' && !inQuotes) return i;
  }
  return -1;
}

function splitParams(head: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inQuotes = false;
  for (const ch of head) {
    if (ch === '"') inQuotes = !inQuotes;
    if (ch === ';' && !inQuotes) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

const BARE_ENCODINGS = new Set(['QUOTED-PRINTABLE', 'BASE64', '8BIT', '7BIT']);

function parseParams(rawParams: string[]): Record<string, string[]> {
  const params: Record<string, string[]> = {};
  const add = (key: string, values: string[]) => {
    params[key] = [...(params[key] ?? []), ...values];
  };
  for (const raw of rawParams) {
    if (raw === '') continue;
    const eq = raw.indexOf('=');
    if (eq < 0) {
      const bare = raw.toUpperCase();
      add(BARE_ENCODINGS.has(bare) ? 'ENCODING' : 'TYPE', [raw]);
      continue;
    }
    const key = raw.slice(0, eq).toUpperCase();
    const values = raw
      .slice(eq + 1)
      .split(',')
      .map((v) => v.replaceAll(/^"|"$/g, ''))
      .filter((v) => v !== '');
    add(key, values);
  }
  return params;
}

function decodeQuotedPrintable(value: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(value.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(value.charCodeAt(i) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

function decodeBytes(bytes: Uint8Array, charset: string | undefined): string {
  const label = (charset ?? 'utf-8').toLowerCase();
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    // Unknown charset label: fall back to UTF-8 rather than lose the entry.
    return new TextDecoder('utf-8').decode(bytes);
  }
}

function parseProperty(line: string): VCardProperty | null {
  const colon = findValueColon(line);
  if (colon <= 0) return null;
  const [nameWithGroup, ...rawParams] = splitParams(line.slice(0, colon));
  if (!nameWithGroup) return null;
  const dot = nameWithGroup.lastIndexOf('.');
  const name = nameWithGroup
    .slice(dot + 1)
    .trim()
    .toUpperCase();
  if (name === '') return null;
  const group = dot > 0 ? nameWithGroup.slice(0, dot) : undefined;
  const params = parseParams(rawParams);
  const encoding = (params.ENCODING?.[0] ?? '').toUpperCase();
  const rawBinary = line.slice(colon + 1);
  const bytes =
    encoding === 'QUOTED-PRINTABLE'
      ? decodeQuotedPrintable(rawBinary)
      : bytesFromLatin1(rawBinary);
  return {
    name,
    ...(group ? { group } : {}),
    params,
    types: (params.TYPE ?? []).map((t) => t.toLowerCase()),
    raw_value: decodeBytes(bytes, params.CHARSET?.[0]),
  };
}

// --- card segmentation ----------------------------------------------------

function cardName(properties: VCardProperty[]): string | undefined {
  const fn = properties.find((p) => p.name === 'FN');
  const fnValue = fn ? unescapeValue(fn.raw_value).trim() : '';
  if (fnValue) return fnValue;
  const n = properties.find((p) => p.name === 'N');
  if (!n) return undefined;
  const [family = '', given = ''] = splitComponents(n.raw_value);
  const joined = `${given.trim()} ${family.trim()}`.trim();
  return joined || undefined;
}

function parseLogicalLines(lines: string[]): VCardParseResult {
  const cards: VCard[] = [];
  const unreadable: UnreadableVCardEntry[] = [];
  let open: VCardProperty[] | null = null;
  let position = 0;

  const closeBroken = () => {
    if (open === null) return;
    const name = cardName(open);
    unreadable.push({
      position,
      ...(name ? { name } : {}),
      reason: 'missing_end',
    });
    open = null;
  };

  const closeCard = () => {
    if (open === null) return;
    const version = open.find((p) => p.name === 'VERSION')?.raw_value;
    cards.push({
      position,
      ...(version ? { version: version.trim() } : {}),
      properties: open,
    });
    open = null;
  };

  for (const line of lines) {
    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VCARD') {
      closeBroken();
      position++;
      open = [];
      continue;
    }
    if (upper === 'END:VCARD') {
      closeCard();
      continue;
    }
    if (open === null) continue;
    const property = parseProperty(line);
    if (property) open.push(property);
  }
  closeBroken();
  return { cards, unreadable };
}
