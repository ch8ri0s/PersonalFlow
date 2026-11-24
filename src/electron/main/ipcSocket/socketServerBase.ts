// SPDX-License-Identifier: EUPL-1.2
/**
 * A Unix-socket listener with connection tracking, shared by Electron main's
 * local sockets. It binds a filesystem path only (there is no port parameter
 * on purpose), and on close destroys every connection and unlinks the socket
 * file. Permissions are the caller's job: the process-wide umask is never
 * touched (other threads may be creating files at the same moment).
 */
import { createServer, type Server, type Socket } from 'node:net';
import { unlinkSocketFile } from './socketEndpoint';

export interface LocalSocketListenerOptions {
  /** Absolute socket path. */
  socketPath: string;
  /** Called for every accepted connection, after it is tracked. */
  onConnection: (socket: Socket) => void;
  /** Called for server-level errors after a successful bind. */
  onError?: (error: Error) => void;
  /**
   * Keep a connection writable after the peer ends its side, so a reply to
   * its last frame can still be sent. The caller then ends the socket.
   */
  allowHalfOpen?: boolean;
}

export class LocalSocketListener {
  private server: Server | null = null;
  /** Set once `server.close()` was called; resolves when it completes. */
  private serverClosed: Promise<void> | null = null;
  private readonly sockets = new Set<Socket>();
  private readonly options: LocalSocketListenerOptions;

  constructor(options: LocalSocketListenerOptions) {
    this.options = options;
  }

  get socketPath(): string {
    return this.options.socketPath;
  }

  get isListening(): boolean {
    return this.server?.listening ?? false;
  }

  /** Number of connections currently open. */
  get connectionCount(): number {
    return this.sockets.size;
  }

  /** What the OS bound: always a path string for this listener. */
  address(): string | null {
    const address = this.server?.address();
    return typeof address === 'string' ? address : null;
  }

  /** The open connections (a copy). */
  connections(): Socket[] {
    return [...this.sockets];
  }

  /**
   * Binds the path. Resolves `true` once listening, `false` when the bind
   * fails (the error is passed to `onError`). Never throws.
   */
  async listen(): Promise<boolean> {
    if (this.isListening) return true;

    const server = createServer(
      { allowHalfOpen: this.options.allowHalfOpen ?? false },
      (socket) => this.track(socket)
    );
    const listening = await new Promise<boolean>((resolve) => {
      const onBindError = (error: Error): void => {
        this.options.onError?.(error);
        resolve(false);
      };
      server.once('error', onBindError);
      server.listen({ path: this.options.socketPath, exclusive: true }, () => {
        server.off('error', onBindError);
        resolve(true);
      });
    });

    if (!listening) return false;
    server.on('error', (error) => this.options.onError?.(error));
    this.server = server;
    return true;
  }

  /**
   * Stops accepting new connections and leaves the open ones alone (Story
   * 70.6: access-off drains them first). {@link close} still destroys them.
   */
  stopAccepting(): void {
    if (!this.server || this.serverClosed) return;
    const server = this.server;
    this.serverClosed = new Promise<void>((resolve) =>
      server.close(() => resolve())
    );
  }

  /** Destroys every connection, closes the server and unlinks the socket. */
  async close(): Promise<void> {
    this.stopAccepting();
    const closed = this.serverClosed;
    this.server = null;
    this.serverClosed = null;

    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();

    if (closed) await closed;
    unlinkSocketFile(this.options.socketPath);
  }

  private track(socket: Socket): void {
    this.sockets.add(socket);
    socket.on('close', () => {
      this.sockets.delete(socket);
    });
    this.options.onConnection(socket);
  }
}
