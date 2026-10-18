// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Real, darwin-only bridge to the Story 53.4 CNChangeHistory native
 * capability. Speaks the SAME JSON-RPC-over-stdio protocol as
 * `MacContactsBridge` (same wire framing, same helper binary), but a
 * SEPARATE RPC method (`getChangeHistory` / `watchChanges` /
 * `unwatchChanges`) with its own typed, per-container wire shape -- kept
 * side-by-side with the legacy `getChanges` method so the live
 * `MacContactsChangeDetector` consumer (unified-contact identity) is
 * untouched by this story. See the Task-0 rationale in
 * native/mac/ContactsHelper/Sources/main.swift.
 *
 * Runs its own ContactsHelper subprocess rather than sharing
 * `MacContactsBridge`'s singleton/process -- this story only wires the raw
 * capability; whether Story 53.5 shares a single subprocess between the two
 * bridges is an integration decision left to that story (noted here so it
 * isn't silently assumed).
 *
 * @module plugins/apple-contacts/native/AppleChangeHistoryBridge
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { logger } from '../../../utils/logger';
import { MockAppleChangeHistoryBridge } from './MockAppleChangeHistoryBridge';
import type {
  AppleChangeHistoryBridge as IAppleChangeHistoryBridge,
  AppleChangeHistoryErrorCode,
  AppleChangeHistoryFetchResult,
} from './AppleChangeHistoryBridge.types';

const KNOWN_ERROR_CODES: ReadonlySet<AppleChangeHistoryErrorCode> = new Set([
  'change-history-expired',
  'invalid-anchor',
  'unavailable',
]);

function isKnownErrorCode(
  message: string
): message is AppleChangeHistoryErrorCode {
  return (KNOWN_ERROR_CODES as ReadonlySet<string>).has(message);
}

type RpcMethod =
  'authorize' | 'getChangeHistory' | 'watchChanges' | 'unwatchChanges';

interface RpcRequest {
  id: string;
  method: RpcMethod;
  params?: Record<string, unknown>;
}

/** Either a keyed response (`id` present) or an unsolicited notification line. */
interface RpcLine {
  id?: string;
  success?: boolean;
  data?: unknown;
  error?: string;
  notification?: string;
}

export class AppleChangeHistoryBridge
  extends EventEmitter
  implements IAppleChangeHistoryBridge
{
  private helper?: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<
    string,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  /**
   * P6: `StringDecoder` (not `buf.toString()` per chunk) so a multi-byte
   * UTF-8 sequence (accented names, emoji) split across two `data` chunks by
   * the OS pipe buffer is reassembled correctly instead of each half being
   * decoded independently into replacement/mangled characters.
   */
  private stdoutDecoder = new StringDecoder('utf8');
  private stdoutBuffer = '';
  private watching = false;

  private static defaultHelperCandidates(): string[] {
    const candidates: string[] = [];
    if (process.resourcesPath) {
      candidates.push(path.join(process.resourcesPath, 'ContactsHelper'));
    }
    const swiftBuild = path.join(
      process.cwd(),
      'native',
      'mac',
      'ContactsHelper',
      '.build'
    );
    candidates.push(
      path.join(swiftBuild, 'arm64-apple-macosx', 'release', 'ContactsHelper'),
      path.join(swiftBuild, 'x86_64-apple-macosx', 'release', 'ContactsHelper'),
      path.join(swiftBuild, 'release', 'ContactsHelper')
    );
    return candidates;
  }

  private resolveHelperPath(): string | null {
    for (const candidate of AppleChangeHistoryBridge.defaultHelperCandidates()) {
      if (fs.existsSync(candidate)) {
        try {
          // Owner-only exec (rwx------): this first-party helper is only ever
          // spawned by the owning app process, so group/other bits are
          // unnecessary and looser than needed (SonarQube S2612).
          fs.chmodSync(candidate, 0o700);
        } catch {
          // best-effort -- not critical if this fails
        }
        return candidate;
      }
    }
    logger.warn(
      'AppleChangeHistoryBridge: ContactsHelper not found on any candidate path'
    );
    return null;
  }

  private ensureHelper(): void {
    if (this.helper) return;
    if (process.platform !== 'darwin') return;
    const helperPath = this.resolveHelperPath();
    if (!helperPath) return;
    try {
      const child = spawn(helperPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
      this.helper = child;
      child.stdout.on('data', (buf: Buffer) => {
        // A helper already replaced (stopWatching's kill fallback) must not
        // feed the bridge: its observer could still ping 'changed'.
        if (this.helper === child) this.onStdout(buf);
      });
      child.stderr.on('data', (buf: Buffer) =>
        logger.warn('ContactsHelper (change-history) stderr: ' + buf.toString())
      );
      child.on('error', (err) => {
        logger.error('AppleChangeHistoryBridge: helper spawn error', {
          error: err instanceof Error ? err.message : String(err),
          helperPath,
        });
      });
      child.on('exit', (code, signal) => {
        logger.warn('AppleChangeHistoryBridge: helper exited', {
          code,
          signal,
        });
        // A helper that was already killed and replaced must not tear down its
        // successor's state or reject the successor's pending calls.
        if (this.helper !== child) return;
        this.helper = undefined;
        this.stdoutBuffer = '';
        this.stdoutDecoder = new StringDecoder('utf8');
        this.watching = false;
        for (const [, entry] of this.pending) {
          entry.reject(
            new Error(`ContactsHelper exited (code=${code}, signal=${signal})`)
          );
        }
        this.pending.clear();
      });
    } catch (e) {
      logger.error('AppleChangeHistoryBridge: failed to spawn helper', {
        error: e instanceof Error ? e.message : String(e),
        helperPath,
      });
    }
  }

  private onStdout(buf: Buffer): void {
    // P6: `StringDecoder.write()` holds back any trailing incomplete
    // multi-byte sequence until the next chunk completes it, instead of
    // `buf.toString()` decoding each chunk in isolation (which mangles a
    // UTF-8 character split across a chunk boundary into replacement bytes).
    this.stdoutBuffer += this.stdoutDecoder.write(buf);
    const parts = this.stdoutBuffer.split(/\r?\n/);
    this.stdoutBuffer = parts.pop() ?? '';
    for (const line of parts) {
      if (!line) continue;
      let msg: RpcLine;
      try {
        msg = JSON.parse(line) as RpcLine;
      } catch {
        logger.warn('AppleChangeHistoryBridge: invalid JSON from helper', {
          line: line.slice(0, 200),
        });
        continue;
      }
      // AC6: unsolicited "changed" notification -- a wake-up ping, no state.
      if (msg.notification === 'changed') {
        this.emit('changed');
        continue;
      }
      if (!msg.id) continue;
      const pendingEntry = this.pending.get(msg.id);
      if (!pendingEntry) continue;
      this.pending.delete(msg.id);
      if (msg.success) pendingEntry.resolve(msg.data);
      else pendingEntry.reject(new Error(msg.error || 'Unknown error'));
    }
  }

  private call<T = unknown>(
    method: RpcMethod,
    params?: Record<string, unknown>,
    timeoutMs = 30000
  ): Promise<T> {
    this.ensureHelper();
    if (!this.helper) {
      return Promise.reject(new Error('ContactsHelper not available'));
    }
    const id = randomUUID();
    const req: RpcRequest = { id, method, params };
    const json = JSON.stringify(req) + '\n';
    const result = new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new Error(
            `ContactsHelper RPC '${method}' timed out after ${timeoutMs}ms`
          )
        );
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v as T);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
    });
    this.helper.stdin.write(json, 'utf8');
    return result;
  }

  /** Spawns the helper, authorizes, and starts the CNContactStoreDidChange watch (AC6). */
  async enable(): Promise<void> {
    if (process.platform !== 'darwin') return;
    await this.call('authorize');
    await this.call('watchChanges');
    this.watching = true;
  }

  /**
   * DW-260: stops the native CNContactStoreDidChange observer and keeps
   * everything else. Unlike {@link disable}, every `changed` listener stays
   * attached (the plugin's wake-up ping included), so a later `enable()`
   * resumes the watch. If `unwatchChanges` fails or times out, the helper is
   * killed: the observer lives in that process, so killing it is the stop
   * that cannot fail. The next RPC respawns it. A no-op when not watching.
   * Never throws.
   */
  async stopWatching(): Promise<void> {
    if (!this.watching || !this.helper) {
      this.watching = false;
      return;
    }
    try {
      await this.call('unwatchChanges', undefined, 5000);
    } catch (error) {
      logger.warn(
        'AppleChangeHistoryBridge: unwatchChanges failed; stopping the helper',
        { error: error instanceof Error ? error.message : String(error) }
      );
      this.killHelper();
    }
    this.watching = false;
  }

  /**
   * Kill the helper subprocess (if any) and forget it. Its exit handler skips
   * a helper that is no longer `this.helper`, so the cleanup it would have
   * done runs here: drop its half-read output, which would otherwise prefix
   * the next helper's first reply, and fail its pending calls now instead of
   * at their timeouts.
   */
  private killHelper(): void {
    const child = this.helper;
    if (!child) return;
    this.helper = undefined;
    try {
      child.kill();
    } catch {
      // already dead
    }
    this.stdoutBuffer = '';
    this.stdoutDecoder = new StringDecoder('utf8');
    for (const [, entry] of this.pending) {
      entry.reject(new Error('ContactsHelper stopped'));
    }
    this.pending.clear();
  }

  /**
   * Stops the native observer and tears down the subprocess (Task 2.2 -- no
   * leaked observers across enable/disable cycles).
   */
  async disable(): Promise<void> {
    if (this.watching && this.helper) {
      try {
        await this.call('unwatchChanges', undefined, 5000);
      } catch {
        // best-effort -- killing the process below still reclaims the observer
      }
    }
    this.watching = false;
    this.killHelper();
    this.removeAllListeners('changed');
  }

  async getChanges(
    sinceToken?: string
  ): Promise<AppleChangeHistoryFetchResult> {
    if (process.platform !== 'darwin') {
      return { events: [], new_token: null };
    }
    try {
      return await this.call<AppleChangeHistoryFetchResult>(
        'getChangeHistory',
        sinceToken ? { token: sinceToken } : undefined
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (isKnownErrorCode(message)) {
        return { error: message };
      }
      throw error;
    }
  }
}

/**
 * Platform-gated selection (Task 3.3), mirroring `MacContactsBridge`'s darwin
 * guard: real subprocess-backed bridge on macOS, scriptable mock everywhere
 * else (and in all unit tests, per project rule -- native-module-free).
 */
export function createAppleChangeHistoryBridge(): IAppleChangeHistoryBridge {
  if (process.platform === 'darwin') {
    return new AppleChangeHistoryBridge();
  }
  return new MockAppleChangeHistoryBridge();
}
