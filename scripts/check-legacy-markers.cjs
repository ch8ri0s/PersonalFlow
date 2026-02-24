#!/usr/bin/env node
/*
  Fails CI when new legacy markers are introduced beyond the committed baseline.
  Markers: legacy|deprecated|original|old implementation|refactor later|remove this|TODO|FIXME|TBD|XXX|HACK|TEMP|PLACEHOLDER
*/
const { execSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const MARKERS = [
  'legacy',
  'deprecated',
  'original',
  'old implementation',
  'refactor later',
  'remove this',
  'TODO',
  'FIXME',
  'TBD',
  'XXX',
  'HACK',
  'TEMP',
  'PLACEHOLDER',
];

function rg(pattern) {
  const globs = [
    "--glob '*.ts'",
    "--glob '*.tsx'",
    "--glob '*.js'",
    "--glob '*.jsx'",
    "--glob '*.cjs'",
    "--glob '*.mjs'",
    "--glob '*.json'",
    "--glob '*.md'",
    "--glob '!**/node_modules/**'",
    "--glob '!dist/**'",
    "--glob '!release/**'",
    "--glob '!**/*.png'",
    "--glob '!**/*.jpg'",
    "--glob '!**/*.jpeg'",
    "--glob '!**/*.gif'",
    "--glob '!**/*.svg'",
    "--glob '!**/*.webp'",
    "--glob '!**/*.ico'",
    "--glob '!**/*.pdf'",
    "--glob '!**/*.zip'",
    "--glob '!**/*.gz'",
    "--glob '!**/*.mp4'",
  ].join(' ');
  const cmd = `rg -n --no-heading -i -S -e "${pattern}" ${globs}`;
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    return '';
  }
}

function main() {
  const repoRoot = process.cwd();
  const baselinePath = join(repoRoot, '.legacy-baseline.json');
  let baseline;
  try {
    baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  } catch {
    baseline = {};
  }

  const pattern = MARKERS.join('|');
  const out = rg(pattern);
  const lines = out ? out.split('\n') : [];

  // current map of file -> matches
  const current = {};
  for (const line of lines) {
    const [file, lineNo, ...rest] = line.split(':');
    if (!file || !lineNo) continue;
    const text = rest.join(':');
    (current[file] ||= []).push({ line: Number(lineNo), text });
  }

  // Compare to baseline and compute new occurrences
  const newFindings = [];
  for (const [file, entries] of Object.entries(current)) {
    const baseEntries = baseline[file] || [];
    const key = (e) => `${e.line}:${e.text}`;
    const baseSet = new Set(baseEntries.map(key));
    for (const e of entries) {
      if (!baseSet.has(key(e))) newFindings.push({ file, ...e });
    }
  }

  if (newFindings.length > 0) {
    console.error('\nNew legacy markers introduced (fail):');
    for (const f of newFindings) {
      console.error(`${f.file}:${f.line}: ${f.text}`);
    }
    console.error('\nTo update baseline after removals, run: npm run legacy:baseline:update');
    process.exit(1);
  } else {
    console.log('No new legacy markers beyond baseline.');
  }
}

main();


