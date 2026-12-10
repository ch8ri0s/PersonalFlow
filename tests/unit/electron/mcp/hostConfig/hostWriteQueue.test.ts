// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.9 — the per-host write chain and the repair outcome store.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { runForHost } from '../../../../../src/electron/mcp/hostConfig/hostWriteQueue';
import {
  clearAssistantRepairOutcome,
  listAssistantRepairOutcomes,
  recordRemovalOutcome,
  resetAssistantRepairStore,
  setAssistantRepairOutcome,
} from '../../../../../src/electron/mcp/hostConfig/assistantRepairStore';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('runForHost', () => {
  it('runs steps for one host one after the other, in order', async () => {
    const order: string[] = [];
    const gate = deferred();
    const first = runForHost('codex-cli', async () => {
      order.push('first:start');
      await gate.promise;
      order.push('first:end');
      return 1;
    });
    const second = runForHost('codex-cli', async () => {
      order.push('second');
      return 2;
    });
    await Promise.resolve();
    expect(order).toEqual(['first:start']);
    gate.resolve();
    expect(await first).toBe(1);
    expect(await second).toBe(2);
    expect(order).toEqual(['first:start', 'first:end', 'second']);
  });

  it('a rejected step does not block the chain, and its caller sees the rejection', async () => {
    const failing = runForHost('claude-desktop', async () => {
      throw new Error('boom');
    });
    const next = runForHost('claude-desktop', async () => 'ok');
    await expect(failing).rejects.toThrow('boom');
    expect(await next).toBe('ok');
  });

  it('different hosts run in parallel', async () => {
    const gate = deferred();
    const blocked = runForHost('claude-desktop', () => gate.promise);
    const other = await runForHost('codex-cli', async () => 'free');
    expect(other).toBe('free');
    gate.resolve();
    await blocked;
  });
});

describe('assistantRepairStore', () => {
  beforeEach(() => resetAssistantRepairStore());

  const failedRemoval = {
    host_id: 'codex-cli' as const,
    server: {
      status: 'failed' as const,
      code: 'CONFIG_READ_ONLY' as const,
      retryable: true,
      path: '/h/.codex/config.toml',
    },
    skills: { status: 'absent' as const, path: '/h/.agents/skills' },
  };

  it('keeps one outcome per host; set replaces, clear removes', () => {
    setAssistantRepairOutcome({
      host_id: 'claude-desktop',
      status: 'repaired',
    });
    setAssistantRepairOutcome({
      host_id: 'claude-desktop',
      status: 'repair_failed',
      code: 'CONFIG_MALFORMED',
      path: '/a',
    });
    expect(listAssistantRepairOutcomes()).toEqual([
      {
        host_id: 'claude-desktop',
        status: 'repair_failed',
        code: 'CONFIG_MALFORMED',
        path: '/a',
      },
    ]);
    clearAssistantRepairOutcome('claude-desktop');
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('a removal with a failed step is kept as the leftover; a clean one clears it', () => {
    recordRemovalOutcome(failedRemoval);
    expect(listAssistantRepairOutcomes()).toEqual([
      {
        host_id: 'codex-cli',
        status: 'removal_failed',
        removal: failedRemoval,
      },
    ]);
    recordRemovalOutcome({
      host_id: 'codex-cli',
      server: { status: 'absent', path: '/h/.codex/config.toml' },
      skills: {
        status: 'failed',
        code: 'WRITE_FAILED',
        retryable: true,
        path: null,
      },
    });
    expect(listAssistantRepairOutcomes()[0]).toMatchObject({
      status: 'removal_failed',
    });
    recordRemovalOutcome({
      host_id: 'codex-cli',
      server: { status: 'removed', path: '/x', backup_path: null },
      skills: { status: 'removed', path: '/y' },
    });
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });
});
