// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared doubles for the agent dispatcher tests (Story 70.2): a settings
 * service with mutable values, a recording audit sink and a stub pack.
 */
import { vi } from 'vitest';
import type { AgentHandlerServices } from '../../../../../src/mcp/catalog/handlerTypes';
import type { SettingsService } from '../../../../../src/services/kg/SettingsService';
import type { AgentLedgerCallContext } from '../../../../../src/electron/main/agentLedger';
import type { AuditLogSink } from '../../../../../src/mcp/auditSink';
import type { CoalescerScheduler } from '../../../../../src/electron/main/agentLedger/refusalCoalescer';
import { createAgentCallAuditor } from '../../../../../src/electron/main/agentDispatcher/agentCallAuditor';
import { AGENT_CATALOG } from '../../../../../src/mcp/catalog';
import {
  legacyAgentReads,
  type LegacyAgentReadsOptions,
} from '../../../mcp/plugins/legacyAgentReads';
import {
  createParamsHasher,
  type ParamsHashKeychain,
} from '../../../../../src/electron/main/agentDispatcher/paramsHash';

export interface AuditRecord {
  description: string;
  meta: Record<string, unknown>;
  raw: string;
  event_type: string;
  integration: string | undefined;
}

export function recordingAuditSink() {
  const records: AuditRecord[] = [];
  const sink = {
    logEvent: vi.fn(
      async (
        event_type: 'data_access',
        description: string,
        metadata?: { metadata_json?: string; integration?: string }
      ) => {
        const raw = metadata?.metadata_json ?? '{}';
        records.push({
          description,
          meta: JSON.parse(raw),
          raw,
          event_type,
          integration: metadata?.integration,
        });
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

/**
 * A stub pack. Story 72.5: unless overridden, `agentReadService` builds a
 * scope and treats every id as in scope except `hidden`.
 */
export function stubPack(
  audit: ReturnType<typeof recordingAuditSink>['sink'],
  overrides: Partial<AgentHandlerServices> = {},
  options: LegacyAgentReadsOptions = {}
): AgentHandlerServices {
  const pack = {
    auditLogService: audit,
    ...overrides,
  } as Record<string, unknown>;
  pack.agentReadService ??= legacyAgentReads(pack, options);
  return pack as unknown as AgentHandlerServices;
}

/**
 * An in-memory keychain shaped like `src/utils/keychain.ts`:
 * `state.failSave` makes every save refuse; `state.failLoad` mimics a store
 * that failed to load — reads come back null (empty) and saves refuse.
 */
export function memoryKeychain(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  const state = { failSave: false, failLoad: false };
  const keychain = {
    getPassword: vi.fn(async (service: string, account: string) => {
      if (state.failLoad) return null;
      return store.get(`${service}:${account}`) ?? null;
    }),
    setPassword: vi.fn(
      async (service: string, account: string, password: string) => {
        if (state.failSave || state.failLoad) {
          throw new Error('Failed to save password to keychain');
        }
        store.set(`${service}:${account}`, password);
      }
    ),
  };
  return { keychain, store, state };
}

/** The real AD-25 auditor over a recording sink and an in-memory key. */
export function testAuditor(
  sink: AuditLogSink | null,
  options: {
    keychain?: ParamsHashKeychain;
    now?: () => number;
    schedule?: CoalescerScheduler;
    onRecorded?: () => void;
  } = {}
) {
  return createAgentCallAuditor({
    getAuditLog: () => sink,
    hasher: createParamsHasher({
      keychain: options.keychain ?? memoryKeychain().keychain,
    }),
    now: options.now,
    schedule: options.schedule,
    onRecorded: options.onRecorded,
  });
}

/** A manual scheduler: `fire()` runs every pending timer. */
export function manualScheduler() {
  const pending = new Set<() => void>();
  const schedule: CoalescerScheduler = (run) => {
    pending.add(run);
    return () => pending.delete(run);
  };
  return {
    schedule,
    pending,
    fire() {
      const runs = [...pending];
      pending.clear();
      for (const run of runs) run();
    },
  };
}

export const FULL_CONTEXT: AgentLedgerCallContext = {
  session_id: 'session-1',
  host_id: 'claude-code',
  profile: 'full',
};

/** Story 72.4: what every dispatcher return looks like (the `_meta` marker). */
export function marked<T extends object>(result: T) {
  return { ...result, _meta: { via: 'PersonalFLOW' } };
}

export function parseText(result: unknown): unknown {
  const text = (result as { content: { text: string }[] }).content[0].text;
  return JSON.parse(text);
}

/**
 * Story 71.3: an in-memory `AgentHostGrantService` slice for the ledger gate.
 * Every host is `enabled` unless `states` says otherwise; all hosts share one
 * live `modes` object (a missing tool takes its class default).
 * `readOff(true)` switches every read tool off, as the old read category did.
 */
export function fakeGrants() {
  const modes: Record<string, string> = {};
  const states: Record<string, 'none' | 'pending' | 'enabled' | 'revoked'> = {};
  const listeners = new Set<(host: string) => void>();
  const ensured: string[] = [];
  const state = { unreadable: false };
  /** Story 72.4: the shared redaction columns (raw, so tests can corrupt them). */
  const redaction: { redacted_fields: unknown; summaries_only: unknown } = {
    redacted_fields: [],
    summaries_only: false,
  };
  const row = (host = 'x') => ({
    host_id: host,
    display_name: null,
    tool_modes: modes,
    merge_mode: 'off' as const,
    redacted_fields: redaction.redacted_fields as string[] | null,
    summaries_only: redaction.summaries_only as boolean | null,
    created_at: 't',
    updated_at: 't',
  });
  const service = {
    loadState: vi.fn(async (host: string) => {
      if (state.unreadable) throw new Error('grant store unreadable');
      // eslint-disable-next-line security/detect-object-injection -- test fixture
      const current = states[host] ?? 'enabled';
      return current === 'none'
        ? { state: 'none' as const, row: null }
        : { state: current, row: row(host) };
    }),
    ensurePendingGrant: vi.fn(async (host: string) => {
      ensured.push(host);
      // eslint-disable-next-line security/detect-object-injection -- test fixture
      states[host] = 'pending';
      for (const listener of listeners) listener(host);
    }),
    onChange: vi.fn((listener: (host: string) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  };
  /** Simulate a committed grant write made in the app. */
  function change(host: string): void {
    for (const listener of listeners) listener(host);
  }
  function readOff(off: boolean): void {
    for (const name of READ_TOOL_NAMES) {
      // eslint-disable-next-line security/detect-object-injection -- test fixture
      if (off) modes[name] = 'off';
      // eslint-disable-next-line security/detect-object-injection -- test fixture
      else delete modes[name];
    }
  }
  const listenerCount = () => listeners.size;
  return {
    service,
    modes,
    states,
    ensured,
    state,
    redaction,
    change,
    readOff,
    listenerCount,
  };
}

const READ_TOOL_NAMES = AGENT_CATALOG.filter((e) => e.class === 'read').map(
  (e) => e.name
);
