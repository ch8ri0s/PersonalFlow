// SPDX-License-Identifier: EUPL-1.2
/**
 * Proxy-shaped test client for the agent ledger (Story 70.1): speaks the
 * newline-delimited JSON-RPC wire over a real Unix socket and implements the
 * proxy half of the mutual HMAC `hello`.
 */
import { connect, type Socket } from 'node:net';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import {
  LEDGER_PROTOCOL_VERSION,
  computeLedgerProof,
  computeProxyProof,
} from '../../../../../src/electron/main/agentLedger/helloHandshake';

export interface WireFrame {
  jsonrpc: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code: number; message: string; data?: Record<string, unknown> };
}

export function readKey(descriptorPath: string): Buffer {
  const descriptor = JSON.parse(readFileSync(descriptorPath, 'utf8')) as {
    key: string;
  };
  return Buffer.from(descriptor.key, 'hex');
}

export function freshNonce(): string {
  return randomBytes(32).toString('hex');
}

export class LedgerTestClient {
  private socket!: Socket;
  private buffer = '';
  private readonly waiting: Array<(frame: WireFrame) => void> = [];
  private readonly frames: WireFrame[] = [];
  private nextId = 1;
  closed = false;
  private readonly closeWaiters: Array<() => void> = [];

  static async connect(path: string): Promise<LedgerTestClient> {
    const client = new LedgerTestClient();
    client.socket = connect(path);
    client.socket.setEncoding('utf8');
    client.socket.on('data', (chunk: string) => client.onData(chunk));
    client.socket.on('error', () => undefined);
    client.socket.on('close', () => {
      client.closed = true;
      client.closeWaiters.splice(0).forEach((resolve) => resolve());
    });
    await new Promise<void>((resolve, reject) => {
      client.socket.once('connect', resolve);
      client.socket.once('error', reject);
    });
    return client;
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    let newline = this.buffer.indexOf('\n');
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line) {
        const frame = JSON.parse(line) as WireFrame;
        const waiter = this.waiting.shift();
        if (waiter) waiter(frame);
        else this.frames.push(frame);
      }
      newline = this.buffer.indexOf('\n');
    }
  }

  sendRaw(text: string): void {
    this.socket.write(text);
  }

  send(
    method: string,
    params?: unknown,
    id: string | number = this.nextId++
  ): void {
    this.socket.write(
      `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
    );
  }

  receive(timeoutMs = 3000): Promise<WireFrame> {
    const queued = this.frames.shift();
    if (queued) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('timed out waiting for a frame')),
        timeoutMs
      );
      this.waiting.push((frame) => {
        clearTimeout(timer);
        resolve(frame);
      });
    });
  }

  async request(method: string, params?: unknown): Promise<WireFrame> {
    this.send(method, params);
    return this.receive();
  }

  waitClosed(timeoutMs = 3000): Promise<void> {
    if (this.closed) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('connection stayed open')),
        timeoutMs
      );
      this.closeWaiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  /** Step 1 only: returns the challenge frame. */
  async helloStart(
    overrides: Record<string, unknown> = {}
  ): Promise<{ frame: WireFrame; client_nonce: string }> {
    const client_nonce =
      (overrides.client_nonce as string | undefined) ?? freshNonce();
    const frame = await this.request('hello', {
      protocol: LEDGER_PROTOCOL_VERSION,
      host: 'claude-code',
      profile: 'full',
      ...overrides,
      client_nonce,
    });
    return { frame, client_nonce };
  }

  /**
   * The full mutual hello. Verifies the ledger's proof before answering, the
   * way the proxy must.
   */
  async hello(
    key: Buffer,
    overrides: Record<string, unknown> = {}
  ): Promise<{
    session_id: string;
    server_nonce: string;
    proxy_proof: string;
  }> {
    const { frame, client_nonce } = await this.helloStart(overrides);
    const server_nonce = frame.result?.server_nonce as string;
    const expectedLedgerProof = computeLedgerProof(
      key,
      client_nonce,
      server_nonce
    );
    if (frame.result?.ledger_proof !== expectedLedgerProof) {
      throw new Error('ledger failed to prove the key');
    }
    const proxy_proof = computeProxyProof(key, server_nonce, client_nonce);
    const done = await this.request('hello', { server_nonce, proxy_proof });
    if (!done.result) throw new Error(`hello refused: ${JSON.stringify(done)}`);
    return {
      session_id: done.result.session_id as string,
      server_nonce,
      proxy_proof,
    };
  }

  close(): void {
    this.socket.destroy();
  }
}

/** Waits until `predicate` holds (polling), or fails. */
export async function waitFor(
  predicate: () => boolean,
  timeoutMs = 2000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
