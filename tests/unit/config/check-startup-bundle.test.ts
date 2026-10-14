// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for scripts/check-startup-bundle.cjs and the chunk-map plugin
 * that feeds it, scripts/chunk-module-map-plugin.mjs (Story 86.8, AR1).
 *
 * Each I/O-matrix row runs `runCheck` against a sample manifest + chunk map
 * written to a temp outDir, so the exit code and the printed report are the
 * real ones; the CLI rows spawn the script itself. CommonJS require — the
 * gate script is CJS, and the real `fs` / `child_process` come through
 * `require` (the vitest setup mocks the ESM `fs` import).
 */
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  chunkModuleMapPlugin,
  CHUNK_MAP_FILE as PLUGIN_CHUNK_MAP_FILE,
} from '../../../scripts/chunk-module-map-plugin.mjs';

const require = createRequire(import.meta.url);
const fs: typeof import('node:fs') = require('node:fs');
const os: typeof import('node:os') = require('node:os');
const path: typeof import('node:path') = require('node:path');
const {
  spawnSync,
}: typeof import('node:child_process') = require('node:child_process');
const {
  runCheck,
  parseArgs,
  findStartupGraphCode,
  isGraphModule,
  isGraphChunk,
  MANIFEST_FILE,
  CHUNK_MAP_FILE,
} = require('../../../scripts/check-startup-bundle.cjs');

interface SampleChunk {
  fileName: string;
  isEntry?: boolean;
  imports?: string[];
  dynamicImports?: string[];
  moduleIds?: string[];
}

const SCRIPT = path.join(process.cwd(), 'scripts', 'check-startup-bundle.cjs');
const ENTRY = 'assets/index-AbC123.js';
const SIGMA_MODULE = 'node_modules/sigma/dist/sigma.esm.js';
const CANVAS_MODULE =
  'src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx';
const LAZY_CANVAS = 'assets/GraphModeCanvas-2.js';
const VENDOR_GRAPH = 'assets/vendor-graph-3.js';

/** The graph code a real build holds behind `React.lazy`. */
const LAZY_GRAPH: SampleChunk[] = [
  {
    fileName: LAZY_CANVAS,
    imports: [VENDOR_GRAPH],
    moduleIds: [CANVAS_MODULE],
  },
  { fileName: VENDOR_GRAPH, moduleIds: [SIGMA_MODULE] },
];

const CLEAN_TREE: SampleChunk[] = [
  {
    fileName: ENTRY,
    isEntry: true,
    imports: ['assets/vendor-react-1.js'],
    dynamicImports: [LAZY_CANVAS],
    moduleIds: ['src/renderer/src/main.tsx', 'src/renderer/src/App.tsx'],
  },
  {
    fileName: 'assets/vendor-react-1.js',
    moduleIds: ['node_modules/react/index.js'],
  },
  ...LAZY_GRAPH,
];

const STATIC_SIGMA: SampleChunk[] = [
  {
    fileName: ENTRY,
    isEntry: true,
    imports: ['assets/chunk-a-9.js'],
    dynamicImports: [LAZY_CANVAS],
  },
  {
    fileName: 'assets/chunk-a-9.js',
    moduleIds: ['src/renderer/src/utils/format.ts', SIGMA_MODULE],
  },
  ...LAZY_GRAPH,
];

function chunk(sample: SampleChunk) {
  return {
    isEntry: false,
    imports: [],
    dynamicImports: [],
    moduleIds: [],
    ...sample,
  };
}

function manifestFor(chunks: SampleChunk[]) {
  return Object.fromEntries(
    chunks.map((c) => [
      c.isEntry ? 'index.html' : `_${path.basename(c.fileName)}`,
      { file: c.fileName, ...(c.isEntry ? { isEntry: true } : {}) },
    ])
  );
}

let outDir: string;
let logs: string[];
let errors: string[];

