// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 40.1 guard: the entity-write call-site inventory stays complete.
 *
 * Scans `src/` for every SQL statement that writes `entities.properties`
 * (single-line, multi-line, or a dynamic `SET ${...}` clause) and fails when a
 * writer file is missing from the inventory table in
 * `docs/05-implementation/40-1-entity-write-inventory/inventory.md`. The
 * story's own `rg "UPDATE entities SET"` misses multi-line SQL, which is where
 * the main writers live, so this test is the inventory's drift check: a new
 * writer cannot land without a Y/N classification (Epic 40's "no write path
 * can silently bypass the log").
 */
import { describe, it, expect, vi } from 'vitest';

// The global setup mocks fs; this guard reads real source files.
vi.unmock('fs');

import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';
import { NFR1_P95_BUDGET_MS } from '../../performance/utils/entityWriteBudget';

const REPO_ROOT = join(__dirname, '../../..');
const SRC = join(REPO_ROOT, 'src');
const INVENTORY = join(
  REPO_ROOT,
  'docs/05-implementation/40-1-entity-write-inventory/inventory.md'
);

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__' || entry === 'node_modules') continue;
      out.push(...listSourceFiles(full));
    } else if (
      /\.(ts|tsx|js|cjs|mjs)$/.test(entry) &&
      !/\.(test|spec)\.[cm]?[jt]sx?$/.test(entry) &&
      !entry.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out;
}

/**
 * True when `source` holds an `UPDATE entities ... SET ...` whose SET clause
 * (up to its WHERE) assigns `properties` or is built dynamically.
 */
function writesEntityProperties(source: string): boolean {
  const re = /UPDATE\s+entities\b\s+SET\b/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const tail = source.slice(match.index + match[0].length, match.index + 800);
    const end = tail.search(/\bWHERE\b|`|;/i);
    const setClause = end === -1 ? tail : tail.slice(0, end);
    if (/\bproperties\s*=/.test(setClause) || /\$\{/.test(setClause)) {
      return true;
    }
  }
  return false;
}

interface InventoryRow {
  location: string;
  emit: string;
  justification: string;
}

function readInventoryRows(doc: string): InventoryRow[] {
  const section = doc.split(/^## Inventory\s*$/m)[1]?.split(/^## /m)[0] ?? '';
  return section
    .split('\n')
    .filter((line) => /^\|\s*`?(src|scripts)\//.test(line))
    .map((line) => {
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      return {
        location: cells[0].replace(/`/g, ''),
        emit: cells[3] ?? '',
        justification: cells[4] ?? '',
      };
    });
}

describe('Story 40.1 — entity-write inventory guard', () => {
  const doc = readFileSync(INVENTORY, 'utf8');
  const rows = readInventoryRows(doc);

  it('detects multi-line and dynamic SET writers (scanner self-test)', () => {
    expect(
      writesEntityProperties(
        '`UPDATE entities\n  SET name = ?,\n  properties = ? WHERE id = ?`'
      )
    ).toBe(true);
    expect(
      writesEntityProperties(
        '`UPDATE entities SET ${setClause}, updated_at = ? WHERE id = ?`'
      )
    ).toBe(true);
    expect(
      writesEntityProperties(
        '`UPDATE entities SET embedding = ? WHERE properties = ?`'
      )
    ).toBe(false);
  });

  it('lists every src/ file that writes entities.properties (AC-001)', () => {
    const writers = listSourceFiles(SRC)
      .filter((file) => writesEntityProperties(readFileSync(file, 'utf8')))
      .map((file) => relative(REPO_ROOT, file));

    expect(writers.length).toBeGreaterThan(0);
    const listed = new Set(rows.map((r) => r.location.split(':')[0]));
    const missing = writers.filter((w) => !listed.has(w));
    expect(missing).toEqual([]);
  });

  it('classifies every row Y or N, with a justification on each N (AC-002)', () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(['Y', 'N']).toContain(row.emit);
      if (row.emit === 'N') {
        expect(row.justification.length).toBeGreaterThan(0);
      }
    }
  });

  it('records the baseline columns (AC-004)', () => {
    for (const column of [
      'p50_ms',
      'p95_ms',
      'p99_ms',
      'sample_size',
      'db_entity_count',
    ]) {
      expect(doc).toContain(column);
    }
  });

  it('states the NFR1 budget matching the shared constant (AC-005)', () => {
    const budget = /NFR1 budget = (\d+(?:\.\d+)?) ms p95/.exec(doc);
    expect(budget).not.toBeNull();
    expect(Number(budget![1])).toBe(NFR1_P95_BUDGET_MS);
  });

  it('routes every Y row through writeEntityWithAudit (Story 40.2 AC-001)', () => {
    const yFiles = rows
      .filter((r) => r.emit === 'Y')
      .map((r) => r.location.split(':')[0]);
    expect(yFiles.length).toBeGreaterThan(0);
    const bypassing = yFiles.filter(
      (file) =>
        !readFileSync(join(REPO_ROOT, file), 'utf8').includes(
          'writeEntityWithAudit('
        )
    );
    expect(bypassing).toEqual([]);
  });

  it('Story 40.2 in the epic cites this inventory and the budget (40.1 AC-006)', () => {
    const epic = readFileSync(
      join(
        REPO_ROOT,
        '_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md'
      ),
      'utf8'
    );
    const story402 =
      epic.split('### Story 40.2')[1]?.split('### Story 40.3')[0] ?? '';
    expect(story402).toContain(
      'docs/05-implementation/40-1-entity-write-inventory/inventory.md'
    );
    expect(story402).toContain(`${NFR1_P95_BUDGET_MS} ms p95`);
  });
});
