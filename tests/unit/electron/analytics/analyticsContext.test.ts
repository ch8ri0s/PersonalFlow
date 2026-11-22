// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApp = vi.hoisted(() => ({
  getVersion: vi.fn(() => '2.0.4'),
  isPackaged: true,
}));

vi.mock('electron', () => ({ app: mockApp }));

import { buildAnalyticsContext } from '../../../../src/electron/analytics/analyticsContext';

describe('buildAnalyticsContext', () => {
  beforeEach(() => {
    mockApp.isPackaged = true;
  });

  it('reports app version, OS, Electron version and production for packaged builds', () => {
    const ctx = buildAnalyticsContext();

    expect(ctx.$app_version).toBe('2.0.4');
    expect(ctx.environment).toBe('production');
    expect(ctx.electron_version).toBe(process.versions.electron ?? 'unknown');
    const expectedOs =
      { darwin: 'Mac OS X', win32: 'Windows', linux: 'Linux' }[
        process.platform as string
      ] ?? process.platform;
    expect(ctx.$os).toBe(expectedOs);
  });

  it('tags unpackaged runs as development so they never pollute production stats', () => {
    mockApp.isPackaged = false;

    expect(buildAnalyticsContext().environment).toBe('development');
  });

  it('contains only the disclosed app_info keys', () => {
    expect(Object.keys(buildAnalyticsContext()).sort()).toEqual([
      '$app_version',
      '$os',
      'electron_version',
      'environment',
    ]);
  });
});
