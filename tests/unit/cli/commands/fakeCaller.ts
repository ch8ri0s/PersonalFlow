// SPDX-License-Identifier: EUPL-1.2
/** A stand-in `AgentToolCaller` for the per-command mapping tests. */
import { vi } from 'vitest';
import type { AgentCallResult } from '../../../../src/cli/lib/agentCall';

export function fakeCaller(result: AgentCallResult) {
  return { call: vi.fn(async () => result) };
}