function writeRaw(file: string, content: unknown) {
  fs.mkdirSync(path.join(outDir, '.vite'), { recursive: true });
  fs.writeFileSync(
    path.join(outDir, file),
    typeof content === 'string' ? content : JSON.stringify(content)
  );
}

function writeOutputs(
  chunks: SampleChunk[],
  { manifest = true, map = true } = {}
) {
  fs.mkdirSync(path.join(outDir, '.vite'), { recursive: true });
  if (manifest) writeRaw(MANIFEST_FILE, manifestFor(chunks));
  if (map) writeRaw(CHUNK_MAP_FILE, { chunks: chunks.map(chunk) });
}

function check() {
  return runCheck({
    outDir,
    log: (line: string) => logs.push(line),
    error: (line: string) => errors.push(line),
  });
}

function runCli(args: string[]) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: process.cwd(),
    encoding: 'utf8',
  });
}

beforeEach(() => {
  outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'startup-bundle-'));
  logs = [];
  errors = [];
});

afterEach(() => {
  fs.rmSync(outDir, { recursive: true, force: true });
});

describe('check-startup-bundle — I/O matrix', () => {
  it('passes a clean tree: graph code only behind dynamic imports', () => {
    writeOutputs(CLEAN_TREE);

    expect(check()).toBe(0);
    expect(errors).toEqual([]);
    const report = logs.join('\n');
    expect(report).toContain(ENTRY);
    expect(report).toContain(`positive control: ${VENDOR_GRAPH}`);
  });

  it('fails on a static sigma import, naming the chunk and the module', () => {
    writeOutputs(STATIC_SIGMA);

    expect(check()).toBe(1);
    const report = errors.join('\n');
    expect(report).toContain('chunk assets/chunk-a-9.js');
    expect(report).toContain(`module ${SIGMA_MODULE}`);
    expect(report).toContain(`reached via: ${ENTRY} -> assets/chunk-a-9.js`);
    expect(report).not.toContain('src/renderer/src/utils/format.ts');
  });

  it('fails when the entry statically imports the vendor-graph chunk', () => {
    writeOutputs([
      {
        fileName: ENTRY,
        isEntry: true,
        imports: ['assets/vendor-graph-D37lBSpv.js'],
      },
      { fileName: 'assets/vendor-graph-D37lBSpv.js' },
    ]);

    expect(check()).toBe(1);
    expect(errors.join('\n')).toContain(
      'chunk assets/vendor-graph-D37lBSpv.js (the vendor-graph chunk)'
    );
  });

  it('passes when RelationshipGraph is reachable only through a dynamic import', () => {
    writeOutputs([
      {
        fileName: ENTRY,
        isEntry: true,
        dynamicImports: ['assets/Network-4.js'],
      },
      {
        fileName: 'assets/Network-4.js',
        imports: [VENDOR_GRAPH],
        moduleIds: [CANVAS_MODULE],
      },
      { fileName: VENDOR_GRAPH, moduleIds: [SIGMA_MODULE] },
    ]);

    expect(check()).toBe(0);
    expect(errors).toEqual([]);
  });

  it('exits 1 with a "build first" message when nothing was built', () => {
    expect(check()).toBe(1);
    expect(errors.join('\n')).toMatch(/Build first/);
    expect(errors.join('\n')).toContain(MANIFEST_FILE);
  });

  it('exits 1 when the manifest exists but the chunk map does not', () => {
    writeOutputs([{ fileName: ENTRY, isEntry: true }], { map: false });

    expect(check()).toBe(1);
    const report = errors.join('\n');
    expect(report).toMatch(/Build first/);
    expect(report).toContain(CHUNK_MAP_FILE);
    expect(report).not.toContain(MANIFEST_FILE);
  });
});

