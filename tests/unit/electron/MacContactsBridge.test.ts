import { vi } from 'vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as childProc from 'child_process';

vi.mock('child_process');

// Lazy import after mocks
import { MacContactsBridge } from '../../../src/electron/services/MacContactsBridge';

function createMockProcess() {
  const events: Record<string, Function[]> = {};
  const stdoutHandlers: Function[] = [];
  const stderrHandlers: Function[] = [];
  return {
    on: (event: string, cb: any) => { (events[event] ||= []).push(cb); },
    kill: vi.fn(),
    stdout: { on: (_: string, cb: any) => stdoutHandlers.push(cb) },
    stderr: { on: (_: string, cb: any) => stderrHandlers.push(cb) },
    stdin: { write: vi.fn((data: string) => {
      // Parse request and emit a canned response
      try {
        const msg = JSON.parse(data.trim());
        const respond = (payload: any) => {
          const line = JSON.stringify({ id: msg.id, success: true, data: payload }) + '\n';
          stdoutHandlers.forEach(h => h(Buffer.from(line)));
        };
        if (msg.method === 'status') respond({ authorized: true, connected: true });
        else if (msg.method === 'list') respond([]);
        else if (msg.method === 'getById') respond(null);
        else respond({});
      } catch {}
    }) },
  } as any;
}

describe('MacContactsBridge', () => {
  const originalPlatform = process.platform;

  beforeEach(() => {
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    (childProc.spawn as any) = vi.fn(() => createMockProcess());
  });

  afterEach(() => {
    vi.resetAllMocks();
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });

  it('enables and reports authorized status on macOS', async () => {
    const bridge = MacContactsBridge.getInstance();
    const status = await bridge.enable();
    expect(status.supported).toBe(true);
    const s2 = await bridge.getStatus();
    expect(s2.authorized).toBe(true);
  });

  it('lists contacts (empty from mock)', async () => {
    const bridge = MacContactsBridge.getInstance();
    await bridge.enable();
    const list = await bridge.list();
    expect(Array.isArray(list)).toBe(true);
  });
});
