#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Startup-bundle gate — Story 86.8 (AR1).
 *
 * Classic mode must start without loading the graph engine. `React.lazy`
 * keeps the graph canvas and the graph rail out of the entry chunk only as
 * long as no static import (a barrel re-export, a shared helper) drags
 * `sigma`, `graphology` or `components/RelationshipGraph` back in. This
 * check proves it on a real renderer build.
 *
 * Inputs (both written by `electron-vite build`, see electron.vite.config.js):
 *   <outDir>/.vite/manifest.json      — Vite's build manifest (entry chunks)
 *   <outDir>/.vite/chunk-modules.json — chunk → module-id map
 *                              (scripts/chunk-module-map-plugin.mjs)
 *
 * It walks the STATIC import closure of every entry chunk — dynamic imports
 * are not followed, they are what keeps graph code lazy — and fails when that
 * closure contains the `vendor-graph` manual chunk or any module under
 * `node_modules/sigma`, `node_modules/@react-sigma`, `node_modules/graphology`
 * (and its `graphology-*` family) or `components/RelationshipGraph`.
 *
 * Positive control: it also fails unless the entries' full closure (static
 * and dynamic) holds a `vendor-graph` chunk and a module matching those
 * patterns — so a drifted module-id format or a renamed manual chunk cannot
 * make every chunk look clean.
 *
 * Usage:
 *   npm run check:startup-bundle
 *   node scripts/check-startup-bundle.cjs [--dir <renderer outDir> | --dir=<renderer outDir>]
 *   (default outDir: dist)
 *
 * Exit 0 = the startup closure is free of graph code; exit 1 = graph code is
 * statically reachable, the positive control found no graph code at all, the
 * build outputs are missing or malformed, or the arguments are invalid.
 */
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_OUT_DIR = 'dist';
const MANIFEST_FILE = '.vite/manifest.json';
const CHUNK_MAP_FILE = '.vite/chunk-modules.json';

/** The `vendor-graph` manual chunk (`assets/vendor-graph-<hash>.js`). */
const GRAPH_CHUNK_RE = /(?:^|\/)vendor-graph(?:-[^/]*)?\.js$/;

/** Module ids that are graph code wherever the package is resolved from. */
const GRAPH_MODULE_RES = [
  /(?:^|\/)node_modules\/sigma\//,
  /(?:^|\/)node_modules\/@react-sigma\//,
  /(?:^|\/)node_modules\/graphology(?:-[^/]+)?\//,
  /(?:^|\/)components\/RelationshipGraph\//,
];

const isGraphChunk = (fileName) => GRAPH_CHUNK_RE.test(fileName);
const isGraphModule = (moduleId) =>
  GRAPH_MODULE_RES.some((re) => re.test(moduleId));

/**
 * Entry chunk files: the manifest's JS entries plus the map's `isEntry`
 * chunks (CSS entries in the manifest are not chunks).
 */
function entryFiles(manifest, chunkMap) {
  const entries = new Set();
  for (const item of Object.values(manifest)) {
    if (item?.isEntry === true && item.file?.endsWith('.js') === true) {
      entries.add(item.file);
    }
  }
  for (const chunk of chunkMap.chunks) {
    if (chunk.isEntry === true) entries.add(chunk.fileName);
  }
  return [...entries].sort((a, b) => a.localeCompare(b));
}

/** The static-import path from an entry to `fileName`, via parent links. */
function pathTo(fileName, parents) {
  const chain = [fileName];
  let current = parents.get(fileName);
  while (current !== undefined) {
    chain.unshift(current);
    current = parents.get(current);
  }
  return chain;
}

/**
 * Walk the static-import closure of every entry chunk.
 *
 * @param {{ manifest: Record<string, { file: string, isEntry?: boolean }>,
 *           chunkMap: { chunks: Array<{ fileName: string, isEntry: boolean,
 *             imports: string[], dynamicImports: string[],
 *             moduleIds: string[] }> } }} input
 * @returns {{ entries: string[],
 *             offenders: Array<{ chunk: string, via: string[],
 *               graphChunk: boolean, modules: string[] }>,
 *             unmapped: Array<{ chunk: string, via: string[] }> }}
 */
