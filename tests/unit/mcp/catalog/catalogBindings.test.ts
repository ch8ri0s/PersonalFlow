// SPDX-License-Identifier: EUPL-1.2
/**
 * What each agent tool's handler reaches (Story 69.3).
 *
 * - The reaches past the service layer (`services.db`,
 *   `services.repositoryManager`, `services.aiSuggestionRepository`) under
 *   `src/mcp/plugins/** /tools` equal exactly the two allowlisted pairs. The
 *   allowlist may only shrink; a new reach fails here.
 * - Every service a tool file reads is declared in its entry's `requires`, and
 *   vice versa; no entry requires a raw read service (Story 72.5).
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
  ['propose-contact', 'aiSuggestionRepository', '77.6'],
  ['record-interaction', 'repositoryManager', '78.1'],
];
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

const TOOL_FILES = walk(PLUGINS_DIR).filter((f) => f.includes('/tools/'));

describe('agent tool bindings', () => {
  it('scans a real tree (guard against a vacuous pass)', () => {
    expect(TOOL_FILES.length).toBeGreaterThanOrEqual(AGENT_CATALOG.length);
  });

  it('reaches past the services only through the two allowlisted pairs', () => {
    const found: Array<[string, string]> = [];
    for (const entry of AGENT_CATALOG) {
      for (const member of membersRead(code(toolFileFor(entry.name)))) {
        if (NON_SERVICE_MEMBERS.has(member)) found.push([entry.name, member]);
      }
    }
    // Also any tool-dir file that is not a catalog tool's own file.
    const own = new Set(AGENT_CATALOG.map((e) => toolFileFor(e.name)));
    for (const file of TOOL_FILES.filter((f) => !own.has(f))) {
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
      const files = [entry.name, ...(DELEGATES_TO[entry.name] ?? [])].map(
        toolFileFor
      );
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
