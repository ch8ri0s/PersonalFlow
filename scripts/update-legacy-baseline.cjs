#!/usr/bin/env node
/*
  Recomputes .legacy-baseline.json for current repository state.
*/
const { execSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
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

function main() {
  const pattern = MARKERS.join('|');
  let out;
  try {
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
    out = execSync(`rg -n --no-heading -i -S -e "${pattern}" ${globs}`, { encoding: 'utf8' }).trim();
  } catch {
    out = '';
  }
  const lines = out ? out.split('\n') : [];
  const baseline = {};
  for (const line of lines) {
    const [file, lineNo, ...rest] = line.split(':');
    if (!file || !lineNo) continue;
    const text = rest.join(':');
    (baseline[file] ||= []).push({ line: Number(lineNo), text });
  }
  const target = join(process.cwd(), '.legacy-baseline.json');
  writeFileSync(target, JSON.stringify(baseline, null, 2));
  console.log(`Baseline updated at ${target}`);
}

main();


