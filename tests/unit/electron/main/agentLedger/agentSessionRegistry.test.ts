// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.4: `restoreHost` undoes the sticky per-session revoke after the
 * host is enabled again, for that host's sessions only and without a notify.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  AgentSessionRegistry,
  type AgentSession,
} from '../../../../../src/electron/main/agentLedger/agentSessionRegistry';
import type { AssistantHostId } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';

function session(session_id: string, host_id: AssistantHostId): AgentSession {
  return {
    session_id,
    host_id,
    profile: 'full',
    protocol: 1,
    created_at: '2026-11-25T10:00:00.000Z',
    revoked: false,
    notify: vi.fn(),
    close: vi.fn(),
  };
}

describe('AgentSessionRegistry.restoreHost (Story 71.4)', () => {
  it("clears revoked on that host's sessions only, with no notify", () => {
    const registry = new AgentSessionRegistry();
    const cursor1 = session('s1', 'cursor');
    const cursor2 = session('s2', 'cursor');
    const codex = session('s3', 'codex-cli');
    [cursor1, cursor2, codex].forEach((s) => registry.add(s));
    registry.revokeHost('cursor');
    registry.revokeHost('codex-cli');
    vi.mocked(cursor1.notify).mockClear();

    expect(registry.restoreHost('cursor')).toBe(2);

    expect(cursor1.revoked).toBe(false);
    expect(cursor2.revoked).toBe(false);
    expect(codex.revoked).toBe(true);
    expect(cursor1.notify).not.toHaveBeenCalled();
  });

  it('a host without sessions restores nothing', () => {
    const registry = new AgentSessionRegistry();
    registry.add(session('s1', 'cursor'));
    expect(registry.restoreHost('goose')).toBe(0);
  });
});
