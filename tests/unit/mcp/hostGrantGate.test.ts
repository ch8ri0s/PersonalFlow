// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3: the headless MCP server's per-call gate (host
 * `legacy-unnamed`). Every matrix row of the headless path, a fresh read on
 * every call (no cache), no write ever, the missing-table case, and
 * divergence C (a `propose` write runs directly, lock-gated; Story 77.4
 * ends it for `add-contact`, whose admission carries its mode).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';

import {
  createHeadlessHostGate,
  createHeadlessHostGateFromServices,
} from '../../../src/mcp/hostGrantGate';
import {
  HOST_NOT_ENABLED_MESSAGE,
  HOST_UNCONFIRMED_MESSAGE,
  LEGACY_HOST_NO_GRANT_MESSAGE,
} from '../../../src/mcp/hostGrantMessages';
import {
  setMcpWriterLockDbPath,
  WRITER_LOCK_DENIED_MESSAGE,
} from '../../../src/mcp/consent';
import { acquireElectronWriterLock } from '../../../src/database/dbWriterLock';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AgentHostGrantRepository } from '../../../src/repositories/AgentHostGrantRepository';
import { up } from '../../../src/database/migrations/20261118000000-add-agent-host-grants';
import { readAgentErrorCode } from '../../../src/shared/agentSurface/agentSurfaceTypes';

const READ = { name: 'find-contacts', class: 'read' as const };
const WRITE = { name: 'add-note', class: 'write' as const };
const PROPOSE = { name: 'propose-contact', class: 'propose-only' as const };

/** The text of a typed refusal. */
const textOf = (result: unknown) =>
  (result as { content: { text: string }[] }).content[0].text;
const quoted = (message: string) => JSON.stringify(message).slice(1, -1);

function row(toolModes: Record<string, string> = {}) {
  return {
    host_id: 'legacy-unnamed',
    display_name: null,
    tool_modes: toolModes,
    merge_mode: 'off' as const,
    redacted_fields: [],
    summaries_only: false,
    created_at: 't',
    updated_at: 't',
  };
}

