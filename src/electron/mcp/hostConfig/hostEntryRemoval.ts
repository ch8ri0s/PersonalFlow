// SPDX-License-Identifier: EUPL-1.2
/**
 * The server step of revoking one assistant (Story 92.8, AD-30): remove
 * PersonalFLOW's entry from one assistant config file.
 *
 * Mirrors {@link placeHostEntry}: the guarded read (symlink and read-only
 * refused), a minimal edit planned by the format module, the atomic write
 * with a backup, then one re-read: an assistant that rewrote the file at the
 * same moment and put the entry back is reported as `ENTRY_LOST_RESTART`,
 * never retried.
 *
 * Only `servers.<serverKey>` launching the proxy is removed. A proxy entry
 * under another key (a `.mcpb`, a plugin, a hand-placed copy), a
 * `<serverKey>` entry that does not launch the proxy, and a layout a line
 * edit cannot change are reported as `manual`, with the path, and left
 * byte for byte. A missing file or entry is `absent`.
 */
import type { HostConfigFormat } from '../assistantHostTable';
import {
  hasClaudeJsonProxyEntry,
  planClaudeJsonRemoval,
} from './claudeJsonEntry';
import { hasCodexTomlProxyEntry, planCodexTomlRemoval } from './codexTomlEntry';
import {
  readGuardedFile,
  writeFileAtomically,
  type HostConfigFs,
} from './configFile';
import type { RemovalPlan } from './entryPlan';
import {
  UTF8_BOM,
  decodeConfig,
  type RegistrationFailureCode,
  type StepFailure,
  type WriterDeps,
} from './hostConfigWriter';

/** Why a step was left for the user to do by hand. */
export type RemovalManualReason =
  /** Another key launches the proxy (`existing_key`). */
  | 'other_key'
  /** `<serverKey>` exists but does not launch the proxy. */
  | 'not_ours'
  /** A layout a minimal edit cannot change safely. */
  | 'unsupported_layout'
  /** The host has no host-table row (or no location on this platform). */
  | 'no_row';

export type ServerRemovalResult =
  | {
      status: 'removed';
      path: string;
      backup_path: string | null;
      /** Another key also launches the proxy: remove it by hand. */
      other_key?: string;
    }
  | { status: 'absent'; path: string }
  | {
      status: 'manual';
      reason: RemovalManualReason;
      path: string | null;
      existing_key?: string;
    }
  | StepFailure;

export interface RemoveHostEntryInput {
  format: HostConfigFormat;
  path: string;
  serverKey: string;
}

interface RemovalFormat {
  plan(text: string | null, serverKey: string): RemovalPlan;
  has(text: string, serverKey: string): boolean;
}

const FORMATS: Record<HostConfigFormat, RemovalFormat> = {
  'claude-json': {
    plan: planClaudeJsonRemoval,
    has: hasClaudeJsonProxyEntry,
  },
  'codex-toml': { plan: planCodexTomlRemoval, has: hasCodexTomlProxyEntry },
};

/** A removal failure: always retryable (the grant stays revoked). */
export function removalFailed(
  code: RegistrationFailureCode,
  path: string | null
): StepFailure {
  return { status: 'failed', code, retryable: true, path };
}

/** The result of a plan that writes nothing. */
function resultWithoutWrite(
  plan: Exclude<RemovalPlan, { kind: 'edit' }>,
  path: string
): ServerRemovalResult {
  switch (plan.kind) {
    case 'absent':
      return { status: 'absent', path };
    case 'malformed':
      return removalFailed('CONFIG_MALFORMED', path);
    case 'unsupported_layout':
      return { status: 'manual', reason: 'unsupported_layout', path };
    case 'not_ours':
      return plan.existing_key
        ? {
            status: 'manual',
            reason: 'other_key',
            path,
            existing_key: plan.existing_key,
          }
        : { status: 'manual', reason: 'not_ours', path };
  }
}

/** Re-read once after the rename: did the entry come back? */
async function entryCameBack(
  input: RemoveHostEntryInput,
  format: RemovalFormat,
  fs: HostConfigFs
): Promise<boolean> {
  await fs.afterRename?.(input.path);
  try {
    const text = (await fs.readFile(input.path)).toString('utf8');
    const body = text.startsWith(UTF8_BOM) ? text.slice(1) : text;
    return format.has(body, input.serverKey);
  } catch {
    // Gone or unreadable: the entry is not there.
    return false;
  }
}

/** Remove PersonalFLOW's `serverKey` entry from one config file. */
export async function removeHostEntry(
  input: RemoveHostEntryInput,
  deps: WriterDeps
): Promise<ServerRemovalResult> {
  const { path } = input;
  const format = FORMATS[input.format];

  const read = await readGuardedFile(path, deps.fs);
  if (read.kind === 'missing') return { status: 'absent', path };
  if (read.kind === 'refused') return removalFailed(read.code, path);
  const decoded = decodeConfig(read.bytes);
  if (!decoded) return removalFailed('CONFIG_MALFORMED', path);

  const plan = format.plan(decoded.text, input.serverKey);
  if (plan.kind !== 'edit') return resultWithoutWrite(plan, path);

  const written = await writeFileAtomically(
    {
      path,
      bytes: Buffer.from(decoded.bom + plan.text, 'utf8'),
      original: read,
      backup: true,
      now: deps.now(),
    },
    deps.fs
  );
  if (!written.ok) return removalFailed(written.code, path);
  if (await entryCameBack(input, format, deps.fs)) {
    return removalFailed('ENTRY_LOST_RESTART', path);
  }
  return {
    status: 'removed',
    path,
    backup_path: written.backup_path,
    ...(plan.other_key ? { other_key: plan.other_key } : {}),
  };
}
