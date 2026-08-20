// SPDX-License-Identifier: EUPL-1.2
/**
 * Electron-side endpoint of the broker bridge — Epic 64.
 *
 * `personalFlowBroker` is a launchd agent, not a renderer: it cannot call
 * `ipcRenderer.invoke`. So the main process listens on a second Unix socket in
 * the same App Group container (`personalflow-electron.sock`) and speaks the
 * same newline-delimited JSON-RPC 2.0 the broker speaks to extensions.
 *
 * Direction of travel:
 *
 *   extension → personalflow.sock (broker) → personalflow-electron.sock (here)
 *
 * The socket's existence *is* the "Electron is running" signal the broker
 * probes before deciding to forward or queue, so it is created late (after
 * services are ready) and unlinked on shutdown. Binding it earlier would make
 * the broker forward intents into a process that cannot serve them yet.
 *
 * Single-writer principle: this file performs no database access of its own —
 * it parses a frame and delegates to `executeExtensionIntent`.
 */
import { createServer, type Server, type Socket } from 'node:net';
import { chmodSync, existsSync, mkdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname } from 'node:path';
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import { executeExtensionIntent } from '../handlers/migrated/kg-extension-intent';
import type { ExtensionIntentHandlerServices } from '../handlers/migrated/extension-intent-services.types';
import { resolveAppGroupContainer } from './SMAppServiceRegistration';

/** JSON-RPC error codes shared with the Swift broker. */
export const JSON_RPC_ERRORS = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  SERVER_ERROR: -32000,
} as const;

/** The single method the broker calls on this socket. */
export const EXTENSION_INTENT_METHOD = 'kg:extension-intent';

/** Cap on a single frame; extensions send intents, not payload dumps. */
const MAX_FRAME_BYTES = 1024 * 1024;

interface JsonRpcRequest {
  jsonrpc?: unknown;
  method?: unknown;
  params?: unknown;
  id?: unknown;
}

export interface ExtensionIntentSocketServerOptions {
  /** Absolute socket path; defaults to the resolved App Group container. */
  socketPath?: string;
  services: ExtensionIntentHandlerServices;
  /** Injected for tests; defaults to the real intent execution path. */
  execute?: (
    services: ExtensionIntentHandlerServices,
    params: unknown
  ) => Promise<ServiceResult<Record<string, unknown>>>;
}

export class ExtensionIntentSocketServer {
  private server: Server | null = null;
  private readonly sockets = new Set<Socket>();
  private readonly options: ExtensionIntentSocketServerOptions;
  private readonly execute: NonNullable<
    ExtensionIntentSocketServerOptions['execute']
  >;

  private resolvedPath: string | null = null;

  constructor(options: ExtensionIntentSocketServerOptions) {
    this.options = options;
    this.execute = options.execute ?? executeExtensionIntent;
  }

  get socketPath(): string | null {
    return this.resolvedPath;
  }

  get isListening(): boolean {
    return this.server?.listening ?? false;
  }

  /** Number of broker connections currently open (diagnostics / tests). */
  get connectionCount(): number {
    return this.sockets.size;
  }

