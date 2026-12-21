// SPDX-License-Identifier: EUPL-1.2
/**
 * The server step of the host-config writer (Story 92.3, AD-30): place
 * PersonalFLOW's entry in one assistant config file.
 *
 * Reads the file through the guard (symlink and read-only refused), lets the
 * format module plan a minimal edit, writes atomically with a backup, then
 * re-reads once: an assistant that rewrote the file at the same moment drops
 * the entry, which is reported as `ENTRY_LOST_RESTART` and never retried.
 *
 * Content comes only from the caller (the 92.1 host table render); this
 * module builds no launch arguments and writes no consent state.
 */
import type { HostConfigEntry, HostConfigFormat } from '../assistantHostTable';
import { hasClaudeJsonEntry, planClaudeJsonEntry } from './claudeJsonEntry';
import { hasCodexTomlEntry, planCodexTomlEntry } from './codexTomlEntry';
import {
  readGuardedFile,
  writeFileAtomically,
  type HostConfigFs,
} from './configFile';
import type { EntryPlan } from './entryPlan';

/** Why a registration step failed. Codes only: the renderer words them. */
export type RegistrationFailureCode =
  | 'CONFIG_MALFORMED'
  | 'CONFIG_SYMLINK'
  | 'CONFIG_READ_ONLY'
  | 'CONFIG_UNSUPPORTED_LAYOUT'
  | 'WRITE_FAILED'
  | 'ENTRY_LOST_RESTART'
  | 'LAUNCH_REFUSED'
  | 'UNSUPPORTED_PLATFORM';

export interface StepFailure {
  status: 'failed';
  code: RegistrationFailureCode;
  retryable: boolean;
  /** The file concerned, when there is one. */
  path: string | null;
}

export type ServerStepResult =
  | { status: 'registered'; path: string; backup_path: string | null }
  | { status: 'up_to_date'; path: string }
  | { status: 'already_present'; path: string; existing_key: string }
  | StepFailure;

export interface PlaceHostEntryInput {
  format: HostConfigFormat;
  path: string;
  serverKey: string;
  entry: HostConfigEntry;
}

export interface WriterDeps {
  fs: HostConfigFs;
  now: () => Date;
}

interface FormatModule {
  plan(
    text: string | null,
    serverKey: string,
    entry: HostConfigEntry
  ): EntryPlan;
  has(text: string, serverKey: string, entry: HostConfigEntry): boolean;
}

/** A UTF-8 BOM (Windows editors), set aside and put back as it was. */
export const UTF8_BOM = '\uFEFF';

const FORMATS: Record<HostConfigFormat, FormatModule> = {
  'claude-json': { plan: planClaudeJsonEntry, has: hasClaudeJsonEntry },
  'codex-toml': { plan: planCodexTomlEntry, has: hasCodexTomlEntry },
};

function failed(
  code: RegistrationFailureCode,
  path: string | null
): StepFailure {
  const retryable =
    code !== 'LAUNCH_REFUSED' && code !== 'UNSUPPORTED_PLATFORM';
  return { status: 'failed', code, retryable, path };
}

/** The result a plan gives without writing, or `null` to write. */
function resultWithoutWrite(
  plan: EntryPlan,
  path: string
): ServerStepResult | null {
  switch (plan.kind) {
    case 'malformed':
      return failed('CONFIG_MALFORMED', path);
    case 'unsupported_layout':
      return failed('CONFIG_UNSUPPORTED_LAYOUT', path);
    case 'already_present':
      return {
        status: 'already_present',
        path,
        existing_key: plan.existing_key,
      };
    case 'unchanged':
      return { status: 'up_to_date', path };
    case 'edit':
      return null;
  }
}

/** Re-read once after the rename: is the entry still there? */
async function entrySurvived(
  input: PlaceHostEntryInput,
  format: FormatModule,
  fs: HostConfigFs
): Promise<boolean> {
  await fs.afterRename?.(input.path);
  try {
    const text = (await fs.readFile(input.path)).toString('utf8');
    const body = text.startsWith(UTF8_BOM) ? text.slice(1) : text;
    return format.has(body, input.serverKey, input.entry);
  } catch {
    return false;
  }
}

/**
 * The file as text, with a UTF-8 BOM (Windows editors) set aside to be put
 * back as it was. `null` for bytes that are not UTF-8: they would come back
 * as U+FFFD, so the file is refused, never rewritten.
 */
export function decodeConfig(
  bytes: Buffer
): { bom: string; text: string } | null {
  const decoded = bytes.toString('utf8');
  if (!Buffer.from(decoded, 'utf8').equals(bytes)) return null;
  const bom = decoded.startsWith(UTF8_BOM) ? UTF8_BOM : '';
  return { bom, text: decoded.slice(bom.length) };
}

/** A config file as read through the guard, ready for a format plan. */
export type ConfigTextRead =
  | {
      kind: 'ok';
      /** The bytes as read, or `null` when the file does not exist. */
      original: { bytes: Buffer; mode: number } | null;
      bom: string;
      /** The text without its BOM, or `null` when the file does not exist. */
      text: string | null;
    }
  | { kind: 'failed'; failure: StepFailure };

/**
 * Read one config file through the guard (symlink and read-only refused)
 * and decode it. A missing file reads as `text: null`.
 */
export async function readConfigText(
  path: string,
  deps: Pick<WriterDeps, 'fs'>
): Promise<ConfigTextRead> {
  const read = await readGuardedFile(path, deps.fs);
  if (read.kind === 'refused') {
    return { kind: 'failed', failure: failed(read.code, path) };
  }
  if (read.kind === 'missing') {
    return { kind: 'ok', original: null, bom: '', text: null };
  }
  const decoded = decodeConfig(read.bytes);
  if (!decoded) {
    return { kind: 'failed', failure: failed('CONFIG_MALFORMED', path) };
  }
  return { kind: 'ok', original: read, ...decoded };
}

/**
 * Plan, write and re-read on text already read by {@link readConfigText}:
 * the tail of {@link placeHostEntry}, shared with launch repair (Story
 * 92.9), which checks its own precondition on the same text first.
 */
export async function placeOnText(
  input: PlaceHostEntryInput,
  read: Extract<ConfigTextRead, { kind: 'ok' }>,
  deps: WriterDeps
): Promise<ServerStepResult> {
  const { path } = input;
  const format = FORMATS[input.format];
  const { original, bom, text } = read;

  const plan = format.plan(text, input.serverKey, input.entry);
  if (plan.kind !== 'edit') {
    return resultWithoutWrite(plan, path) ?? failed('WRITE_FAILED', path);
  }
  const bytes = Buffer.from(bom + plan.text, 'utf8');
  if (original?.bytes.equals(bytes)) return { status: 'up_to_date', path };

  const written = await writeFileAtomically(
    { path, bytes, original, backup: true, now: deps.now() },
    deps.fs
  );
  if (!written.ok) return failed(written.code, path);
  if (!(await entrySurvived(input, format, deps.fs))) {
    return failed('ENTRY_LOST_RESTART', path);
  }
  return { status: 'registered', path, backup_path: written.backup_path };
}

/** Place (add or replace) the `serverKey` entry in one config file. */
export async function placeHostEntry(
  input: PlaceHostEntryInput,
  deps: WriterDeps
): Promise<ServerStepResult> {
  const read = await readConfigText(input.path, deps);
  if (read.kind === 'failed') return read.failure;
  return placeOnText(input, read, deps);
}
