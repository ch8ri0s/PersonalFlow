// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared doubles for the agent dispatcher tests (Story 70.2): a settings
 * service with mutable values, a recording audit sink and a stub pack.
 */
import { vi } from 'vitest';
import type { AgentHandlerServices } from '../../../../../src/mcp/catalog/handlerTypes';
import type { SettingsService } from '../../../../../src/services/kg/SettingsService';
import type { AgentLedgerCallContext } from '../../../../../src/electron/main/agentLedger';

export interface AuditRecord {
  description: string;
  meta: Record<string, unknown>;
  raw: string;
}

export function recordingAuditSink() {
  const records: AuditRecord[] = [];
  const sink = {
    logEvent: vi.fn(
      async (
        _type: 'data_access',
        description: string,
        metadata?: { metadata_json?: string }
      ) => {
        const raw = metadata?.metadata_json ?? '{}';
        records.push({ description, meta: JSON.parse(raw), raw });
        return { success: true };
      }
    ),
  };
  return { sink, records };
}

/**
 * Settings with the values a test sets. `unreadable` makes every read an
 * unsuccessful ServiceResult (the fail-closed path).
 */
export function fakeSettings(
  initial: Record<string, unknown> = { mcp_enabled: true }
) {
  const values: Record<string, unknown> = { ...initial };
  const state = { unreadable: false };
  const service = {
    getSetting: vi.fn(async (key: string) =>
      state.unreadable
        ? { success: false, error: 'settings unavailable' }
        : { success: true, data: key in values ? values[key] : null }
    ),
  } as unknown as SettingsService;
  return { service, values, state };
}

export function stubPack(
  audit: ReturnType<typeof recordingAuditSink>['sink'],
  overrides: Partial<AgentHandlerServices> = {}
): AgentHandlerServices {
  return {
    auditLogService: audit,
    ...overrides,
  } as unknown as AgentHandlerServices;
}

export const FULL_CONTEXT: AgentLedgerCallContext = {
  session_id: 'session-1',
  host_id: 'claude-code',
  profile: 'full',
};

export function parseText(result: unknown): unknown {
  const text = (result as { content: { text: string }[] }).content[0].text;
  return JSON.parse(text);
}