describe('check-startup-bundle — malformed outputs', () => {
  const entryOnly = { chunks: [chunk({ fileName: ENTRY, isEntry: true })] };

  it.each([
    ['the chunk map is not valid JSON', { map: '{ not json' }, /JSON/],
    ['the chunk map has no chunks array', { map: {} }, /has no "chunks" array/],
    ['the manifest is null', { manifest: 'null' }, /is not a JSON object/],
    ['the manifest is an array', { manifest: [] }, /is not a JSON object/],
    [
      'a manifest entry has no file',
      { manifest: { 'index.html': { isEntry: true } } },
      /entry "index.html" has no "file" string/,
    ],
    [
      'a chunk is not an object',
      { map: { chunks: [null] } },
      /chunk #0 has no "fileName" string/,
    ],
    [
      'a chunk has no imports array',
      {
        map: {
          chunks: [{ ...chunk({ fileName: ENTRY }), imports: undefined }],
        },
      },
      /has no "imports" string array/,
    ],
    [
      'a chunk has a non-array moduleIds',
      { map: { chunks: [{ ...chunk({ fileName: ENTRY }), moduleIds: 'x' }] } },
      /has no "moduleIds" string array/,
    ],
    [
      'a chunk has no boolean isEntry',
      { map: { chunks: [{ ...chunk({ fileName: ENTRY }), isEntry: 1 }] } },
      /has no boolean "isEntry"/,
    ],
  ])('exits 1 (no throw) when %s', (_label, files, reason) => {
    const { manifest = manifestFor([{ fileName: ENTRY, isEntry: true }]) } =
      files as { manifest?: unknown };
    const { map = entryOnly } = files as { map?: unknown };
    writeRaw(MANIFEST_FILE, manifest);
    writeRaw(CHUNK_MAP_FILE, map);

    expect(check()).toBe(1);
    const report = errors.join('\n');
    expect(report).toContain('malformed outputs');
    expect(report).toMatch(/Build first/);
    expect(report).toMatch(reason);
  });
});

describe('check-startup-bundle — positive control', () => {
  it('fails when no vendor-graph chunk exists (renamed manual chunk)', () => {
    writeOutputs([
      { fileName: ENTRY, isEntry: true, dynamicImports: [LAZY_CANVAS] },
      { fileName: LAZY_CANVAS, moduleIds: [CANVAS_MODULE, SIGMA_MODULE] },
    ]);

    expect(check()).toBe(1);
    const report = errors.join('\n');
    expect(report).toContain('positive control');
    expect(report).toContain('no vendor-graph chunk');
    expect(report).toContain(`graph module ${CANVAS_MODULE}`);
  });

  it('fails when no module id matches the graph patterns (id-format drift)', () => {
    writeOutputs([
      { fileName: ENTRY, isEntry: true, dynamicImports: [VENDOR_GRAPH] },
      // e.g. ids that lost their node_modules/ prefix
      { fileName: VENDOR_GRAPH, moduleIds: ['sigma/dist/sigma.esm.js'] },
    ]);

    expect(check()).toBe(1);
    const report = errors.join('\n');
    expect(report).toContain(`vendor-graph chunk ${VENDOR_GRAPH}`);
    expect(report).toContain('no module matching the graph patterns');
  });

  it('fails when the graph code is not reachable from the entry at all', () => {
    writeOutputs([{ fileName: ENTRY, isEntry: true }, ...LAZY_GRAPH]);

    expect(check()).toBe(1);
    expect(errors.join('\n')).toContain('no vendor-graph chunk');
  });

  it('reports the lazily reachable graph code it found', () => {
    const result = findStartupGraphCode({
      manifest: manifestFor(CLEAN_TREE),
      chunkMap: { chunks: CLEAN_TREE.map(chunk) },
    });

    expect(result.lazyGraph).toEqual({
      chunk: VENDOR_GRAPH,
      module: CANVAS_MODULE,
    });
  });
});

