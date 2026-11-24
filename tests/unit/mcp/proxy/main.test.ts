// SPDX-License-Identifier: EUPL-1.2
/** The proxy entry (Story 70.5): runs `runProxy` and exits on its code. */
import { describe, it, expect, vi, afterEach } from 'vitest';

const runProxy = vi.hoisted(() => vi.fn());
vi.mock('../../../../src/mcp/stdioGuard.install', () => ({}));
vi.mock('../../../../src/mcp/proxy/proxyServer', () => ({ runProxy }));

describe('proxy main', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('exits with the code runProxy returns for an argument error', async () => {
    runProxy.mockReturnValue(1);
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation((() => undefined) as never);
    await import('../../../../src/mcp/proxy/main');
    expect(runProxy).toHaveBeenCalledWith(process.argv);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('keeps running while it serves', async () => {
    runProxy.mockReturnValue(null);
    const exit = vi
      .spyOn(process, 'exit')
      .mockImplementation((() => undefined) as never);
    await import('../../../../src/mcp/proxy/main');
    expect(exit).not.toHaveBeenCalled();
  });
});
