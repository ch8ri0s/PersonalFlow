// SPDX-License-Identifier: EUPL-1.2
/**
 * The skills step of the host-config writer (Story 92.3, AD-30).
 *
 * - Codex (and the ChatGPT desktop app): the skill folder's files are copied
 *   into `<home>/.agents/skills/<path>` through the same guarded, atomic
 *   write as the config (symlinks refused). No backup: a backup file would
 *   land inside the folder Codex scans, and the content is ours.
 * - Claude Desktop takes no skill silently: the Skill Pack ZIP is saved to
 *   the Downloads folder and the step reports `one_step_left` with its path,
 *   for the user to upload under Customize > Skills.
 *
 * The pack arrives as plain data (rendered by 92.2's `skillPack.ts` in the
 * glue), so this module builds no skill text.
 *
 * After an app update, {@link refreshCodexSkills} rewrites the pack files
 * that are still there (never adding one), so Codex reads the current skill.
 *
 * Story 92.8: {@link removeCodexSkills} deletes only the files the pack
 * lists, then removes each pack folder that is left empty (deepest first,
 * never recursive). Files the user added keep their folder. The Claude ZIP
 * in Downloads is never touched.
 */
import { dirname, join } from 'node:path';
import {
  errorCode,
  isPermissionError,
  readGuardedFile,
  writeFileAtomically,
  type HostConfigFs,
} from './configFile';
import type { StepFailure, WriterDeps } from './hostConfigWriter';

/** One file of the skill folder, `/`-separated path (92.2 `SkillPackFile`). */
export interface SkillFile {
  path: string;
  content: string;
}

export type SkillsStepResult =
  /** Codex: at least one skill file was written. `path` is the skills root. */
  | { status: 'installed'; path: string }
  /** Codex: every skill file was already current. */
  | { status: 'up_to_date'; path: string }
  /** Claude Desktop: the ZIP is saved; the user uploads it. */
  | { status: 'one_step_left'; path: string }
  /** Not attempted, because the server step failed. */
  | { status: 'skipped' }
  | StepFailure;

function failure(code: StepFailure['code'], path: string): StepFailure {
  return { status: 'failed', code, retryable: true, path };
}

/** Path segments of a pack path, or `null` when it could escape the root. */
export function safeSegments(path: string): string[] | null {
  const segments = path.split('/');
  const unsafe = segments.some(
    (part) =>
      part === '' || part === '.' || part === '..' || part.includes('\\')
  );
  return unsafe ? null : segments;
}

/**
 * Refuse a symlinked or non-folder `~/.agents`, skills root, or folder under
 * it. A missing folder is fine: the atomic write creates it.
 */
export async function guardFolders(
  root: string,
  segments: readonly string[],
  fs: HostConfigFs
): Promise<boolean> {
  const folders = [dirname(root), root];
  for (const segment of segments.slice(0, -1)) {
    folders.push(join(folders.at(-1) ?? root, segment));
  }
  for (const folder of folders) {
    try {
      const stats = await fs.lstat(folder);
      if (stats.isSymbolicLink() || !stats.isDirectory()) return false;
    } catch (error) {
      return (error as { code?: unknown }).code === 'ENOENT';
    }
  }
  return true;
}

/** Codex: copy the skill files under `skillsRoot`. */
export async function placeCodexSkills(
  input: { skillsRoot: string; files: readonly SkillFile[] },
  deps: WriterDeps
): Promise<SkillsStepResult> {
  let changed = false;
  for (const file of input.files) {
    const segments = safeSegments(file.path);
    if (!segments) return failure('WRITE_FAILED', input.skillsRoot);
    const target = join(input.skillsRoot, ...segments);
    if (!(await guardFolders(input.skillsRoot, segments, deps.fs))) {
      return failure('CONFIG_SYMLINK', target);
    }
    const outcome = await placeFile(
      target,
      Buffer.from(file.content, 'utf8'),
      deps
    );
    if (outcome.status === 'failed') return outcome;
    changed ||= outcome.changed;
  }
  return changed
    ? { status: 'installed', path: input.skillsRoot }
    : { status: 'up_to_date', path: input.skillsRoot };
}

export type SkillsRefreshResult =
  /** At least one pack file was rewritten. `path` is the skills root. */
  | { status: 'refreshed'; path: string }
  /** Every pack file there was already current. */
  | { status: 'current'; path: string }
  /** No pack file is there (never placed, or the user removed it). */
  | { status: 'absent'; path: string }
  /** A `SKILL.md` at the pack's path names another skill: left as is. */
  | { status: 'not_ours'; path: string }
  /** Not attempted: this host takes no skill files (Claude Desktop). */
  | { status: 'skipped' }
  | StepFailure;