describe('createHeadlessHostGate', () => {
  beforeEach(() => setMcpWriterLockDbPath(null));
  afterEach(() => setMcpWriterLockDbPath(null));

  it.each([
    ['none', 'HOST_NOT_ENABLED'],
    ['pending', 'HOST_NOT_ENABLED'],
    ['revoked', 'CONSENT_REVOKED'],
  ] as const)('a %s legacy host is refused %s', async (state, code) => {
    const gate = createHeadlessHostGate({
      readState: async () =>
        (state === 'none'
          ? { state, row: null }
          : { state, row: row() }) as any,
    });
    expect(readAgentErrorCode(await gate.check(READ))).toBe(code);
    expect(await gate.describe()).toBe(state);
  });

  it('admit hands over the row the check read, and no row with a refusal (Story 72.4)', async () => {
    let current = { ...row(), summaries_only: true };
    const readState = vi.fn(async () => ({
      state: 'enabled' as const,
      row: current,
    }));
    const gate = createHeadlessHostGate({ readState });
    const admitted = await gate.admit!(READ);
    expect(admitted).toEqual({ refusal: null, grant: current, mode: 'on' });
    current = row({ 'find-contacts': 'off' });
    const refused = await gate.admit!(READ);
    expect(refused.grant).toBeNull();
    expect(readAgentErrorCode(refused.refusal)).toBe('TOOL_OFF');
    // One fresh read per admission (no cache).
    expect(readState).toHaveBeenCalledTimes(2);
  });

  it('no legacy grant (access on before per-assistant permissions): the message says to turn agent access off and on again', async () => {
    const gate = createHeadlessHostGate({
      readState: async () => ({ state: 'none', row: null }),
    });
    const refused = await gate.check(READ);
    expect(readAgentErrorCode(refused)).toBe('HOST_NOT_ENABLED');
    expect(textOf(refused)).toContain(quoted(LEGACY_HOST_NO_GRANT_MESSAGE));
    expect(LEGACY_HOST_NO_GRANT_MESSAGE).toContain(
      'turn agent access off and on again'
    );
  });

  it('a pending legacy grant gets the generic not-enabled message', async () => {
    const gate = createHeadlessHostGate({
      readState: async () => ({ state: 'pending', row: row() }),
    });
    expect(textOf(await gate.check(READ))).toContain(
      quoted(HOST_NOT_ENABLED_MESSAGE)
    );
  });

  it('a new grant refuses remove-relation TOOL_OFF (IG1)', async () => {
    const gate = createHeadlessHostGate({
      readState: async () => ({ state: 'enabled', row: row() }),
    });
    expect(
      readAgentErrorCode(
        await gate.check({ name: 'remove-relation', class: 'write' })
      )
    ).toBe('TOOL_OFF');
  });

  it.each([WRITE, PROPOSE])(
    'keeps the writer-lock refusal for an enabled $class tool',
    async (tool) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-host-gate-lock-'));
      const dbPath = path.join(dir, 'database.db');
      fs.writeFileSync(dbPath, '');
      try {
        acquireElectronWriterLock(dbPath, {
          pid: 4242,
          now: () => 't',
          isAlive: () => true,
        });
        setMcpWriterLockDbPath(dbPath);
        const gate = createHeadlessHostGate({
          readState: async () => ({ state: 'enabled', row: row() }),
        });
        const refused = await gate.check(tool);
        expect(readAgentErrorCode(refused)).toBe('TOOL_OFF');
        expect(textOf(refused)).toContain(quoted(WRITER_LOCK_DENIED_MESSAGE));
        // Reads stay served while the app holds the lock.
        expect(await gate.check(READ)).toBeNull();
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  );

  it('an enabled host runs reads and propose-mode writes (divergence C)', async () => {
    const gate = createHeadlessHostGate({
      readState: async () => ({ state: 'enabled', row: row() }),
    });
    expect(await gate.check(READ)).toBeNull();
    expect(await gate.check(WRITE)).toBeNull();
  });

  it('admits add-contact with the mode from the same row (Story 77.4)', async () => {
    const ADD_CONTACT = { name: 'add-contact', class: 'write' as const };
    const admit = (modes: Record<string, string>) =>
      createHeadlessHostGate({
        readState: async () => ({ state: 'enabled', row: row(modes) }),
      }).admit!(ADD_CONTACT);

    expect(await admit({})).toMatchObject({ refusal: null, mode: 'propose' });
    expect(await admit({ 'add-contact': 'direct' })).toMatchObject({
      refusal: null,
      mode: 'direct',
    });
    const off = await admit({ 'add-contact': 'off' });
    expect(readAgentErrorCode(off.refusal)).toBe('TOOL_OFF');
    expect(off).not.toHaveProperty('mode');
  });

  it.each(['pending', 'revoked'] as const)(
    'a %s snapshot is refused on admit: no grant, no mode (Story 77.4)',
    async (state) => {
      const admitted = await createHeadlessHostGate({
        readState: async () => ({ state, row: row() }) as any,
      }).admit!({ name: 'add-contact', class: 'write' });
      expect(admitted.refusal).not.toBeNull();
      expect(admitted.grant).toBeNull();
      expect(admitted).not.toHaveProperty('mode');
    }
  );

  it('a tool whose mode is off is refused TOOL_OFF', async () => {
    const gate = createHeadlessHostGate({
      readState: async () => ({
        state: 'enabled',
        row: row({ 'add-note': 'off' }),
      }),
    });
    expect(readAgentErrorCode(await gate.check(WRITE))).toBe('TOOL_OFF');
    expect(await gate.check(READ)).toBeNull();
  });

  it('re-reads the grant on every call, so a change applies to the next call', async () => {
    const snapshots: any[] = [
      { state: 'enabled', row: row() },
      { state: 'revoked', row: row() },
    ];
    const readState = vi.fn(async () => snapshots.shift());
    const gate = createHeadlessHostGate({ readState });
    expect(await gate.check(READ)).toBeNull();
    expect(readAgentErrorCode(await gate.check(READ))).toBe('CONSENT_REVOKED');
    expect(readState).toHaveBeenCalledTimes(2);
  });

  it('an unreadable grant refuses HOST_NOT_ENABLED with "could not confirm"', async () => {
    const gate = createHeadlessHostGate({
      readState: async () => {
        throw new Error('no such table: agent_host_grants');
      },
    });
    const refused = await gate.check(READ);
    expect(readAgentErrorCode(refused)).toBe('HOST_NOT_ENABLED');
    expect(refused?.content[0].text).toContain(
      JSON.stringify(HOST_UNCONFIRMED_MESSAGE).slice(1, -1)
    );
    expect(HOST_UNCONFIRMED_MESSAGE).toContain('open PersonalFLOW once');
    expect(await gate.describe()).toBe('unreadable');
  });
});

describe('createHeadlessHostGateFromServices', () => {
  let raw: Database.Database;
  let repo: AgentHostGrantRepository;
  const consent = (data: Record<string, unknown>) => ({
    getHostConsent: vi.fn(async () => ({ success: true, data }) as any),
  });

  beforeEach(() => {
    raw = new Database(':memory:');
    repo = new AgentHostGrantRepository({
      prepare: (sql: string) => raw.prepare(sql),
    } as never);
  });
  afterEach(() => raw.close());

  it('the table is missing (no migrations headless): HOST_NOT_ENABLED, nothing written', async () => {
    const gate = createHeadlessHostGateFromServices({
      consentService: consent({ granted: true, revoked_at: null }),
      agentHostGrantRepository: repo,
    });
    expect(readAgentErrorCode(await gate.check(READ))).toBe('HOST_NOT_ENABLED');
    expect(
      raw.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all()
    ).toEqual([]);
  });

  it('no legacy row: HOST_NOT_ENABLED and nothing is written', async () => {
    up(raw as never);
    const gate = createHeadlessHostGateFromServices({
      consentService: consent({ granted: true, revoked_at: null }),
      agentHostGrantRepository: repo,
    });
    expect(readAgentErrorCode(await gate.check(READ))).toBe('HOST_NOT_ENABLED');
    expect(raw.prepare(`SELECT * FROM agent_host_grants`).all()).toEqual([]);
  });

  it('an enabled legacy row with a granted Consent runs', async () => {
    up(raw as never);
    raw
      .prepare(
        `INSERT INTO agent_host_grants (host_id, redacted_fields, created_at, updated_at)
         VALUES ('legacy-unnamed', '[]', 't', 't')`
      )
      .run();
    const consentService = consent({ granted: true, revoked_at: null });
    const gate = createHeadlessHostGateFromServices({
      consentService,
      agentHostGrantRepository: repo,
    });
    expect(await gate.check(READ)).toBeNull();
    expect(consentService.getHostConsent).toHaveBeenCalledWith(
      'legacy-unnamed'
    );
  });

  it('missing services: refused "could not confirm"', async () => {
    const gate = createHeadlessHostGateFromServices({});
    expect(readAgentErrorCode(await gate.check(READ))).toBe('HOST_NOT_ENABLED');
  });
});
