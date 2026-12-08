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
 */
import { dirname, join } from 'node:path';
import {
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
function safeSegments(path: string): string[] | null {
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
async function guardFolders(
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
