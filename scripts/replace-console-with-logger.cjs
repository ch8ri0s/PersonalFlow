#!/usr/bin/env node
/*
 * Batch replace console.* with logger.* in TS/TSX under src/
 * - Inserts appropriate import { logger } from '<relative path>/utils/logger'
 * - Excludes tests, agents, debug, public
 */

const fs = require('fs');
const path = require('path');

/** Recursively walk a directory and collect files */
function walkDir(dir, results) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // Exclusions
      if (
        /(^|\/)__tests__(\/|$)/.test(full) ||
        /(^|\/)tests(\/|$)/.test(full) ||
        /(^|\/)debug(\/|$)/.test(full) ||
        /(^|\/)public(\/|$)/.test(full) ||
        /(^|\/)services\/agents(\/|$)/.test(full)
      ) {
        continue;
      }
      walkDir(full, results);
    } else if (entry.isFile()) {
      if (full.endsWith('.ts') || full.endsWith('.tsx')) {
        // Exclude test/spec files
        if (/\.(test|spec)\.(ts|tsx)$/.test(full)) continue;
        results.push(full);
      }
    }
  }
  return results;
}

function hasConsole(source) {
  return /\bconsole\.(log|info|warn|error|debug)\(/.test(source);
}

function hasLoggerImport(source) {
  return /import\s+\{?\s*logger\s*\}?\s+from\s+['"][^'"]*logger[^'"]*['"]/.test(source);
}

function computeImportPath(filePath) {
  const rendererPrefix = path.join('src', 'renderer', 'src') + path.sep;
  const target = filePath.includes(rendererPrefix)
    ? path.join('src', 'renderer', 'src', 'utils', 'logger.ts')
    : path.join('src', 'utils', 'logger.ts');
  let rel = path.relative(path.dirname(filePath), target).replace(/\\/g, '/');
  if (rel.endsWith('.ts')) rel = rel.slice(0, -3);
  if (!rel.startsWith('.')) rel = './' + rel;
  return rel;
}

function insertLoggerImport(source, importPath) {
  const importLine = `import { logger } from '${importPath}';\n`;
  const importBlock = source.match(/^(?:import[^\n]*\n)+/m);
  if (importBlock) {
    const start = importBlock.index || 0;
    const end = start + importBlock[0].length;
    return source.slice(0, end) + importLine + source.slice(end);
  }
  return importLine + source;
}

function replaceConsole(source) {
  return source
    .replace(/\bconsole\.log\(/g, 'logger.info(')
    .replace(/\bconsole\.info\(/g, 'logger.info(')
    .replace(/\bconsole\.warn\(/g, 'logger.warn(')
    .replace(/\bconsole\.error\(/g, 'logger.error(')
    .replace(/\bconsole\.debug\(/g, 'logger.debug(');
}

function processFile(filePath) {
  const original = fs.readFileSync(filePath, 'utf8');
  if (!hasConsole(original)) return { filePath, changed: false };

  let source = replaceConsole(original);
  if (!hasLoggerImport(source)) {
    const importPath = computeImportPath(filePath);
    source = insertLoggerImport(source, importPath);
  }

  if (source !== original) {
    fs.writeFileSync(filePath, source, 'utf8');
    return { filePath, changed: true };
  }
  return { filePath, changed: false };
}

function main() {
  const root = path.join(process.cwd(), 'src');
  if (!fs.existsSync(root)) {
    console.error('src directory not found');
    process.exit(1);
  }
  const files = walkDir(root, []);
  const candidates = files.filter((f) => /\bconsole\.(log|info|warn|error|debug)\(/.test(fs.readFileSync(f, 'utf8')));
  let updated = 0;
  for (const f of candidates) {
    const res = processFile(f);
    if (res.changed) updated++;
  }
  console.log(JSON.stringify({ totalFiles: files.length, consoleFiles: candidates.length, updated }));
}

main();
