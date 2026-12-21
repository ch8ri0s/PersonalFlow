// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.6 — Killed app (matrix row). A child process binds the ledger
 * socket and writes a descriptor, then is SIGKILLed: its socket file and
 * descriptor stay behind. The proxy's ledger client answers
 * `LEDGER_NOT_RUNNING`; a new `AgentLedgerServer` recovers (probe, unlink,
 * fresh descriptor and key) and the client's next call succeeds with the new
 * key, without a restart. Real Unix domain sockets in a `mkdtemp` userData.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

vi.unmock('fs');
vi.unmock('node:fs');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentLedgerServer } from '../../../../../src/electron/main/agentLedger/agentLedgerServer';
import { resolveLedgerEndpoint } from '../../../../../src/electron/main/agentLedger/endpointPath';
import { ensurePrivateDirectory } from '../../../../../src/electron/main/ipcSocket/socketEndpoint';
import { LedgerClient } from '../../../../../src/mcp/proxy/ledgerClient';
import { readKey } from './ledgerTestClient';

/** Binds `socketPath`, writes a 0600 descriptor, prints "ready", then idles. */
const CHILD_LEDGER = `
const net = require('node:net');
const fs = require('node:fs');
const [socketPath, descriptorPath, key] = process.argv.slice(1);
net.createServer(() => undefined).listen(socketPath, () => {
  fs.writeFileSync(
    descriptorPath,
    JSON.stringify({ version: 1, endpoint: socketPath, key }),
    { mode: 0o600 }
  );
  process.stdout.write('ready\\n');
});
setInterval(() => undefined, 1000);
`;

function waitForReady(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    child.stdout?.on('data', (chunk: Buffer) => {
      if (chunk.toString().includes('ready')) resolve();
    });
    child.once('exit', (code) => reject(new Error(`child exited ${code}`)));
  });
}

describe('agent ledger after a SIGKILL (Story 70.6)', () => {
  let root: string | null = null;
  let server: AgentLedgerServer | null = null;
  let client: LedgerClient | null = null;

  afterEach(async () => {
    client?.close();
    await server?.stop();
    if (root) rmSync(root, { recursive: true, force: true });
    root = server = client = null;
  });

  it('a killed ledger reads LEDGER_NOT_RUNNING; the next launch recovers and the client reconnects with the new key', async () => {
    root = mkdtempSync(join(tmpdir(), 'pf-ledger-kill-'));
    const endpoint = resolveLedgerEndpoint({ userDataPath: join(root, 'ud') });
    ensurePrivateDirectory(endpoint.ledgerDirectory);

    const oldKey = randomBytes(32).toString('hex');
    const child = spawn(
      process.execPath,
      [
        '-e',
        CHILD_LEDGER,
        endpoint.socketPath,
        endpoint.descriptorPath,
        oldKey,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] }
    );
    await waitForReady(child);
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGKILL');
    await exited;
    // The killed process left both files behind.
    expect(existsSync(endpoint.socketPath)).toBe(true);
    expect(existsSync(endpoint.descriptorPath)).toBe(true);

    client = new LedgerClient({
      descriptorPath: endpoint.descriptorPath,
      host: 'claude-code',
      profile: 'full',
    });
    expect(await client.call({ name: 'find-contacts' })).toEqual({
      kind: 'refused',
      code: 'LEDGER_NOT_RUNNING',
    });

    server = new AgentLedgerServer({
      endpoint,
      audit: () => null,
      callHandler: () => ({
        catalog: async () => ({}),
        call: async () => ({ content: [{ type: 'text', text: 'back' }] }),
      }),
    });
    await server.start();
    expect(readKey(endpoint.descriptorPath).toString('hex')).not.toBe(oldKey);

    expect(await client.call({ name: 'find-contacts' })).toEqual({
      kind: 'result',
      result: { content: [{ type: 'text', text: 'back' }] },
    });
  });
});
