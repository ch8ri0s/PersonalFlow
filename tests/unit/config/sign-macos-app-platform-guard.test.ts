// SPDX-License-Identifier: EUPL-1.2
/**
 * scripts/sign-macos-app.cjs is electron-builder's `afterSign` hook, and
 * electron-builder emits `afterSign` for every platform it packs. Without a
 * platform guard the hook ran on the Windows leg against win-unpacked/ and
 * failed the build with "App bundle does not exist" (packaging dry run
 * 43474454047, 2026-11-13). These cases call the real hook with an
 * electron-builder-shaped context; the non-darwin cases never reach codesign.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require_ = createRequire(import.meta.url);
const sign = require_('../../../scripts/sign-macos-app.cjs') as (context: {
  appOutDir: string;
  electronPlatformName: string;
}) => Promise<void>;

const roots: string[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function emptyOutDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-sign-guard-'));
  roots.push(dir);
  return dir;
}

describe('sign-macos-app afterSign hook — platform guard', () => {
  it.each(['win32', 'linux'])(
    'is a no-op for %s packs (no .app bundle exists)',
    async (platform) => {
      vi.spyOn(console, 'log').mockImplementation(() => {});
      const appOutDir = emptyOutDir();

      await expect(
        sign({ appOutDir, electronPlatformName: platform })
      ).resolves.toBeUndefined();
    }
  );

  it('still runs for darwin packs, and fails loudly when the bundle is missing', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const appOutDir = emptyOutDir();

    await expect(
      sign({ appOutDir, electronPlatformName: 'darwin' })
    ).rejects.toThrow(/App bundle does not exist/);
  });
});