/**
 * Whether `bytes` is a SKILL.md whose frontmatter is `name: <skillName>`.
 * The pack folder is named after its skill (`use-personalflow/SKILL.md`).
 */
export function namesSkill(bytes: Buffer, skillName: string): boolean {
  const text = bytes.toString('utf8');
  if (!text.startsWith('---\n')) return false;
  const end = text.indexOf('\n---', 4);
  if (end < 0) return false;
  return text
    .slice(4, end)
    .split('\n')
    .some((line) => line.trim() === `name: ${skillName}`);
}

/**
 * Whether the pack folder under `skillsRoot` is ours to refresh: its
 * `SKILL.md` is there and names the pack's skill (the folder's name). The
 * answer to give instead (`absent`, `not_ours` or a refusal), or null.
 * Without our SKILL.md nothing in the folder is ours to touch, so it runs
 * before any file is written.
 */
async function packRefusal(
  skillsRoot: string,
  files: readonly SkillFile[],
  deps: WriterDeps
): Promise<SkillsRefreshResult | null> {
  const skill = files.find((file) => file.path.endsWith('/SKILL.md'));
  const segments = skill ? safeSegments(skill.path) : null;
  if (!segments) return failure('WRITE_FAILED', skillsRoot);
  const target = join(skillsRoot, ...segments);
  if (!(await guardFolders(skillsRoot, segments, deps.fs))) {
    return failure('CONFIG_SYMLINK', target);
  }
  const read = await readGuardedFile(target, deps.fs);
  if (read.kind === 'missing') return { status: 'absent', path: skillsRoot };
  if (read.kind === 'refused') return failure(read.code, target);
  return namesSkill(read.bytes, segments[0])
    ? null
    : { status: 'not_ours', path: target };
}

/** What refreshing one pack file did, or the refresh's final answer. */
type FileRefresh = 'missing' | 'current' | 'written' | SkillsRefreshResult;

/** Refresh one pack file at `target`: rewrite it only when there. */
async function refreshPackFile(
  target: string,
  content: string,
  deps: WriterDeps
): Promise<FileRefresh> {
  const read = await readGuardedFile(target, deps.fs);
  if (read.kind === 'missing') return 'missing';
  if (read.kind === 'refused') return failure(read.code, target);
  const bytes = Buffer.from(content, 'utf8');
  if (read.bytes.equals(bytes)) return 'current';
  const written = await writeFileAtomically(
    { path: target, bytes, original: read, backup: false, now: deps.now() },
    deps.fs
  );
  return written.ok ? 'written' : failure(written.code, target);
}

/**
 * Codex, at launch (after an app update): rewrite each pack file that is
 * already under `skillsRoot` and differs from `files`. Like the entry
 * repair, it never adds anything: a missing file or folder stays missing
 * (the user removed it). It first checks that the folder is ours (its
 * `SKILL.md` names the pack's skill); when it is not, nothing is written.
 */
export async function refreshCodexSkills(
  input: { skillsRoot: string; files: readonly SkillFile[] },
  deps: WriterDeps
): Promise<SkillsRefreshResult> {
  const refusal = await packRefusal(input.skillsRoot, input.files, deps);
  if (refusal) return refusal;
  const seen = new Set<FileRefresh>();
  for (const file of input.files) {
    const segments = safeSegments(file.path);
    if (!segments) return failure('WRITE_FAILED', input.skillsRoot);
    const target = join(input.skillsRoot, ...segments);
    if (!(await guardFolders(input.skillsRoot, segments, deps.fs))) {
      return failure('CONFIG_SYMLINK', target);
    }
    const outcome = await refreshPackFile(target, file.content, deps);
    if (typeof outcome !== 'string') return outcome;
    seen.add(outcome);
  }
  const path = input.skillsRoot;
  if (seen.has('written')) return { status: 'refreshed', path };
  return seen.has('current')
    ? { status: 'current', path }
    : { status: 'absent', path };
}

/** Claude Desktop: save the Skill Pack ZIP into `downloadsDir`. */
export async function saveClaudeSkillPack(
  input: { downloadsDir: string; fileName: string; zip: Buffer },
  deps: WriterDeps
): Promise<SkillsStepResult> {
  const target = join(input.downloadsDir, input.fileName);
  const outcome = await placeFile(target, input.zip, deps);
  if (outcome.status === 'failed') return outcome;
  return { status: 'one_step_left', path: target };
}

