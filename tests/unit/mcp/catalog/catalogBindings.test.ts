// SPDX-License-Identifier: EUPL-1.2
/**
 * What each agent tool's handler reaches (Story 69.3).
 *
 * - The reaches past the service layer (`services.db`,
 *   `services.repositoryManager`, `services.aiSuggestionRepository`) in any
 *   `.ts` file under `src/mcp/plugins` equal exactly the three allowlisted
 *   pairs. A tool's own file and the helper files mapped to it in
 *   {@link HELPER_FILES} count for that tool; a reach in any other file fails
 *   under its path. The allowlist may only shrink; a new reach fails here.
 * - Every service a tool file (or its helper files) reads is declared in its
 *   entry's `requires`, and vice versa; no entry requires a raw read service
 *   (Story 72.5).
 * - No tool reaches `entityMergeService`, `deleteEntity`, `deleteRelation` or
 *   `mergeEntities`.
 * - No plugin calls `registerTool` itself: registration goes through the
 *   catalog only.
 *
 * Source scans read the real tree through CJS require because the shared
 * setup mocks `fs` (tests/setup/vitest.setup.base.ts).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AGENT_CATALOG } from '../../../../src/mcp/catalog';

const require_ = createRequire(import.meta.url);
const { readdirSync, readFileSync, statSync } = require_('node:fs');

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const PLUGINS_DIR = join(REPO_ROOT, 'src/mcp/plugins');

/**
 * (tool, member) pairs allowed to reach past the services, with exit story.
 * May only shrink.
 */
const NON_SERVICE_ALLOWLIST: ReadonlyArray<[string, string, string]> = [
  // Story 95.7: through its helper `relationships/relationProposal.ts`.
  ['link-contacts', 'aiSuggestionRepository', '77.6'],
  ['propose-contact', 'aiSuggestionRepository', '77.6'],
  ['record-interaction', 'repositoryManager', '78.1'],
];

/**
 * Helper files outside `tools/` (path under `src/mcp/plugins`) → the one
 * tool whose handler runs them. Their reads count for that tool, in the
 * allowlist and in `requires`. A helper with a reach past the services that
 * is not listed here fails the allowlist test under its own path.
 */
