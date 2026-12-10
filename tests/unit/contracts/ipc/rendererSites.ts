// SPDX-License-Identifier: EUPL-1.2
/**
 * Static scan of the renderer's IPC entry points, for the coverage guard.
 *
 * A "site" is how renderer code reaches the bridge:
 *   - `fooClient.method(`           — a typed client from ipc/clients.ts
 *   - `window.kg.ns.method(`        — a direct preload call (also `globalThis`)
 *   - `kg.invoke('literal:channel'` — the generic bridge with a literal channel
 *
 *   - helper-wrapped literal channels (see HELPER_SITES): a module-private
 *     helper given a literal channel, and the exported functions of the
 *     hand-rolled linkedinTabOperations client, and the templated
 *     `${serviceId}:<verb>` helpers in integrationStatusChannels.ts.
 *
 * Matching runs over the whole file, so a chain split across lines
 * (`fooClient\n  .method(`) and optional calls (`fooClient?.method(`) count.
 * Matches that start on a comment line are skipped. The scan is textual on purpose: clients are
 * Proxies, so nothing at runtime lists the methods the renderer calls.
 * The test file must `vi.unmock('fs')` (the global setup mocks it).
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

const REPO_ROOT = join(__dirname, '../../../..');
const RENDERER_SRC = join(REPO_ROOT, 'src/renderer/src');

/** Client objects that are not IPC clients despite the suffix. */
const NOT_IPC_CLIENTS = new Set(['queryClient', 'httpClient', 'apiClient']);

// `\s*` and `?.` let a call chain span lines: `fooClient\n  .method(`.
const DOT = String.raw`\s*\??\.\s*`;
const CLIENT_CALL = new RegExp(
  String.raw`\b([a-z][a-zA-Z]*Client)${DOT}([a-zA-Z]+)(?:${DOT}([a-zA-Z]+))?\s*\(`,
  'g'
);
/** `bulkImportClient['upload-csv'](` — hyphenated channel methods. */
const CLIENT_BRACKET_CALL =
  /\b([a-z][a-zA-Z]*Client)\s*\[\s*['"]([^'"]+)['"]\s*\]\s*\(/g;
const KG_CALL = new RegExp(
  String.raw`\b(?:window|globalThis)${DOT}kg${DOT}([a-zA-Z]+)(?:${DOT}([a-zA-Z]+))?(?:${DOT}([a-zA-Z]+))?\s*\(`,
  'g'
);
const KG_INVOKE_LITERAL = new RegExp(
  String.raw`\b(?:window|globalThis)${DOT}kg${DOT}(?:invoke|query)\s*\(\s*['"\x60]([^'"\x60$]+)['"\x60]`,
  'g'
);

/** The hand-rolled LinkedIn tab client: every exported invoking function. */
const LINKEDIN_TAB_OPS =
  'src/renderer/src/ipc/operations/linkedinTabOperations.ts';

function linkedinTabFunctions(): string[] {
  const source = readFileSync(join(REPO_ROOT, LINKEDIN_TAB_OPS), 'utf8');
  // `on*` exports subscribe to push events; the rest invoke a channel.
  return [...source.matchAll(/^export function ([a-zA-Z]+)\(/gm)]
    .map((m) => m[1])
    .filter((name) => !/^on[A-Z]/.test(name));
}

/** Call shapes that reach the bridge through a helper. */
function helperSites(): Array<{
  re: RegExp;
  site: (m: RegExpMatchArray) => string;
}> {
  const tabFns = linkedinTabFunctions().join('|');
  return [
    {
      // useLinkedInDmaStatus: invokeDmaMutation('linkedin:dma…', payload, …)
      re: /\binvokeDmaMutation\s*\(\s*['"]([^'"]+)['"]/g,
      site: (m) => `kg.invoke:${m[1]}`,
    },
    {
      // Settings → Integrations: the channel is `${serviceId}:<verb>`.
      re: /\b(invokeConnectChannel|invokeDisconnectChannel|invokeRefreshChannel)\s*\(/g,
      site: (m) => `integrationStatusChannels.${m[1]}`,
    },
    {
      re: new RegExp(String.raw`\b(${tabFns})\s*\(`, 'g'),
      site: (m) => `linkedinTabOperations.${m[1]}`,
    },
  ];
}

export interface RendererSite {
  site: string;
  files: string[];
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === '__tests__' || name === '__mocks__') continue;
      walk(full, acc);
    } else if (
      /\.tsx?$/.test(name) &&
      !/\.(test|spec|stories)\./.test(name) &&
      !name.endsWith('.d.ts')
    ) {
      acc.push(full);
    }
  }
  return acc;
}

function isCommentLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith('*') || t.startsWith('//') || t.startsWith('/*');
}

export function scanRendererSites(): Map<string, RendererSite> {
  const sites = new Map<string, RendererSite>();
  const add = (site: string, file: string, line: number) => {
    const entry = sites.get(site) ?? { site, files: [] };
    const ref = `${relative(REPO_ROOT, file)}:${line}`;
    if (!entry.files.includes(ref)) entry.files.push(ref);
    sites.set(site, entry);
  };

  const helpers = helperSites();
  for (const file of walk(RENDERER_SRC)) {
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    // Offset of each line start, to map a match index to its 1-based line.
    const starts = [0];
    for (let i = 0; i < text.length; i++)
      if (text[i] === '\n') starts.push(i + 1);
    const lineOf = (index: number) => {
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= index) lo = mid;
        else hi = mid - 1;
      }
      return lo + 1;
    };
    const scan = (
      re: RegExp,
      onMatch: (m: RegExpMatchArray, line: number) => void
    ) => {
      for (const m of text.matchAll(re)) {
        const line = lineOf(m.index ?? 0);
        if (!isCommentLine(lines[line - 1])) onMatch(m, line);
      }
    };

    scan(CLIENT_CALL, (m, line) => {
      if (NOT_IPC_CLIENTS.has(m[1])) return;
      // `chatClient.session.load(` style nesting keeps the inner method.
      add(m[3] ? `${m[1]}.${m[2]}.${m[3]}` : `${m[1]}.${m[2]}`, file, line);
    });
    scan(CLIENT_BRACKET_CALL, (m, line) => {
      if (NOT_IPC_CLIENTS.has(m[1])) return;
      add(`${m[1]}.${m[2]}`, file, line);
    });
    scan(KG_CALL, (m, line) => {
      const path = [m[1], m[2], m[3]].filter(Boolean).join('.');
      if (path === 'invoke' || path === 'query') return; // literal scan below
      add(`kg.${path}`, file, line);
    });
    scan(KG_INVOKE_LITERAL, (m, line) => add(`kg.invoke:${m[1]}`, file, line));
    // The helpers' own definitions are not call sites.
    if (!file.endsWith(LINKEDIN_TAB_OPS)) {
      for (const helper of helpers) {
        scan(helper.re, (m, line) => {
          const before = text.slice(Math.max(0, (m.index ?? 0) - 9), m.index);
          if (/function\s*$/.test(before)) return; // a declaration
          add(helper.site(m), file, line);
        });
      }
    }
  }
  return sites;
}
