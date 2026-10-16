#!/usr/bin/env node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Sprint-status consistency check.
 *
 * Compares `development_status` in
 * _bmad-output/implementation-artifacts/sprint-status.yaml with the story
 * artifacts in the same directory and reports four kinds of problem:
 *
 *   status-mismatch       tracker status != the story file's own Status line
 *   missing-story-file    a story past `backlog` has no story or spec file
 *                         (the tracker's own definitions: ready-for-dev means
 *                         "story file created")
 *   untracked-story-file  a story or spec file whose key the tracker lacks
 *   slug-variant          a file and a key share an N-M id but not the slug
 *
 * A story's artifact is `<key>.md`, or `spec-<key>.md` (bmad-build/dev-auto
 * specs) when no story file exists. `*-REVIEW.md` files are review notes.
 *
 * Deliberate divergences live in scripts/sprint-status-exceptions.json, each
 * with a reason. An exception that no longer matches a problem is STALE and
 * fails the check too, so the list cannot rot.
 *
 * The tracker is hand-maintained (BMAD's generator drops orphans and renames
 * keys), so this script only reads it — fix problems with surgical edits.
 *
 * Usage: node scripts/check-sprint-status.cjs   (exit 0 = clean, 1 = problems)
 */
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_DIR = path.join(
  __dirname,
  '..',
  '_bmad-output',
  'implementation-artifacts'
);
const DEFAULT_EXCEPTIONS = path.join(
  __dirname,
  'sprint-status-exceptions.json'
);

// Spelling variants that mean the same tracker state.
const ALIASES = {
  complete: 'done',
  'ready-for-review': 'review',
  'in-review': 'review',
};

/** Parse the flat `development_status:` map line by line (keeps line numbers). */
function parseDevelopmentStatus(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) =>
    /^development_status:\s*(#.*)?$/.test(l)
  );
  if (start === -1)
    throw new Error('sprint-status: no development_status block found');
  const map = new Map();
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\S/.test(line)) break; // next top-level key
    const m = /^\s+([\w.-]+):\s*([^\s#]+)/.exec(line);
    if (m) map.set(m[1], { status: m[2], line: i + 1 });
  }
  return map;
}

