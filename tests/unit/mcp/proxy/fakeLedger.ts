// SPDX-License-Identifier: EUPL-1.2
/**
 * A scriptable fake agent ledger for the proxy tests (Story 70.5): a real
 * Unix domain socket in a `mkdtemp` directory, a `0600` descriptor beside it,
 * and an honest implementation of the ledger half of `hello` that each test
 * can bend (forged proof, refusal, silence, garbage, oversized frames).
 *
 * Callers must `vi.unmock('fs')` / `vi.unmock('node:fs')`: the shared setup
 * mocks the file system.
 */
import { createServer, type Server, type Socket } from 'node:net';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  computeLedgerProof,
  computeProxyProof,
  generateNonce,
} from '../../../../src/shared/agentLedger/proof';

export interface LedgerFrame {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface FakeLedgerConnection {
  socket: Socket;
  send(payload: unknown): void;
  sendRaw(text: string): void;
  /** Frames received on this connection, in order. */
  frames: LedgerFrame[];
}

export type CallBehaviour = (
  frame: LedgerFrame,
  connection: FakeLedgerConnection
) => void;

export interface FakeLedgerOptions {
  /** Answers each `call` (default: a marked text result echoing the name). */
  onCall?: CallBehaviour;
  /** Replaces the whole `hello` step 1 answer (forged proofs, refusals). */
  onHelloStart?: (
    frame: LedgerFrame,
    connection: FakeLedgerConnection,
    key: Buffer
  ) => void;
}

export function okResult(text: string): Record<string, unknown> {
  return {
    content: [{ type: 'text', text }],
    _meta: { via: 'PersonalFLOW' },
  };
}

export class FakeLedger {
  readonly dir: string;
  readonly socketPath: string;
  readonly descriptorPath: string;
  readonly key: Buffer = randomBytes(32);
  readonly connections: FakeLedgerConnection[] = [];
  /** Every `call` frame the ledger received, across connections. */
  readonly calls: LedgerFrame[] = [];
  private server: Server | null = null;

  constructor(private options: FakeLedgerOptions = {}) {
    this.dir = mkdtempSync(join(tmpdir(), 'pf-proxy-'));
    this.socketPath = join(this.dir, 'l.sock');
    this.descriptorPath = join(this.dir, 'descriptor.json');
  }

  configure(options: FakeLedgerOptions): void {
    this.options = options;
  }

  writeDescriptor(body?: unknown, mode = 0o600): void {
    const content =
      body === undefined
        ? {
            version: 1,
            endpoint: this.socketPath,
            key: this.key.toString('hex'),
          }
        : body;
    writeFileSync(
      this.descriptorPath,
      typeof content === 'string' ? content : JSON.stringify(content)
    );
    chmodSync(this.descriptorPath, mode);
  }

  writeMarker(body: unknown, mode = 0o600): void {
    const path = join(this.dir, 'agent-ledger-disabled.json');
    writeFileSync(path, JSON.stringify(body));
    chmodSync(path, mode);
  }

  async listen(): Promise<void> {
    this.server = createServer((socket) => this.accept(socket));
    await new Promise<void>((resolve) =>
      this.server!.listen(this.socketPath, resolve)
    );
  }

  async stopListening(): Promise<void> {
    for (const connection of this.connections) connection.socket.destroy();
    const server = this.server;
    this.server = null;
    if (server)
      await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  async dispose(): Promise<void> {
    await this.stopListening();
    rmSync(this.dir, { recursive: true, force: true });
  }

  private accept(socket: Socket): void {
    const connection: FakeLedgerConnection = {
      socket,
      frames: [],
      send: (payload) => {
        if (!socket.destroyed) socket.write(`${JSON.stringify(payload)}\n`);
      },
      sendRaw: (text) => {
        if (!socket.destroyed) socket.write(text);
      },
    };
    this.connections.push(connection);
    socket.on('error', () => undefined);
    let buffer = '';
    let clientNonce = '';
    let serverNonce = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        if (!line.trim()) continue;
        const frame = JSON.parse(line) as LedgerFrame;
        connection.frames.push(frame);
        if (frame.method === 'hello' && frame.params?.client_nonce) {
          if (this.options.onHelloStart) {
            this.options.onHelloStart(frame, connection, this.key);
            continue;
          }
          clientNonce = frame.params.client_nonce as string;
          serverNonce = generateNonce();
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: {
              server_nonce: serverNonce,
              ledger_proof: computeLedgerProof(
                this.key,
                clientNonce,
                serverNonce
              ),
            },
          });
        } else if (frame.method === 'hello') {
          const expected = computeProxyProof(
            this.key,
            serverNonce,
            clientNonce
          );
          connection.send(
            frame.params?.proxy_proof === expected
              ? {
                  jsonrpc: '2.0',
                  id: frame.id,
                  result: { session_id: 'sess-1', protocol: 1 },
                }
              : {
                  jsonrpc: '2.0',
                  id: frame.id,
                  error: { code: -32001, message: 'Hello refused' },
                }
          );
        } else if (frame.method === 'call') {
          this.calls.push(frame);
          const onCall =
            this.options.onCall ??
            ((f, c) =>
              c.send({
                jsonrpc: '2.0',
                id: f.id,
                result: okResult(String(f.params?.name)),
              }));
          onCall(frame, connection);
        }
      }
    });
  }
}
