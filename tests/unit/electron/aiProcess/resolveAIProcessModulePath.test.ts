// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from 'vitest';
import { resolveAIProcessModulePath } from '../../../../src/electron/aiProcess/resolveAIProcessModulePath';

describe('resolveAIProcessModulePath', () => {
  it('prefers a sibling aiProcess.js next to the main bundle', () => {
    const path = resolveAIProcessModulePath({
      dirname: '/app/dist-electron/main',
      cwd: '/repo',
      appPath: '/app',
      exists: (candidate) =>
        candidate === '/app/dist-electron/main/aiProcess.js',
    });
    expect(path).toBe('/app/dist-electron/main/aiProcess.js');
  });

  it('walks up from a rollup chunk directory', () => {
    const path = resolveAIProcessModulePath({
      dirname: '/app/dist-electron/main/chunks',
      cwd: '/repo',
      appPath: '/app',
      exists: (candidate) =>
        candidate === '/app/dist-electron/main/aiProcess.js',
    });
    expect(path).toBe('/app/dist-electron/main/aiProcess.js');
  });

  it('throws when the entry cannot be found', () => {
    expect(() =>
      resolveAIProcessModulePath({
        dirname: '/nowhere',
        cwd: '/nowhere',
        appPath: '/nowhere',
        exists: () => false,
      })
    ).toThrow(/aiProcess\.js/);
  });
});