describe('check-startup-bundle — closure walk', () => {
  it('follows static imports transitively and reports the import path', () => {
    const result = findStartupGraphCode({
      manifest: manifestFor([{ fileName: ENTRY, isEntry: true }]),
      chunkMap: {
        chunks: [
          chunk({ fileName: ENTRY, isEntry: true, imports: ['assets/a.js'] }),
          chunk({ fileName: 'assets/a.js', imports: ['assets/b.js'] }),
          chunk({
            fileName: 'assets/b.js',
            moduleIds: ['node_modules/graphology/dist/graphology.mjs'],
          }),
        ],
      },
    });

    expect(result.offenders).toEqual([
      {
        chunk: 'assets/b.js',
        via: [ENTRY, 'assets/a.js', 'assets/b.js'],
        graphChunk: false,
        modules: ['node_modules/graphology/dist/graphology.mjs'],
      },
    ]);
  });

  it('does not follow a static import of a dynamically imported chunk', () => {
    const result = findStartupGraphCode({
      manifest: manifestFor([{ fileName: ENTRY, isEntry: true }]),
      chunkMap: {
        chunks: [
          chunk({
            fileName: ENTRY,
            isEntry: true,
            dynamicImports: ['assets/lazy.js'],
          }),
          chunk({ fileName: 'assets/lazy.js', imports: ['assets/graph.js'] }),
          chunk({ fileName: 'assets/graph.js', moduleIds: [SIGMA_MODULE] }),
        ],
      },
    });

    expect(result.offenders).toEqual([]);
    expect(result.unmapped).toEqual([]);
  });

  it('visits a chunk imported twice (or in a cycle) once', () => {
    const result = findStartupGraphCode({
      manifest: manifestFor([{ fileName: ENTRY, isEntry: true }]),
      chunkMap: {
        chunks: [
          chunk({
            fileName: ENTRY,
            isEntry: true,
            imports: ['assets/a.js', 'assets/b.js'],
          }),
          chunk({ fileName: 'assets/a.js', imports: ['assets/b.js'] }),
          chunk({
            fileName: 'assets/b.js',
            imports: [ENTRY],
            moduleIds: [CANVAS_MODULE],
          }),
        ],
      },
    });

    expect(result.offenders.map((o: { chunk: string }) => o.chunk)).toEqual([
      'assets/b.js',
    ]);
  });

  it('fails closed on a statically imported chunk the map does not describe', () => {
    writeOutputs([
      { fileName: ENTRY, isEntry: true, imports: ['assets/ghost.js'] },
    ]);

    expect(check()).toBe(1);
    expect(errors.join('\n')).toContain(
      `chunk assets/ghost.js is not in ${CHUNK_MAP_FILE}`
    );
  });

  it('takes entries from the manifest even when the map does not flag them', () => {
    const result = findStartupGraphCode({
      manifest: {
        'index.html': { file: ENTRY, isEntry: true },
        'index.css': { file: 'assets/index-1.css', isEntry: true },
      },
      chunkMap: {
        chunks: [chunk({ fileName: ENTRY, moduleIds: [SIGMA_MODULE] })],
      },
    });

    expect(result.entries).toEqual([ENTRY]);
    expect(result.offenders.map((o: { chunk: string }) => o.chunk)).toEqual([
      ENTRY,
    ]);
  });

  it('exits 1 when the build has no entry chunk', () => {
    writeOutputs([{ fileName: 'assets/orphan.js' }]);

    expect(check()).toBe(1);
    expect(errors.join('\n')).toMatch(/no entry chunk/);
  });
});

describe('check-startup-bundle — what counts as graph code', () => {
  it.each([
    'node_modules/sigma/dist/sigma.esm.js',
    // node_modules symlinked to another checkout resolves outside the repo
    '../../PersonalFlow/node_modules/sigma/rendering/index.js',
    'node_modules/@react-sigma/core/lib/esm/index.js',
    'node_modules/graphology/dist/graphology.mjs',
    'node_modules/graphology-layout-forceatlas2/index.js',
    'src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx',
  ])('flags %s', (moduleId) => {
    expect(isGraphModule(moduleId)).toBe(true);
  });

  it.each([
    'node_modules/sigmaish/index.js',
    'node_modules/@react-sigmaish/core/index.js',
    'node_modules/react/index.js',
    'src/renderer/src/components/RelationshipGraphLegend.tsx',
    'src/renderer/src/hooks/domain/useGraphSeed.ts',
  ])('does not flag %s', (moduleId) => {
    expect(isGraphModule(moduleId)).toBe(false);
  });

  it('recognises the vendor-graph chunk by file name only', () => {
    expect(isGraphChunk('assets/vendor-graph-D37lBSpv.js')).toBe(true);
    expect(isGraphChunk('assets/vendor-graphics-1.js')).toBe(false);
    expect(isGraphChunk('assets/vendor-react-CKXMQMa0.js')).toBe(false);
  });
});