function findStartupGraphCode({ manifest, chunkMap }) {
  const byFile = new Map(chunkMap.chunks.map((c) => [c.fileName, c]));
  const entries = entryFiles(manifest, chunkMap);
  const parents = new Map();
  const visited = new Set(entries);
  const queue = [...entries];
  const offenders = [];
  const unmapped = [];

  while (queue.length > 0) {
    const fileName = queue.shift();
    const chunk = byFile.get(fileName);
    if (chunk === undefined) {
      // Fail closed: a chunk the map does not describe cannot be proven clean.
      unmapped.push({ chunk: fileName, via: pathTo(fileName, parents) });
      continue;
    }
    const modules = chunk.moduleIds.filter(isGraphModule);
    const graphChunk = isGraphChunk(fileName);
    if (graphChunk || modules.length > 0) {
      offenders.push({
        chunk: fileName,
        via: pathTo(fileName, parents),
        graphChunk,
        modules,
      });
    }
    for (const imported of chunk.imports) {
      if (visited.has(imported)) continue;
      visited.add(imported);
      parents.set(imported, fileName);
      queue.push(imported);
    }
  }

  return {
    entries,
    offenders,
    unmapped,
    lazyGraph: lazyGraphCode(entries, byFile),
  };
}

/**
 * Positive control: the first `vendor-graph` chunk and the first graph module
 * in the entries' full closure (static and dynamic imports), or `null`.
 */