/** Reduce a raw status value to tracker vocabulary. */
function normalizeStatus(raw) {
  const value = raw
    .replaceAll(/<!--.*?-->/g, '')
    .replace(/\s#.*$/, '') // YAML trailing comment in frontmatter
    .replaceAll('*', '')
    .replaceAll(/['"]/g, '')
    .split(/\s[—(-]\s?|\s\(/)[0]
    .trim()
    .toLowerCase();
  return ALIASES[value] || value;
}

/**
 * Raw value after a top-level YAML `<key>:` on a single line, or null when the
 * line holds another key or no value (no regex — Sonar S8786).
 */
function yamlFieldValue(line, key) {
  const prefix = `${key}:`;
  if (!line.startsWith(prefix)) return null;
  const value = line.slice(prefix.length).trimStart().replaceAll('\r', '');
  return value.length > 0 ? value : null;
}

/** A `---` fence line; a CRLF file's lines keep their trailing `\r`. */
function isFence(line) {
  return line === '---' || line === '---\r';
}

/**
 * Where the YAML frontmatter sits: lines `[start, end)`, the body from
 * `bodyStart`. It opens on line 1, or on line 3 after a `#` title line.
 * Null when the text has none. CRLF-tolerant: lines split on `\n` keep a
 * trailing `\r`, which must not hide the fences.
 */
function frontmatterRange(lines) {
  let open;
  if (isFence(lines[0])) open = 0;
  else if (isFence(lines[2]) && lines[0].startsWith('#')) open = 2;
  else return null;
  const close = lines.findIndex((line, i) => i > open && isFence(line));
  return { start: open + 1, end: close, bodyStart: close + 1 };
}

/** Raw value of the last `key:` line in `lines[range]`, or null. */
function lastFieldValue(lines, range, key) {
  let found = null;
  for (const l of lines.slice(range.start, range.end)) {
    const value = yamlFieldValue(l, key);
    if (value !== null) found = value;
  }
  return found;
}

/**
 * Raw value of a top-level frontmatter field (the last one wins), or null.
 * Quotes and trailing `# comments` are kept: `''` comes back as `''`.
 */
function readFrontmatterField(text, key) {
  const lines = text.split('\n');
  const range = frontmatterRange(lines);
  return range === null ? null : lastFieldValue(lines, range, key);
}

/**
 * Value after a markdown `Status:` / `**Status:**` header line.
 * Asterisks are stripped first; the colon after Status is optional.
 */
function markdownStatusValue(line) {
  const header = line.replaceAll('*', '').replaceAll('\r', '');
  if (!header.toLowerCase().startsWith('status')) return null;
  let rest = header.slice('status'.length);
  if (rest.startsWith(':')) rest = rest.slice(1);
  rest = rest.trimStart();
  return rest.length > 0 ? rest : null;
}

/**
 * The story's declared status: the first `Status:` / `**Status:**` line in the
 * header (before the first `## ` section), else the frontmatter `status:`.
 */
function extractStatus(text) {
  const lines = text.split('\n');
  const range = frontmatterRange(lines);
  const frontmatter =
    range === null ? null : lastFieldValue(lines, range, 'status');
  for (let i = range === null ? 0 : range.bodyStart; i < lines.length; i++) {
    if (lines[i].startsWith('## ')) break;
    const value = markdownStatusValue(lines[i]);
    if (value !== null) return normalizeStatus(value);
  }
  return frontmatter === null ? null : normalizeStatus(frontmatter);
}

const STORY_FILE = /^(\d+-\d+[a-z]*-.+)\.md$/;
const SPEC_FILE = /^spec-(\d+-\d+[a-z]*-.+)\.md$/;

/**
 * Every story and spec file in `dir` with its declared status and
 * `kind: 'story' | 'spec'` — story files first, each kind in name order.
 * `*-REVIEW.md` review notes are skipped.
 */
function listStoryArtifacts(dir) {
  const names = fs.readdirSync(dir).sort();
  const list = [];
  for (const [kind, pattern] of [
    ['story', STORY_FILE],
    ['spec', SPEC_FILE],
  ]) {
    for (const name of names) {
      const m = pattern.exec(name);
      if (!m || name.endsWith('-REVIEW.md')) continue;
      const status = extractStatus(
        fs.readFileSync(path.join(dir, name), 'utf8')
      );
      list.push({ key: m[1], file: name, kind, status });
    }
  }
  return list;
}

/**
 * One artifact per key: the story file wins over a spec for the same key, so
 * that spec is never compared (check-epic-close.cjs covers it).
 */
function readStoryArtifacts(dir) {
  const byKey = new Map();
  for (const { key, file, status } of listStoryArtifacts(dir)) {
    if (!byKey.has(key)) byKey.set(key, { key, file, status });
  }
  return [...byKey.values()].sort((a, b) =>
    a.key.localeCompare(b.key, 'en', { numeric: true })
  );
}

const storyId = (key) => /^\d+-\d+[a-z]*/.exec(key)[0];
const isStoryKey = (key) => /^\d+-\d+/.test(key);

function findProblems(tracked, artifacts) {
  const problems = [];
  const byKey = new Map(artifacts.map((a) => [a.key, a]));
  const unmatchedFiles = artifacts.filter((a) => !tracked.has(a.key));
  const paired = new Set();

  for (const [key, { status }] of tracked) {
    if (!isStoryKey(key)) continue;
    const artifact = byKey.get(key);
    if (artifact) {
      if (artifact.status !== status) {
        problems.push({
          kind: 'status-mismatch',
          key,
          tracker: status,
          file: artifact.file,
          fileStatus: artifact.status,
        });
      }
      continue;
    }
    const variant = unmatchedFiles.find((a) => storyId(a.key) === storyId(key));
    if (variant) {
      paired.add(variant.key);
      problems.push({
        kind: 'slug-variant',
        key,
        file: variant.file,
        fileKey: variant.key,
      });
    } else if (status !== 'backlog') {
      problems.push({ kind: 'missing-story-file', key, tracker: status });
    }
  }
  for (const a of unmatchedFiles) {
    if (paired.has(a.key)) continue;
    problems.push({
      kind: 'untracked-story-file',
      key: a.key,
      file: a.file,
      fileStatus: a.status,
    });
  }
  return problems;
}

/**
 * Split problems into explained / unexplained. An exception names one `key`
 * or a `keys` group sharing one reason; every key must still match a problem.
 */
function applyExceptions(problems, exceptions) {
  const flat = [];
  for (const e of exceptions) {
    if (!e.reason || !String(e.reason).trim()) {
      throw new Error(
        `sprint-status exception ${e.kind}:${e.key || e.keys} has no reason`
      );
    }
    for (const key of e.keys || [e.key])
      flat.push({ kind: e.kind, key, reason: e.reason });
  }
  const id = (x) => `${x.kind}:${x.key}`;
  const reasons = new Map(flat.map((e) => [id(e), e.reason]));
  const problemIds = new Set(problems.map(id));
  return {
    unexplained: problems.filter((p) => !reasons.has(id(p))),
    explained: problems
      .filter((p) => reasons.has(id(p)))
      .map((p) => ({ ...p, reason: reasons.get(id(p)) })),
    stale: flat.filter((e) => !problemIds.has(id(e))),
  };
}

function runCheck({ dir = DEFAULT_DIR, exceptions } = {}) {
  const list =
    exceptions ||
    JSON.parse(fs.readFileSync(DEFAULT_EXCEPTIONS, 'utf8')).exceptions;
  const tracked = parseDevelopmentStatus(
    fs.readFileSync(path.join(dir, 'sprint-status.yaml'), 'utf8')
  );
  const result = applyExceptions(
    findProblems(tracked, readStoryArtifacts(dir)),
    list
  );
  const exitCode = result.unexplained.length || result.stale.length ? 1 : 0;
  return { ...result, exitCode };
}

function describe(p) {
  switch (p.kind) {
    case 'status-mismatch':
      return `${p.key}: tracker=${p.tracker}, ${p.file} says ${p.fileStatus ?? '(no status)'}`;
    case 'missing-story-file':
      return `${p.key}: tracker=${p.tracker}, no story or spec file`;
    case 'untracked-story-file':
      return `${p.file}: (${p.fileStatus ?? 'no status'}) has no tracker key`;
    default:
      return `${p.key}: tracker key vs file ${p.file}`;
  }
}

function main() {
  const { unexplained, explained, stale, exitCode } = runCheck();
  for (const p of unexplained) console.log(`  ✗ [${p.kind}] ${describe(p)}`);
  for (const e of stale)
    console.log(
      `  ✗ [stale-exception] ${e.kind}:${e.key} matches no current problem`
    );
  console.log(
    `\nsprint-status: ${unexplained.length} unexplained, ${stale.length} stale exception(s), ${explained.length} explained.`
  );
  if (exitCode === 0)
    console.log('✅ sprint-status.yaml is consistent with the story files.');
  process.exit(exitCode);
}

if (require.main === module) {
  main();
}

module.exports = {
  parseDevelopmentStatus,
  normalizeStatus,
  extractStatus,
  readFrontmatterField,
  listStoryArtifacts,
  readStoryArtifacts,
  findProblems,
  applyExceptions,
  describeProblem: describe,
  runCheck,
  storyId,
  isStoryKey,
  DEFAULT_DIR,
  DEFAULT_EXCEPTIONS,
};