describe('check-startup-bundle — CLI', () => {
  it.each([
    [[], { outDir: 'dist' }],
    [['--dir', 'out/renderer'], { outDir: 'out/renderer' }],
    [['--dir=out/renderer'], { outDir: 'out/renderer' }],
    [['--dir'], { error: '--dir needs a path' }],
    [['--dir='], { error: '--dir needs a path' }],
    [['--dir', '--verbose'], { error: '--dir needs a path' }],
    [['--verbose'], { error: 'unknown argument "--verbose"' }],
  ])('parses %j', (argv, expected) => {
    expect(parseArgs(argv)).toEqual(expected);
  });

  it('exits 1 from the CLI on a static sigma import', () => {
    writeOutputs(STATIC_SIGMA);

    const run = runCli(['--dir', outDir]);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('FAIL');
    expect(run.stderr).toContain(`module ${SIGMA_MODULE}`);
  });

  it('exits 0 from the CLI on a clean tree (--dir=<path> form)', () => {
    writeOutputs(CLEAN_TREE);

    const run = runCli([`--dir=${outDir}`]);

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('OK');
  });

  it('exits 1 from the CLI when --dir has no value', () => {
    const run = runCli(['--dir']);

    expect(run.status).toBe(1);
    expect(run.stderr).toContain('--dir needs a path');
  });
});

