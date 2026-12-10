// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.4: the settings host matrix, end to end below the IPC bridge.
 * A real `AgentHostGrantService` (real `agent_host_grants` table on
 * in-memory SQLite, real ConsentService over a filtering fake entity store)
 * feeds the real ledger gate, so each matrix action is checked by what the
 * host's NEXT call gets, with no restart: Enable, Revoke, Ignore, re-Enable,
 * a tool mode change, and revoking one host while another keeps working.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
import Database from 'better-sqlite3';

import { AgentHostGrantRepository } from '../../../../../src/repositories/AgentHostGrantRepository';
import { up } from '../../../../../src/database/migrations/20261118000000-add-agent-host-grants';
import { ConsentService } from '../../../../../src/services/kg/privacy/ConsentService';
import { AgentHostGrantService } from '../../../../../src/services/kg/privacy/AgentHostGrantService';
import { createHostGrantGate } from '../../../../../src/electron/main/agentDispatcher/hostGrantGate';
import type { AgentCallGate } from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { AGENT_CATALOG, getCatalogEntry } from '../../../../../src/mcp/catalog';
import {
  readAgentErrorCode,
  type AssistantHostId,
} from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { createFakeEntityStore } from '../../../../helpers/fakeEntityStore';
import { FULL_CONTEXT, fakeSettings } from './dispatcherTestKit';

const TOOLS = AGENT_CATALOG.map((e) => ({ name: e.name, class: e.class }));
const FIND = getCatalogEntry('find-contacts');
const ADD_CONTACT = getCatalogEntry('add-contact');

describe('host matrix → ledger gate (Story 71.4)', () => {
  let raw: Database.Database;
  let service: AgentHostGrantService;
  let gate: AgentCallGate;

  beforeEach(() => {
    raw = new Database(':memory:');
    up(raw as never);
    const db = {
      isConnected: () => true,
      prepare: (sql: string) => raw.prepare(sql),
      beginTransaction: () => raw.exec('BEGIN'),
      commit: () => raw.exec('COMMIT'),
      rollback: () => raw.exec('ROLLBACK'),
    };
    const audit = { logEvent: vi.fn().mockResolvedValue({ success: true }) };
    const store = createFakeEntityStore();
    service = new AgentHostGrantService({
      repository: new AgentHostGrantRepository(db as never),
      consentService: new ConsentService(
        db as any,
        store.entityService as any,
        audit as any
      ),
      auditLogService: audit as any,
      tools: TOOLS,
    });
    const settings = fakeSettings({ mcp_enabled: true });
    gate = createHostGrantGate({
      getSettingsService: () => settings.service,
      getGrantService: () => service,
    });
  });
  afterEach(() => raw.close());

  const nextCall = async (host: AssistantHostId, entry = FIND) =>
    readAgentErrorCode(
      await gate.check({ ...FULL_CONTEXT, host_id: host }, entry)
    ) ?? 'runs';

  it('a new host is pending; Enable lets its next call run', async () => {
    expect(await nextCall('codex-cli')).toBe('HOST_NOT_ENABLED');
    expect((await service.getGrant('codex-cli')).data?.state).toBe('pending');
    await service.enableHost('codex-cli');
    expect(await nextCall('codex-cli')).toBe('runs');
  });

  it('Story 92.7: "Other assistant" waits for approval; approving lets its next call run', async () => {
    const changed: string[] = [];
    service.onChange((host) => changed.push(host));
    expect(await nextCall('other-assistant')).toBe('HOST_NOT_ENABLED');
    expect((await service.getGrant('other-assistant')).data?.state).toBe(
      'pending'
    );
    expect(changed).toEqual(['other-assistant']);
    expect((await service.connectHost('other-assistant')).data).toBe('created');
    expect(await nextCall('other-assistant')).toBe('runs');
    expect(changed).toEqual(['other-assistant', 'other-assistant']);
  });

  it('revoking one host refuses its next call; the other keeps running', async () => {
    await service.enableHost('cursor');
    await service.enableHost('claude-code');
    expect(await nextCall('cursor')).toBe('runs');
    expect(await nextCall('claude-code')).toBe('runs');

    await service.revokeHost('cursor');
    expect(await nextCall('cursor')).toBe('CONSENT_REVOKED');
    expect(await nextCall('claude-code')).toBe('runs');
  });

  it('Ignore (revoke) on a pending host: CONSENT_REVOKED; Enable undoes it', async () => {
    expect(await nextCall('goose')).toBe('HOST_NOT_ENABLED');
    await service.revokeHost('goose');
    expect(await nextCall('goose')).toBe('CONSENT_REVOKED');
    await service.enableHost('goose');
    expect(await nextCall('goose')).toBe('runs');
  });

  it('re-enabling a revoked host lets its next call run', async () => {
    await service.enableHost('cursor');
    await service.revokeHost('cursor');
    await service.enableHost('cursor');
    expect(await nextCall('cursor')).toBe('runs');
  });

  it('a tool set Off refuses that tool only, for that host only', async () => {
    await service.enableHost('cursor');
    await service.enableHost('claude-code');
    await service.updateGrant({
      host_id: 'cursor',
      tool_modes: [{ tool: 'add-contact', mode: 'off' }],
    });
    expect(await nextCall('cursor', ADD_CONTACT)).toBe('TOOL_OFF');
    expect(await nextCall('cursor', FIND)).toBe('runs');
    expect(await nextCall('claude-code', ADD_CONTACT)).not.toBe('TOOL_OFF');
  });
});
