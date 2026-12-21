// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 80.1 (AD-28, AD-20) — ratchet on direct `kg:change` emission.
 *
 * Services emit through `GraphChangePort`; the Electron adapter is the only
 * place allowed to broadcast. Stories 80.2 / 80.3 migrated the existing
 * call sites, a baseline holds the measured per-file count of direct
 * `broadcastKgChange(` calls and `sendToRenderer('kg:change', …)` calls. The
 * count may only shrink, and a shrink must lower the baseline in the same PR.
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import { join } from 'node:path';

// Unmock fs — the global setup mocks it, but this test reads real source files.
vi.unmock('fs');
vi.unmock('node:fs');

const require = createRequire(import.meta.url);
const ROOT = join(__dirname, '../../..');
const ratchet = require(
  join(ROOT, 'scripts/check-graph-change-ratchet.cjs')
) as {
  countDirectGraphChangeCalls: (source: string) => number;
  scanSources: (root: string) => Record<string, number>;
  parseBaseline: (raw: string | null) => {
    files: Record<string, number>;
    total: number;
  } | null;
  evaluateRatchet: (
    baselineRaw: string | null,
    observed: Record<string, number>
  ) => { ok: boolean; errors: string[] };
  BASELINE_PATH: string;
  ADAPTER_FILES: string[];
};

const baselineOf = (files: Record<string, number>, total?: number) =>
  JSON.stringify({
    files,
    total: total ?? Object.values(files).reduce((a, b) => a + b, 0),
  });

describe('countDirectGraphChangeCalls', () => {
  it('counts broadcastKgChange( calls and kg:change sendToRenderer calls', () => {
    const source = [
      "import { broadcastKgChange } from '../utils/kgChangeBroadcast';",
      "broadcastKgChange({ entityType: 'contact', operation: 'updated', entityId });",
      'broadcastKgChange ({ entityType: "tag", operation: "created", entityId });',
      "await ctx.electron.sendToRenderer('kg:change', payload);",
      'ctx.electron.sendToRenderer(',
      '  "kg:change",',
      '  payload',
      ');',
      "ctx.electron.sendToRenderer('linkedin:status', payload);",
    ].join('\n');

    expect(ratchet.countDirectGraphChangeCalls(source)).toBe(4);
  });

  it('ignores the definition, references without a call, and comments', () => {
    const source = [
      'export function broadcastKgChange(event: KgChangeEvent): void {}',
      'const services = { broadcastKgChange };',
      '// broadcastKgChange({ entityType: "x" }) in a line comment',
      '/* sendToRenderer("kg:change", x) in a block comment */',
      '/**',
      ' * broadcastKgChange() in a JSDoc block',
      ' */',
    ].join('\n');

    expect(ratchet.countDirectGraphChangeCalls(source)).toBe(0);
  });
});

describe('evaluateRatchet', () => {
  const observed = { 'src/a.ts': 2, 'src/b.ts': 1 };

  it('passes when the observed counts equal the baseline', () => {
    expect(ratchet.evaluateRatchet(baselineOf(observed), observed)).toEqual({
      ok: true,
      errors: [],
    });
  });

  it('reports files in code-point order, independent of locale', () => {
    const result = ratchet.evaluateRatchet(baselineOf({}), {
      'src/b.ts': 1,
      'src/B.ts': 1,
      'src/a.ts': 1,
      'src/_z.ts': 1,
    });
    expect(result.errors.map((e: string) => e.split(':')[0])).toEqual([
      'src/B.ts',
      'src/_z.ts',
      'src/a.ts',
      'src/b.ts',
    ]);
  });

  it('AC-011: fails when a file gains a direct call', () => {
    const result = ratchet.evaluateRatchet(baselineOf(observed), {
      ...observed,
      'src/a.ts': 3,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('src/a.ts');
    expect(result.errors.join('\n')).toContain('GraphChangePort');
  });

  it('AC-011: fails when a new file adds a direct call', () => {
    const result = ratchet.evaluateRatchet(baselineOf(observed), {
      ...observed,
      'src/new.ts': 1,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('src/new.ts');
  });

  it('AC-012: fails when calls are removed but the baseline is not lowered', () => {
    const fewer = ratchet.evaluateRatchet(baselineOf(observed), {
      'src/a.ts': 2,
    });
    expect(fewer.ok).toBe(false);
    expect(fewer.errors.join('\n')).toContain('lower the baseline');

    const lowered = ratchet.evaluateRatchet(baselineOf({ 'src/a.ts': 1 }), {
      'src/a.ts': 2,
    });
    expect(lowered.ok).toBe(false);
  });

  it.each([
    ['missing', null],
    ['empty', ''],
    ['whitespace', '  \n'],
    ['unparsable', '{ not json'],
    ['not an object', '42'],
    ['without files', JSON.stringify({ total: 3 })],
    [
      'with a non-finite count',
      JSON.stringify({ files: { 'src/a.ts': 'x' }, total: 0 }),
    ],
    [
      'with a negative count',
      JSON.stringify({ files: { 'src/a.ts': -1 }, total: -1 }),
    ],
    ['with a total that does not match the files', baselineOf(observed, 99)],
  ])('AC-013: fails closed on a baseline that is %s', (_label, raw) => {
    const result = ratchet.evaluateRatchet(raw as string | null, observed);
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('accepts an explicit zero baseline once every call site has migrated', () => {
    expect(ratchet.evaluateRatchet(baselineOf({}), {}).ok).toBe(true);
    expect(ratchet.evaluateRatchet(baselineOf({}), { 'src/a.ts': 1 }).ok).toBe(
      false
    );
  });
});

describe('the committed baseline matches the source tree', () => {
  it('scans a real tree: a direct call under src/ is counted, a test file and the adapter are not', () => {
    // Guards the zero end state against a vacuous pass (a scanner that walks
    // nothing would also report `{}`).
    const fs = require('node:fs') as typeof import('node:fs');
    const os = require('node:os') as typeof import('node:os');
    const root = fs.mkdtempSync(join(os.tmpdir(), 'graph-change-ratchet-'));
    try {
      const write = (rel: string, body: string) => {
        fs.mkdirSync(join(root, rel, '..'), { recursive: true });
        fs.writeFileSync(join(root, rel), body);
      };
      write('src/feature/writer.ts', "broadcastKgChange({ entityType: 'x' });");
      write(
        'src/plugins/p/index.ts',
        "await ctx.electron.sendToRenderer('kg:change', {});"
      );
      write('src/feature/writer.test.ts', 'broadcastKgChange({});');
      write(ratchet.ADAPTER_FILES[0], 'broadcastKgChange({});');
      expect(ratchet.scanSources(root)).toEqual({
        'src/feature/writer.ts': 1,
        'src/plugins/p/index.ts': 1,
      });
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('excludes only the Electron adapter files from the scan', () => {
    expect([...ratchet.ADAPTER_FILES].sort()).toEqual([
      'src/electron/graphChange/ElectronGraphChangePort.ts',
      'src/electron/handlers/utils/kgChangeBroadcast.ts',
    ]);
  });

  it('AC-011/AC-012: the observed direct calls equal scripts/graph-change-ratchet-baseline.json', () => {
    const observed = ratchet.scanSources(ROOT);
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    // Story 80.3 reached the end state: nothing outside the adapter calls
    // directly (`{ files: {}, total: 0 }`).
    expect(observed).toEqual({});

    const raw = readFileSync(join(ROOT, ratchet.BASELINE_PATH), 'utf8');
    const result = ratchet.evaluateRatchet(raw, observed);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });
});