describe('chunk-module-map plugin', () => {
  const ROOT = '/work/PersonalFlow_worktrees/epic';

  function emitMap(bundle: Record<string, unknown>) {
    const emitted: Array<{ type: string; fileName: string; source: string }> =
      [];
    const plugin = chunkModuleMapPlugin({ root: ROOT });
    const generateBundle = plugin.generateBundle as unknown as (
      this: { emitFile: (file: (typeof emitted)[number]) => void },
      options: unknown,
      bundle: Record<string, unknown>
    ) => void;
    generateBundle.call({ emitFile: (file) => emitted.push(file) }, {}, bundle);
    return { plugin, emitted };
  }

  const BUNDLE = {
    [ENTRY]: {
      type: 'chunk',
      fileName: ENTRY,
      isEntry: true,
      imports: ['assets/vendor-react-1.js'],
      dynamicImports: [LAZY_CANVAS],
      moduleIds: [
        `${ROOT}/src/renderer/src/main.tsx`,
        '\0vite/preload-helper.js',
        `\0${ROOT}/node_modules/react/index.js?commonjs-module`,
        `${ROOT}/node_modules/scheduler/index.js?commonjs-exports`,
      ],
    },
    'assets/vendor-react-1.js': {
      type: 'chunk',
      fileName: 'assets/vendor-react-1.js',
      isEntry: false,
      imports: [],
      dynamicImports: [],
      moduleIds: [`${ROOT}/node_modules/react-dom/index.js`],
    },
    [LAZY_CANVAS]: {
      type: 'chunk',
      fileName: LAZY_CANVAS,
      isEntry: false,
      imports: [VENDOR_GRAPH],
      dynamicImports: [],
      moduleIds: [`${ROOT}/${CANVAS_MODULE}`],
    },
    [VENDOR_GRAPH]: {
      type: 'chunk',
      fileName: VENDOR_GRAPH,
      isEntry: false,
      imports: [],
      dynamicImports: [],
      // node_modules symlinked to the main checkout resolves outside ROOT
      moduleIds: ['/work/PersonalFlow/node_modules/sigma/dist/sigma.esm.js'],
    },
    'assets/index-1.css': {
      type: 'asset',
      fileName: 'assets/index-1.css',
      source: '',
    },
  };

  it('emits one map asset at the path the check reads', () => {
    const { plugin, emitted } = emitMap(BUNDLE);

    expect(plugin.name).toBe('emit-chunk-module-map');
    expect(plugin.apply).toBe('build');
    expect(PLUGIN_CHUNK_MAP_FILE).toBe(CHUNK_MAP_FILE);
    expect(emitted.map(({ type, fileName }) => ({ type, fileName }))).toEqual([
      { type: 'asset', fileName: CHUNK_MAP_FILE },
    ]);
  });

  it('records every JS chunk with its entry flag, imports and repo-relative module ids', () => {
    const { emitted } = emitMap(BUNDLE);
    const { chunks } = JSON.parse(emitted[0]!.source);

    expect(chunks.map((c: { fileName: string }) => c.fileName)).toEqual([
      ENTRY,
      'assets/vendor-react-1.js',
      LAZY_CANVAS,
      VENDOR_GRAPH,
    ]);
    expect(chunks[0]).toEqual({
      fileName: ENTRY,
      isEntry: true,
      imports: ['assets/vendor-react-1.js'],
      dynamicImports: [LAZY_CANVAS],
      moduleIds: [
        'src/renderer/src/main.tsx',
        'vite/preload-helper.js',
        'node_modules/react/index.js?commonjs-module',
        'node_modules/scheduler/index.js?commonjs-exports',
      ],
    });
    expect(chunks[2].moduleIds).toEqual([CANVAS_MODULE]);
    expect(chunks[3].moduleIds).toEqual([
      '../../PersonalFlow/node_modules/sigma/dist/sigma.esm.js',
    ]);
  });

  it('produces a map the check accepts end to end', () => {
    const { emitted } = emitMap(BUNDLE);
    writeRaw(MANIFEST_FILE, {
      'index.html': { file: ENTRY, isEntry: true },
    });
    writeRaw(CHUNK_MAP_FILE, emitted[0]!.source);

    expect(check()).toBe(0);
    expect(logs.join('\n')).toContain(
      `positive control: ${VENDOR_GRAPH} and ${CANVAS_MODULE}`
    );
  });
});

describe('check-startup-bundle — wiring', () => {
  it('is an npm script, never a post* hook', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')
    ) as { scripts: Record<string, string> };

    expect(pkg.scripts['check:startup-bundle']).toBe(
      'node scripts/check-startup-bundle.cjs'
    );
    const hooks = Object.entries(pkg.scripts).filter(
      ([name, cmd]) => name.startsWith('post') && cmd.includes('startup-bundle')
    );
    expect(hooks).toEqual([]);
  });

  it('runs in the CI Build job right after npm run build:electron', () => {
    const yml = fs.readFileSync(
      path.join(
        process.cwd(),
        '.github',
        'workflows',
        'optimized-unified-ci-cd.yml'
      ),
      'utf8'
    );
    const jobStart = yml.indexOf('\n  build:\n');
    expect(jobStart).toBeGreaterThanOrEqual(0);
    const rest = yml.slice(jobStart + 1);
    const nextJob = rest.slice(1).search(/\n {2}[a-zA-Z0-9_-]+:\n/);
    const job = nextJob === -1 ? rest : rest.slice(0, nextJob + 1);

    const steps = job
      .split('\n')
      .filter((line) => /^\s+(- )?run: /.test(line))
      .map((line) => line.replace(/^\s+(- )?run: /, '').trim());
    const build = steps.indexOf('npm run build:electron');
    expect(build).toBeGreaterThanOrEqual(0);
    expect(steps[build + 1]).toBe('npm run check:startup-bundle');
  });
});