type PlaceOutcome = { status: 'ok'; changed: boolean } | StepFailure;

async function placeFile(
  target: string,
  bytes: Buffer,
  deps: WriterDeps
): Promise<PlaceOutcome> {
  const read = await readGuardedFile(target, deps.fs);
  if (read.kind === 'refused') return failure(read.code, target);
  const original = read.kind === 'present' ? read : null;
  if (original?.bytes.equals(bytes)) return { status: 'ok', changed: false };
  const written = await writeFileAtomically(
    { path: target, bytes, original, backup: false, now: deps.now() },
    deps.fs
  );
  if (!written.ok) return failure(written.code, target);
  return { status: 'ok', changed: true };
}

export type SkillsRemovalResult =
  /** Codex: at least one pack file was deleted. `path` is the skills root. */
  | { status: 'removed'; path: string }
  /** Codex: no pack file was there. */
  | { status: 'absent'; path: string }
  /** Claude Desktop: uploaded skills live in the app (Customize > Skills). */
  | { status: 'manual'; path: null }
  /** Not attempted (no host-table row). */
  | { status: 'skipped' }
  | StepFailure;

function fsFailure(error: unknown, path: string): StepFailure {
  return failure(
    isPermissionError(error) ? 'CONFIG_READ_ONLY' : 'WRITE_FAILED',
    path
  );
}

type UnlinkOutcome = 'deleted' | 'absent' | StepFailure;

/** Delete one pack file; a symlink or a non-file is refused. */
async function unlinkPackFile(
  target: string,
  fs: HostConfigFs
): Promise<UnlinkOutcome> {
  try {
    const stats = await fs.lstat(target);
    if (stats.isSymbolicLink()) return failure('CONFIG_SYMLINK', target);
    if (!stats.isFile()) return failure('WRITE_FAILED', target);
    await fs.unlink(target);
    return 'deleted';
  } catch (error) {
    return errorCode(error) === 'ENOENT' ? 'absent' : fsFailure(error, target);
  }
}

/** Every pack folder under the root, deepest first (the root excluded). */
function packFolders(
  root: string,
  files: readonly (readonly string[])[]
): string[] {
  const folders = new Set<string>();
  for (const segments of files) {
    for (let depth = 1; depth < segments.length; depth++) {
      folders.add(join(root, ...segments.slice(0, depth)));
    }
  }
  return [...folders].sort((a, b) => b.length - a.length);
}

/** Remove a folder only when it is empty; a missing or kept one is fine. */
async function removeEmptyFolder(
  folder: string,
  fs: HostConfigFs
): Promise<StepFailure | null> {
  try {
    // A second run finds nothing: leave it without a single fs write.
    const stats = await fs.lstat(folder);
    if (stats.isSymbolicLink() || !stats.isDirectory()) return null;
    await fs.rmdir(folder);
    return null;
  } catch (error) {
    const code = errorCode(error);
    if (code === 'ENOENT' || code === 'ENOTEMPTY' || code === 'EEXIST') {
      return null;
    }
    return fsFailure(error, folder);
  }
}

/** Codex: delete the pack's files under `skillsRoot`, then empty folders. */
export async function removeCodexSkills(
  input: { skillsRoot: string; files: readonly SkillFile[] },
  deps: WriterDeps
): Promise<SkillsRemovalResult> {
  const all: string[][] = [];
  for (const file of input.files) {
    const segments = safeSegments(file.path);
    if (!segments) return failure('WRITE_FAILED', input.skillsRoot);
    all.push(segments);
  }
  let deleted = false;
  for (const segments of all) {
    const target = join(input.skillsRoot, ...segments);
    if (!(await guardFolders(input.skillsRoot, segments, deps.fs))) {
      return failure('CONFIG_SYMLINK', target);
    }
    const outcome = await unlinkPackFile(target, deps.fs);
    if (typeof outcome !== 'string') return outcome;
    deleted ||= outcome === 'deleted';
  }
  for (const folder of packFolders(input.skillsRoot, all)) {
    const failed = await removeEmptyFolder(folder, deps.fs);
    if (failed) return failed;
  }
  return deleted
    ? { status: 'removed', path: input.skillsRoot }
    : { status: 'absent', path: input.skillsRoot };
}
