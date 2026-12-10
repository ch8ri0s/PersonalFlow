// SPDX-License-Identifier: EUPL-1.2
/**
 * A real `HostConfigFs` that records every path it mutates, so tests can
 * assert that nothing outside their `mkdtemp` roots was touched.
 */
import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  nodeHostConfigFs,
  type HostConfigFs,
} from '../../../../../src/electron/mcp/hostConfig/configFile';

export interface RecordingFs extends HostConfigFs {
  mutated: string[];
}

export function recordingFs(
  overrides: Partial<HostConfigFs> = {}
): RecordingFs {
  const mutated: string[] = [];
  const base = { ...nodeHostConfigFs, ...overrides };
  return {
    ...base,
    mutated,
    writeFileExclusive: (path, data, mode) => {
      mutated.push(path);
      return base.writeFileExclusive(path, data, mode);
    },
    chmod: (path, mode) => {
      mutated.push(path);
      return base.chmod(path, mode);
    },
    rename: (from, to) => {
      mutated.push(from, to);
      return base.rename(from, to);
    },
    mkdir: (path) => {
      mutated.push(path);
      return base.mkdir(path);
    },
    unlink: (path) => {
      mutated.push(path);
      return base.unlink(path);
    },
    rmdir: (path) => {
      mutated.push(path);
      return base.rmdir(path);
    },
  };
}

/** A fresh temp directory, resolved (macOS `/var` is a symlink). */
export async function tempDir(prefix: string): Promise<string> {
  return realpath(await mkdtemp(join(tmpdir(), `pf-923-${prefix}-`)));
}

/** A clock that advances one millisecond per call. */
export function steppingClock(
  start = Date.UTC(2026, 11, 8, 12, 0, 0, 0)
): () => Date {
  let tick = 0;
  return () => new Date(start + tick++);
}