function lazyGraphCode(entries, byFile) {
  const visited = new Set(entries);
  const queue = [...entries];
  let chunk = null;
  let moduleId = null;
  while (queue.length > 0) {
    const fileName = queue.shift();
    const mapped = byFile.get(fileName);
    if (mapped === undefined) continue;
    if (chunk === null && isGraphChunk(fileName)) chunk = fileName;
    moduleId ??= mapped.moduleIds.find(isGraphModule) ?? null;
    for (const imported of [...mapped.imports, ...mapped.dynamicImports]) {
      if (visited.has(imported)) continue;
      visited.add(imported);
      queue.push(imported);
    }
  }
  return { chunk, module: moduleId };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const isObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isStringArray = (value) =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** Why the parsed outputs do not have the expected shape, or `null`. */
function malformedReason(manifest, chunkMap) {
  if (!isObject(manifest)) return `${MANIFEST_FILE} is not a JSON object`;
  for (const [key, item] of Object.entries(manifest)) {
    if (!isObject(item) || typeof item.file !== 'string') {
      return `${MANIFEST_FILE} entry "${key}" has no "file" string`;
    }
  }
  if (!isObject(chunkMap) || !Array.isArray(chunkMap.chunks)) {
    return `${CHUNK_MAP_FILE} has no "chunks" array`;
  }
  for (const [index, chunk] of chunkMap.chunks.entries()) {
    if (!isObject(chunk) || typeof chunk.fileName !== 'string') {
      return `${CHUNK_MAP_FILE} chunk #${index} has no "fileName" string`;
    }
    if (typeof chunk.isEntry !== 'boolean') {
      return `${CHUNK_MAP_FILE} chunk ${chunk.fileName} has no boolean "isEntry"`;
    }
    for (const key of ['imports', 'dynamicImports', 'moduleIds']) {
      if (!isStringArray(chunk[key])) {
        return `${CHUNK_MAP_FILE} chunk ${chunk.fileName} has no "${key}" string array`;
      }
    }
  }
  return null;
}

/**
 * Read the build outputs from `outDir`.
 * @returns {{ manifest?: object, chunkMap?: object, error?: string }}
 */
function readBuildOutputs(outDir) {
  const manifestPath = path.join(outDir, MANIFEST_FILE);
  const chunkMapPath = path.join(outDir, CHUNK_MAP_FILE);
  const missing = [manifestPath, chunkMapPath].filter(
    (file) => !fs.existsSync(file)
  );
  if (missing.length > 0) {
    return {
      error: [
        `check:startup-bundle: renderer build outputs not found: ${missing.join(', ')}.`,
        'Build first (`npx electron-vite build` or `npm run build:electron`), then rerun `npm run check:startup-bundle`.',
      ].join('\n'),
    };
  }
  try {
    const manifest = readJson(manifestPath);
    const chunkMap = readJson(chunkMapPath);
    const reason = malformedReason(manifest, chunkMap);
    if (reason !== null) throw new Error(reason);
    return { manifest, chunkMap };
  } catch (err) {
    return {
      error: `check:startup-bundle: cannot read the build outputs in ${outDir} — malformed outputs (${err.message}). Build first, then rerun.`,
    };
  }
}

function formatFailure({ offenders, unmapped }) {
  const lines = [
    'check:startup-bundle: FAIL — graph code is statically reachable from the startup entry chunk.',
  ];
  for (const { chunk, via, graphChunk, modules } of offenders) {
    lines.push(
      '',
      `  chunk ${chunk}${graphChunk ? ' (the vendor-graph chunk)' : ''}`,
      `    reached via: ${via.join(' -> ')}`
    );
    for (const moduleId of modules) lines.push(`    module ${moduleId}`);
  }
  for (const { chunk, via } of unmapped) {
    lines.push(
      '',
      `  chunk ${chunk} is not in ${CHUNK_MAP_FILE}, so it cannot be checked`,
      `    reached via: ${via.join(' -> ')}`
    );
  }
  lines.push(
    '',
    'Graph code (sigma, graphology, components/RelationshipGraph) must load only through React.lazy / import().',
    'Find the static import that pulls it in — often a barrel re-export or a shared helper — and import the',
    'non-graph module directly, or move the graph piece behind the lazy boundary.'
  );
  return lines.join('\n');
}

/**
 * Run the check against a renderer outDir.
 * @returns {0 | 1} the process exit code
 */
function runCheck({
  outDir = DEFAULT_OUT_DIR,
  log = console.log,
  error = console.error,
} = {}) {
  const outputs = readBuildOutputs(outDir);
  if (outputs.error) {
    error(outputs.error);
    return 1;
  }
  const result = findStartupGraphCode(outputs);
  if (result.entries.length === 0) {
    error(
      `check:startup-bundle: no entry chunk in ${path.join(outDir, MANIFEST_FILE)} — the build looks incomplete. Build first, then rerun.`
    );
    return 1;
  }
  if (result.offenders.length > 0 || result.unmapped.length > 0) {
    error(formatFailure(result));
    return 1;
  }
  if (result.lazyGraph.chunk === null || result.lazyGraph.module === null) {
    const chunkLine =
      result.lazyGraph.chunk === null
        ? 'no vendor-graph chunk'
        : `vendor-graph chunk ${result.lazyGraph.chunk}`;
    const moduleLine =
      result.lazyGraph.module === null
        ? 'no module matching the graph patterns'
        : `graph module ${result.lazyGraph.module}`;
    error(
      [
        'check:startup-bundle: FAIL — positive control: the build reachable from the entry has',
        `  ${chunkLine}`,
        `  ${moduleLine}`,
        'so the check cannot tell clean from broken. Has the module-id format in',
        `${CHUNK_MAP_FILE} or the vendor-graph manualChunks name changed?`,
      ].join('\n')
    );
    return 1;
  }
  log(
    [
      `check:startup-bundle: OK — the static closure of ${result.entries.join(', ')} is free of graph code.`,
      `  positive control: ${result.lazyGraph.chunk} and ${result.lazyGraph.module} load only through dynamic imports.`,
    ].join('\n')
  );
  return 0;
}

const USAGE =
  'Usage: node scripts/check-startup-bundle.cjs [--dir <renderer outDir> | --dir=<renderer outDir>]';

/**
 * Parse CLI arguments (without the node and script paths).
 * @returns {{ outDir: string } | { error: string }}
 */
function parseArgs(argv) {
  const args = [...argv];
  let outDir = DEFAULT_OUT_DIR;
  while (args.length > 0) {
    const arg = args.shift();
    let value;
    if (arg === '--dir') {
      value = args.shift();
    } else if (arg.startsWith('--dir=')) {
      value = arg.slice('--dir='.length);
    } else {
      return { error: `unknown argument "${arg}"` };
    }
    if (value === undefined || value === '' || value.startsWith('--')) {
      return { error: '--dir needs a path' };
    }
    outDir = value;
  }
  return { outDir };
}

module.exports = {
  findStartupGraphCode,
  runCheck,
  parseArgs,
  isGraphChunk,
  isGraphModule,
  MANIFEST_FILE,
  CHUNK_MAP_FILE,
};

if (require.main === module) {
  const parsed = parseArgs(process.argv.slice(2));
  if ('error' in parsed) {
    console.error(`check:startup-bundle: ${parsed.error}. ${USAGE}`);
    process.exit(1);
  }
  process.exit(runCheck({ outDir: parsed.outDir }));
}
