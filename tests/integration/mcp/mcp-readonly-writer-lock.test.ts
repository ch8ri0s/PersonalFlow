/**
 * AD-2: the headless MCP process must not be a second database writer.
 *
 * When another live process holds `{dbPath}.writer.lock`, the MCP process
 * opens SQLite read-only for its whole life, read tools still answer, and
 * nothing lands in the database — not even the per-call audit entry. The
 * Electron holder keeps opening read-write regardless of who holds the lock.
 *
 * Boots the real composition root (CoreServiceRegistry → McpAdapter) against
 * a real file-backed SQLite database and drives tools through an in-memory
 * MCP client, so a hidden write anywhere on the init or read path fails here.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('fs');
vi.unmock('node:fs');

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

import { CoreServiceRegistry } from '../../../src/core/composition/CoreServiceRegistry';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';
import { headlessInit } from '../../../src/mcp/headlessInit';
import { installAuditLogging } from '../../../src/mcp/audit';
import { loadToolGate, setMcpWriterLockDbPath } from '../../../src/mcp/consent';
import {
  readWriterLock,
  writerLockPath,
  type WriterHolder,
} from '../../../src/database/dbWriterLock';
import { registerCatalog } from '../../../src/mcp/registerCatalog';
import {
  agentSurfaceFromHeadless,
  type ServiceContainer,
} from '../../../src/mcp/types';

const ENV_KEYS = [
  'PERSONALFLOW_MCP',
  'DATABASE_ENCRYPTION',
  'PERSONALFLOW_NOTES_DIR',
] as const;

/** A pid that is alive and is not this process — the "other" holder. */
const OTHER_LIVE_PID = process.ppid;

function holdLockAs(dbPath: string, holder: WriterHolder): void {
  fs.writeFileSync(
    writerLockPath(dbPath),
    `${JSON.stringify({
      pid: OTHER_LIVE_PID,
      holder,
      started_at: new Date().toISOString(),
    })}\n`
  );
}

function countEntities(dbPath: string): number {
  const raw = new Database(dbPath, { readonly: true });
  try {
    return (
      raw.prepare('SELECT COUNT(*) AS n FROM entities').get() as {
        n: number;
      }
    ).n;
  } finally {
    raw.close();
  }
}

describe('MCP database access under the AD-2 writer lock', () => {
  let tmpDir: string;
  let dbPath: string;
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeEach(async () => {
    for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-mcp-readonly-'));
    dbPath = path.join(tmpDir, 'database.db');
    process.env.DATABASE_ENCRYPTION = 'false';
    process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');

    // Seed as the Electron writer would: migrate, add one contact, close.
    delete process.env.PERSONALFLOW_MCP;
    const seed = new CoreServiceRegistry();
    const shared = await seed.bootstrap({ dbPath });
    const created = await shared.kgCore.entityService.createEntity({
      type: 'Contact',
      name: 'Ada Lovelace',
      data: { first_name: 'Ada', last_name: 'Lovelace' },
    } as any);
    expect(created.success).toBe(true);
    await seed.shutdown();
  });

  afterEach(() => {
    setMcpWriterLockDbPath(null);
    for (const key of ENV_KEYS) {
      // eslint-disable-next-line security/detect-object-injection
      const value = savedEnv[key];
      // eslint-disable-next-line security/detect-object-injection
      if (value === undefined) delete process.env[key];
      // eslint-disable-next-line security/detect-object-injection
      else process.env[key] = value;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('opens read-only, serves a read tool, and writes no row when another live process holds the lock', async () => {
    holdLockAs(dbPath, 'electron');
    const before = countEntities(dbPath);
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});

    process.env.PERSONALFLOW_MCP = '1';
    let services: ServiceContainer | null = null;
    let client: Client | null = null;
    try {
      services = await headlessInit(dbPath);
      expect(services.db.isReadOnly()).toBe(true);
      expect(services.db.holdsWriterLock()).toBe(false);
      // The connection itself refuses writes, not just the tool gate.
      expect(() =>
        services!.db.exec(
          "INSERT INTO entities (id, type, name) VALUES ('x', 'Contact', 'x')"
        )
      ).toThrow(/readonly/i);

      setMcpWriterLockDbPath(services.db.getDbPath());
      const server = new McpServer({ name: 'personalflow', version: 'test' });
      installAuditLogging(server, services.auditLogService);
      registerCatalog(server, {
        services: agentSurfaceFromHeadless(services),
        gate: await loadToolGate(services.settingsService),
        auditLog: services.auditLogService,
      });

      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      client = new Client({ name: 'test-agent', version: 'test' });
      await server.connect(serverSide);
      await client.connect(clientSide);

      const result = (await client.callTool({
        name: 'find-contacts',
        arguments: { query: 'Ada' },
      })) as { isError?: boolean; content: Array<{ text: string }> };

      expect(result.isError).toBeFalsy();
      expect(result.content[0].text).toContain('Lovelace');

      // Audit was skipped with exactly one stderr notice, across two calls.
      await client.callTool({
        name: 'find-contacts',
        arguments: { query: 'x' },
      });
      const notices = stderr.mock.calls.filter((args) =>
        String(args[0]).includes('audit entries are not recorded')
      );
      expect(notices).toHaveLength(1);
    } finally {
      await client?.close();
      await services?.db.close();
      stderr.mockRestore();
    }

    expect(countEntities(dbPath)).toBe(before);
    // The other process's lock is untouched.
    expect(readWriterLock(dbPath)).toMatchObject({
      pid: OTHER_LIVE_PID,
      holder: 'electron',
    });
  });

  it('opens read-write and takes the lock when MCP finds it free', async () => {
    process.env.PERSONALFLOW_MCP = '1';
    const db = new MainDatabaseService(dbPath);
    try {
      await db.initialize();
      expect(db.isReadOnly()).toBe(false);
      expect(db.holdsWriterLock()).toBe(true);
    } finally {
      await db.close();
    }
    expect(fs.existsSync(writerLockPath(dbPath))).toBe(false);
  });

  it('keeps the Electron holder read-write even while a live MCP holds the lock', async () => {
    holdLockAs(dbPath, 'mcp');
    delete process.env.PERSONALFLOW_MCP;

    const db = new MainDatabaseService(dbPath);
    try {
      await db.initialize();
      expect(db.isReadOnly()).toBe(false);
      expect(db.holdsWriterLock()).toBe(true);
      expect(readWriterLock(dbPath)).toMatchObject({
        pid: process.pid,
        holder: 'electron',
      });

      const before = countEntities(dbPath);
      await db.run(
        "INSERT INTO entities (id, type, name) VALUES ('electron-write', 'Contact', 'Grace Hopper')"
      );
      expect(countEntities(dbPath)).toBe(before + 1);
    } finally {
      await db.close();
    }
  });
});
