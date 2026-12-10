// SPDX-License-Identifier: EUPL-1.2
/**
 * Launch repair of one assistant's entry (Story 92.9, AD-30): rewrite
 * PersonalFLOW's own `servers.<serverKey>` entry when it no longer matches
 * the current render (an app update moved the app or changed its launch
 * arguments, or the command is gone).
 *
 * Unlike {@link placeHostEntry}, repair never adds anything. Its
 * precondition ("ours and present") is checked on the same text it edits:
 * the file is read once through the guard, classified with the format's
 * removal plan (which already tells `absent`, `not_ours`, `malformed` and
 * `unsupported_layout` apart, and answers `edit` only when
 * `servers.<serverKey>` launches the proxy), and only then handed to the
 * writer's placement tail (backup, atomic write, re-read).
 *
 * - No file, no entry, an empty file: `absent`. Nothing is created.
 * - A `<serverKey>` entry that does not launch the proxy, or a proxy entry
 *   under another key (`.mcpb`, plugin): `not_ours`, left byte for byte.
 * - A refused render (translocated or toolchain path) or a host without a
 *   location: `skipped`, before any fs call.
 *
 * Writes no consent state, places no skills, runs no CLI.
 */
import {
  findHostRow,
  renderHostConfigEntry,
  resolveHostConfigLocation,
  type HostConfigFormat,
  type HostTableHostId,
} from '../assistantHostTable';
import { planClaudeJsonRemoval } from './claudeJsonEntry';
import { planCodexTomlRemoval } from './codexTomlEntry';
import { nodeHostConfigFs } from './configFile';
import type { RemovalPlan } from './entryPlan';
import {
  placeOnText,
  readConfigText,
  type ServerStepResult,
  type StepFailure,
  type WriterDeps,
} from './hostConfigWriter';
import type { RegisterAssistantEnv } from './registerAssistant';

export type RepairStepResult =
  | { status: 'repaired'; path: string; backup_path: string | null }
  | { status: 'current' | 'absent' | 'not_ours'; path: string }
  /** No location on this platform, or the render was refused. */
  | { status: 'skipped' }
  | StepFailure;

const CLASSIFY: Record<
  HostConfigFormat,
  (text: string | null, serverKey: string) => RemovalPlan
> = {
  'claude-json': planClaudeJsonRemoval,
  'codex-toml': planCodexTomlRemoval,
};

function repairFailed(code: StepFailure['code'], path: string): StepFailure {
  return { status: 'failed', code, retryable: true, path };
}

/** The result of classifying the file, or `null` when the entry is ours. */
function classified(plan: RemovalPlan, path: string): RepairStepResult | null {
  switch (plan.kind) {
    case 'absent':
      return { status: 'absent', path };
    case 'not_ours':
      return { status: 'not_ours', path };
    case 'malformed':
      return repairFailed('CONFIG_MALFORMED', path);
    case 'unsupported_layout':
      return repairFailed('CONFIG_UNSUPPORTED_LAYOUT', path);
    case 'edit':
      return null;
  }
}

/** The placement tail's answer, worded as a repair result. */
function asRepair(placed: ServerStepResult, path: string): RepairStepResult {
  switch (placed.status) {
    case 'registered':
      return { status: 'repaired', path, backup_path: placed.backup_path };
    case 'up_to_date':
      return { status: 'current', path };
    case 'already_present':
      // Another key launches the proxy too: not ours to rewrite (DW-1150).
      return { status: 'not_ours', path };
    case 'failed':
      return placed;
  }
}

/** Rewrite PersonalFLOW's entry for one host when it is stale. */
export async function repairAssistantEntry(
  hostId: HostTableHostId,
  env: RegisterAssistantEnv
): Promise<RepairStepResult> {
  const deps: WriterDeps = {
    fs: env.fs ?? nodeHostConfigFs,
    now: env.now ?? (() => new Date()),
  };
  const row = findHostRow(hostId);
  const location = row
    ? resolveHostConfigLocation(row, {
        platform: env.platform,
        homeDir: env.homeDir,
        appDataDir: env.appDataDir,
      })
    : null;
  const render = location ? renderHostConfigEntry(hostId) : null;
  if (!location || !render?.ok) return { status: 'skipped' };
  const { path } = location;

  const read = await readConfigText(path, deps);
  if (read.kind === 'failed') return read.failure;
  const early = classified(
    CLASSIFY[render.format](read.text, render.serverKey),
    path
  );
  if (early) return early;

  const placed = await placeOnText(
    {
      format: render.format,
      path,
      serverKey: render.serverKey,
      entry: render.entry,
    },
    read,
    deps
  );
  return asRepair(placed, path);
}