const HELPER_FILES: Readonly<Record<string, string>> = {
  'relationships/relationProposal.ts': 'link-contacts',
};
const NON_SERVICE_MEMBERS = new Set([
  ...NON_SERVICE_ALLOWLIST.map((p) => p[1]),
  // Story 70.2 removed every `db` reach; a new one must still fail here.
  'db',
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** Source without comments, so prose cannot satisfy or trip a scan. */
function code(file: string): string {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** `add-note` → `.../tools/addNote.ts`. */
function toolFileFor(name: string): string {
  const base = name.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
  const matches = walk(PLUGINS_DIR).filter((f) =>
    f.endsWith(`/tools/${base}.ts`)
  );
  expect(matches, `tool file for ${name}`).toHaveLength(1);
  return matches[0];
}

/**
 * Story 77.3: a tool whose handler runs another tool's per-item path reads
 * the services that file reads too (`propose-batch` runs `proposeOne` from
 * `proposeContact.ts`). Its `requires` must cover them; a reach past the
 * services stays attributed to the file's own tool, so the allowlist does
 * not grow. Story 77.4: `add-contact` queues its proposal through
 * `proposeContact.ts`'s helpers the same way.
 */
const DELEGATES_TO: Readonly<Record<string, readonly string[]>> = {
  'propose-batch': ['propose-contact'],
  'add-contact': ['propose-contact'],
};

function membersRead(source: string): Set<string> {
  return new Set(
    [...source.matchAll(/\bservices\??\.([A-Za-z]+)/g)].map((m) => m[1])
  );
}

const PLUGIN_FILES = walk(PLUGINS_DIR);
const TOOL_FILES = PLUGIN_FILES.filter((f) => f.includes('/tools/'));

/** The helper files mapped to `tool`, as absolute paths. */
function helperFilesFor(tool: string): string[] {
  return Object.entries(HELPER_FILES)
    .filter(([, owner]) => owner === tool)
    .map(([file]) => join(PLUGINS_DIR, file));
}

describe('agent tool bindings', () => {
  it('scans a real tree (guard against a vacuous pass)', () => {
    expect(TOOL_FILES.length).toBeGreaterThanOrEqual(AGENT_CATALOG.length);
  });

  it('maps every helper file to a real file and a catalog tool', () => {
    const names = new Set(AGENT_CATALOG.map((e) => e.name));
    for (const [file, tool] of Object.entries(HELPER_FILES)) {
      expect(PLUGIN_FILES, file).toContain(join(PLUGINS_DIR, file));
      expect(names.has(tool), `${file} → ${tool}`).toBe(true);
    }
  });

  it('reaches past the services only through the three allowlisted pairs', () => {
    const found: Array<[string, string]> = [];
    for (const entry of AGENT_CATALOG) {
      const files = [toolFileFor(entry.name), ...helperFilesFor(entry.name)];
      const members = new Set(files.flatMap((f) => [...membersRead(code(f))]));
      for (const member of members) {
        if (NON_SERVICE_MEMBERS.has(member)) found.push([entry.name, member]);
      }
    }
    // Also any other plugin file: not a catalog tool's own file, not a
    // mapped helper. Its reach fails under its own path.
    const counted = new Set([
      ...AGENT_CATALOG.map((e) => toolFileFor(e.name)),
      ...Object.keys(HELPER_FILES).map((f) => join(PLUGINS_DIR, f)),
    ]);
    for (const file of PLUGIN_FILES.filter((f) => !counted.has(f))) {
      for (const member of membersRead(code(file))) {
        if (NON_SERVICE_MEMBERS.has(member)) {
          found.push([relative(REPO_ROOT, file), member]);
        }
      }
    }

    expect(found.sort()).toEqual(
      NON_SERVICE_ALLOWLIST.map(([tool, member]) => [tool, member])
    );
  });

  it('declares in `requires` exactly the services each tool reads', () => {
    for (const entry of AGENT_CATALOG) {
      const tools = [entry.name, ...(DELEGATES_TO[entry.name] ?? [])];
      const files = tools.flatMap((tool) => [
        toolFileFor(tool),
        ...helperFilesFor(tool),
      ]);
      const read = [...new Set(files.flatMap((f) => [...membersRead(code(f))]))]
        .filter((m) => !NON_SERVICE_MEMBERS.has(m))
        .sort();

      expect(read, `${entry.name}: requires vs. services read`).toEqual(
        [...entry.requires].sort()
      );
    }
  });

  it('binds every read to agentReadService, never a raw read service (Story 72.5)', () => {
    const RAW_READ = [
      'entityService',
      'searchService',
      'noteFileService',
      'duplicateDetectionService',
      'crmSummaryService',
      'insightsService',
    ];
    for (const entry of AGENT_CATALOG) {
      for (const member of entry.requires) {
        expect(RAW_READ, `${entry.name} requires ${member}`).not.toContain(
          member
        );
      }
    }
    expect(
      AGENT_CATALOG.filter((e) =>
        (e.requires as readonly string[]).includes('agentReadService')
      )
    ).toHaveLength(18);
  });

  it('never reaches a merge or a delete', () => {
    const forbidden =
      /\b(entityMergeService|deleteEntity|deleteRelation|mergeEntities)\b/;
    const offenders = TOOL_FILES.filter((f) => forbidden.test(code(f))).map(
      (f) => relative(REPO_ROOT, f)
    );

    expect(offenders).toEqual([]);
    for (const entry of AGENT_CATALOG) {
      expect(entry.requires as readonly string[]).not.toContain(
        'entityMergeService'
      );
    }
  });

  it('never reaches the Sensitive-flag write path (Story 72.1, AD-22)', () => {
    const forbidden =
      /\b(entitySensitivity\w*|EntitySensitivity\w*|entity_sensitivity|setSensitive|kg:sensitivity|sensitivityClient)\b/;
    const offenders = TOOL_FILES.filter((f) => forbidden.test(code(f))).map(
      (f) => relative(REPO_ROOT, f)
    );

    expect(offenders).toEqual([]);
    for (const entry of AGENT_CATALOG) {
      expect(
        (entry.requires as readonly string[]).filter((r) =>
          /sensitivity/i.test(r)
        )
      ).toEqual([]);
    }
  });

  it('has no plugin registering a tool outside the catalog', () => {
    const offenders = walk(PLUGINS_DIR)
      .filter((f) => /\.registerTool\s*\(/.test(code(f)))
      .map((f) => relative(REPO_ROOT, f));

    expect(
      offenders,
      `register tools through src/mcp/catalog, not: ${offenders.join(', ')}`
    ).toEqual([]);
  });

  it('keeps the retired delete-contact tool deleted', () => {
    expect(
      walk(PLUGINS_DIR).filter((f) => f.endsWith('/deleteContact.ts'))
    ).toEqual([]);
  });
});