  /**
   * Binds the socket. Resolves to `false` (never throws) when the App Group
   * container is unavailable — extensions then simply find no Electron and
   * their intents queue in the broker, which is a degraded mode, not a crash
   * of the whole app.
   */
  async start(): Promise<boolean> {
    if (process.platform !== 'darwin') {
      logger.debug('Extension intent socket skipped: not macOS');
      return false;
    }
    if (this.isListening) return true;

    const socketPath = this.options.socketPath ?? this.defaultSocketPath();
    if (!socketPath) {
      logger.warn(
        'Extension intent socket not started: App Group container unavailable'
      );
      return false;
    }

    try {
      this.prepareSocketPath(socketPath);
    } catch (error) {
      logger.error('Could not prepare extension intent socket path', {
        socketPath,
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }

    const server = createServer((socket) => this.handleConnection(socket));
    server.on('error', (error) => {
      logger.error('Extension intent socket error', { error: error.message });
    });

    const listening = await new Promise<boolean>((resolve) => {
      server.once('error', () => resolve(false));
      server.listen(socketPath, () => resolve(true));
    });

    if (!listening) {
      this.server = null;
      return false;
    }

    // Owner-only: the App Group container is per-user, and only this user's
    // extensions have any business sending intents.
    try {
      chmodSync(socketPath, 0o600);
    } catch (error) {
      logger.warn('Could not tighten extension intent socket permissions', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    this.server = server;
    this.resolvedPath = socketPath;
    logger.info('Extension intent socket listening', { socketPath });
    return true;
  }

  /** Closes the socket; the broker reads that as "Electron is gone". */
  async stop(): Promise<void> {
    const server = this.server;
    const socketPath = this.resolvedPath;
    this.server = null;
    this.resolvedPath = null;

    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (socketPath && existsSync(socketPath)) {
      try {
        unlinkSync(socketPath);
      } catch (error) {
        logger.warn('Could not unlink extension intent socket', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  private defaultSocketPath(): string | null {
    const container = resolveAppGroupContainer();
    return container ? `${container}/personalflow-electron.sock` : null;
  }

  /**
   * Removes a stale socket file left by a crashed run (bind would fail with
   * EADDRINUSE otherwise) and makes sure the container directory exists.
   */
  private prepareSocketPath(socketPath: string): void {
    const directory = dirname(socketPath);
    if (!existsSync(directory)) {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
    }
    if (existsSync(socketPath)) {
      const stats = statSync(socketPath);
      if (!stats.isSocket()) {
        throw new Error(`${socketPath} exists and is not a socket`);
      }
      logger.warn('Removing stale extension intent socket', { socketPath });
      unlinkSync(socketPath);
    }
  }

  private handleConnection(socket: Socket): void {
    this.sockets.add(socket);
    socket.setEncoding('utf8');

    let buffer = '';
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      if (buffer.length > MAX_FRAME_BYTES) {
        this.respond(socket, null, {
          code: JSON_RPC_ERRORS.INVALID_REQUEST,
          message: 'Request frame too large',
        });
        socket.destroy();
        return;
      }

      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const frame = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (frame) void this.handleFrame(socket, frame);
        newline = buffer.indexOf('\n');
      }
    });

    socket.on('end', () => {
      // Serve a final unterminated frame so a client that closes without a
      // trailing newline still gets its answer.
      const frame = buffer.trim();
      buffer = '';
      if (frame) void this.handleFrame(socket, frame);
    });

    socket.on('error', (error) => {
      logger.debug('Extension intent connection error', {
        error: error.message,
      });
    });
    socket.on('close', () => {
      this.sockets.delete(socket);
    });
  }

  private async handleFrame(socket: Socket, frame: string): Promise<void> {
    let request: JsonRpcRequest;
    try {
      request = JSON.parse(frame) as JsonRpcRequest;
    } catch {
      this.respond(socket, null, {
        code: JSON_RPC_ERRORS.PARSE_ERROR,
        message: 'Parse error',
      });
      return;
    }

    const id = normalizeId(request.id);
    if (request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      this.respond(socket, id, {
        code: JSON_RPC_ERRORS.INVALID_REQUEST,
        message: 'Invalid Request',
      });
      return;
    }
    if (request.method !== EXTENSION_INTENT_METHOD) {
      this.respond(socket, id, {
        code: JSON_RPC_ERRORS.METHOD_NOT_FOUND,
        message: 'Method not found',
        data: { method: request.method },
      });
      return;
    }

    let result: ServiceResult<Record<string, unknown>>;
    try {
      result = await this.execute(this.options.services, request.params);
    } catch (error) {
      logger.error('Extension intent threw', {
        error: error instanceof Error ? error.message : String(error),
      });
      this.respond(socket, id, {
        code: JSON_RPC_ERRORS.INTERNAL_ERROR,
        message: 'Internal error',
      });
      return;
    }

    if (result.success) {
      this.write(socket, {
        jsonrpc: '2.0',
        id,
        result: { success: true, ...(result.data ?? {}) },
      });
      return;
    }

    this.respond(socket, id, {
      code: errorCodeFor(result.code),
      message: result.error ?? 'Extension intent failed',
      data: result.metadata ?? undefined,
    });
  }

  private respond(
    socket: Socket,
    id: string | number | null,
    error: { code: number; message: string; data?: unknown }
  ): void {
    this.write(socket, { jsonrpc: '2.0', id, error });
  }

  private write(socket: Socket, payload: unknown): void {
    if (socket.destroyed) return;
    socket.write(`${JSON.stringify(payload)}\n`);
  }
}

function normalizeId(id: unknown): string | number | null {
  return typeof id === 'string' || typeof id === 'number' ? id : null;
}

/**
 * Maps the service layer's string codes onto JSON-RPC numeric codes so the
 * extension sees a contract-shaped error rather than an app-specific string.
 */
export function errorCodeFor(code: string | number | undefined): number {
  if (typeof code === 'number') return code;
  switch (code) {
    case 'INVALID_INTENT':
    case 'UNKNOWN_INTENT':
      return JSON_RPC_ERRORS.METHOD_NOT_FOUND;
    case 'INVALID_PARAMS':
    case 'INVALID_PAYLOAD':
      return JSON_RPC_ERRORS.INVALID_PARAMS;
    case 'INTERNAL_ERROR':
      return JSON_RPC_ERRORS.INTERNAL_ERROR;
    default:
      // NOT_FOUND, SERVICE_UNAVAILABLE, CREATE_FAILED, … are application-level
      // failures: -32000 "Server error" per the RPC contract.
      return JSON_RPC_ERRORS.SERVER_ERROR;
  }
}
