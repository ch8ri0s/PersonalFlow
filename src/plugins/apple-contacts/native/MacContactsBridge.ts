// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import {
  emptyChanges,
  fetchChangesWithFallback,
  parseHelperChangeResult,
  type HelperChangeResult,
  type MacContactsChanges,
} from './helpers/change-history';

export interface MacContactsStatus {
  platform: NodeJS.Platform;
  supported: boolean;
  authorized: boolean;
  connected: boolean;
  permission?: 'authorized' | 'denied' | 'restricted' | 'notDetermined';
  error?: string;
}

export interface MacContactRecord {
  id: string;
  first_name?: string;
  last_name?: string;
  organization?: string;
  job_title?: string;
  methods?: Array<{
    method_type: 'email' | 'phone' | 'address' | 'social' | 'meeting';
    subtype?: string | null;
    value: string;
    is_primary?: boolean;
  }>;
  // Story 53.7 AC2: WRITE-ONLY field-map payload for `update()`/`create()`,
  // matching what the Swift helper's `applyFields()` reads under
  // `fields.emails`/`fields.phones` (main.swift) -- `{label, value}[]`. NOT
  // the shape these appear in on read (that's `methods` above); the wire
  // protocol is asymmetric between read and write for this family. Postal
  // addresses are write-capable too (`applyFields`'s `fields.addresses`,
  // mirroring the Swift `AddressEntry` struct) but have no TS type here yet
  // -- nothing in this codebase computes a desired-addresses diff today (see
  // `AppleContactsWriteBack.ts` `computeContactMethodsDiff` doc comment).
  emails?: Array<{ label: string; value: string }>;
  phones?: Array<{ label: string; value: string }>;
}

// Change-history wire types + mapping live in ./helpers/change-history
// (pinned to the Swift helper's ChangeResult/ChangeEvent structs).
export type {
  MacContactsChangeEvent,
  MacContactsChanges,
} from './helpers/change-history';

interface RpcRequest {
  id: string;
  method:
    | 'status'
    | 'authorize'
    | 'list'
    | 'search'
    | 'getById'
    | 'getChanges'
    | 'create'
    | 'update'
    | 'delete'
    | 'bulkImport'
    | 'bulkExport'
    | 'getGroups';
  params?: Record<string, any>;
}

interface RpcResponse<T = unknown> {
  id: string;
  success: boolean;
  data?: T;
  error?: string;
}

export class MacContactsBridge {
  private static instance: MacContactsBridge | null = null;
  static getInstance(): MacContactsBridge {
    if (!this.instance) this.instance = new MacContactsBridge();
    return this.instance;
  }

  private enabled = false;
  private helper?: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<
    string,
    { resolve: (v: any) => void; reject: (e: any) => void }
  >();
  private lastAuthorized = false;
  private stdoutBuffer = '';

  private resolveHelperPath(injectCandidates?: string[]): string | null {
    try {
      const candidates =
        injectCandidates ?? MacContactsBridge.defaultHelperCandidates();

      for (const p of candidates) {
        if (fs.existsSync(p)) {
          try {
            // Ensure executable bit (best-effort)
            fs.chmodSync(p, 0o755);
          } catch {
            // Ignore chmod errors - not critical
          }
          return p;
        }
      }
      logger.warn(
        'MacContactsBridge: ContactsHelper not found. Checked candidates:',
        { candidates }
      );
      return null;
    } catch (e) {
      logger.error('MacContactsBridge: error resolving helper path', {
        error: e instanceof Error ? e.message : String(e),
      });
      return null;
    }
  }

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

  private ensureHelper(): void {
    if (this.helper) return;
    const helperPath = this.resolveHelperPath();
    if (!helperPath) {
      logger.warn(
        'MacContactsBridge: helper path not resolved; cannot enable native contacts'
      );
      return;
    }
    try {
      this.helper = spawn(helperPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
      this.helper.stdout.on('data', (buf) => this.onStdout(buf));
      this.helper.stderr.on('data', (buf) =>
        logger.warn('ContactsHelper stderr: ' + buf.toString())
      );
      this.helper.on('error', (err) => {
        logger.error('ContactsHelper spawn error', {
          error: err instanceof Error ? err.message : String(err),
          helperPath,
        });
      });
      this.helper.on('exit', (code, signal) => {
        logger.warn('ContactsHelper exited', { code, signal });
        this.helper = undefined;
        this.stdoutBuffer = '';
        for (const [, entry] of this.pending) {
          entry.reject(
            new Error(`ContactsHelper exited (code=${code}, signal=${signal})`)
          );
        }
        this.pending.clear();
      });
      logger.info('ContactsHelper spawned', { helperPath });
    } catch (e: any) {
      logger.error('Failed to spawn ContactsHelper', {
        error: e?.message || String(e),
        helperPath,
      });
    }
  }

  private onStdout(buf: Buffer): void {
    this.stdoutBuffer += buf.toString();
    const parts = this.stdoutBuffer.split(/\r?\n/);
    // Keep the last (possibly incomplete) chunk in the buffer
    this.stdoutBuffer = parts.pop() ?? '';
    for (const line of parts) {
      if (!line) continue;
      try {
        const msg = JSON.parse(line) as RpcResponse;
        const pending = this.pending.get(msg.id);
        if (pending) {
          this.pending.delete(msg.id);
          if (msg.success) pending.resolve(msg.data);
          else pending.reject(new Error(msg.error || 'Unknown error'));
        }
      } catch {
        logger.warn('ContactsHelper invalid JSON', {
          line: line.slice(0, 200),
        });
      }
    }
  }

  private async call<T = any>(
    method: RpcRequest['method'],
    params?: Record<string, any>,
    timeoutMs = 30000
  ): Promise<T> {
    this.ensureHelper();
    if (!this.helper) throw new Error('ContactsHelper not available');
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
          resolve(v);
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

  async enable(): Promise<MacContactsStatus> {
    if (process.platform !== 'darwin') {
      return {
        platform: process.platform,
        supported: false,
        authorized: false,
        connected: false,
        permission: 'notDetermined',
        error: 'Not macOS',
      };
    }
    this.enabled = true;
    try {
      // Proactively request authorization (one-time prompt)
      const auth = await this.call<{
        authorized: boolean;
        connected: boolean;
        permission?: string;
      }>('authorize');
      this.lastAuthorized = !!auth.authorized;
      return {
        platform: process.platform,
        supported: true,
        authorized: this.lastAuthorized,
        connected: this.lastAuthorized,
        permission:
          (auth.permission as MacContactsStatus['permission']) ??
          (this.lastAuthorized ? 'authorized' : 'notDetermined'),
      };
    } catch (e: any) {
      logger.error('MacContactsBridge enable error', {
        error: e?.message || String(e),
      });
      return {
        platform: process.platform,
        supported: true,
        authorized: false,
        connected: false,
        permission: 'notDetermined',
        error: 'Helper unavailable',
      };
    }
  }

  async disable(): Promise<MacContactsStatus> {
    this.enabled = false;
    if (this.helper) {
      try {
        this.helper.kill();
      } catch {
        // Ignore kill errors - process might already be dead
      }
      this.helper = undefined;
    }
    this.lastAuthorized = false;
    return this.getStatus();
  }

  async getStatus(): Promise<MacContactsStatus> {
    const supported = process.platform === 'darwin';
    if (!supported) {
      return {
        platform: process.platform,
        supported: false,
        authorized: false,
        connected: false,
      };
    }
    if (!this.enabled) {
      // Even when not enabled, query the helper to detect already-granted
      // OS-level permission. This handles the case where the auto-reconnect
      // flag (macContacts.connected) is missing but permission was previously
      // granted by the user.
      try {
        this.ensureHelper();
        if (this.helper) {
          const data = await this.call<{
            authorized: boolean;
            connected: boolean;
            permission?: string;
          }>('status', undefined, 5000);
          if (data.authorized) {
            // Permission already granted — auto-enable the bridge
            logger.info(
              'MacContactsBridge: OS permission already granted, auto-enabling bridge'
            );
            this.enabled = true;
            this.lastAuthorized = true;
            return {
              platform: process.platform,
              supported,
              authorized: true,
              connected: true,
              permission: 'authorized',
            };
          }
          // Not authorized — kill the helper we just spawned to avoid a
          // resource leak. The bridge stays disabled.
          try {
            this.helper.kill();
          } catch {
            // Ignore kill errors
          }
          this.helper = undefined;
        }
      } catch {
        // Non-fatal — fall through to lastAuthorized
      }
      return {
        platform: process.platform,
        supported,
        authorized: this.lastAuthorized,
        connected: false,
      };
    }
    try {
      const data = await this.call<{
        authorized: boolean;
        connected: boolean;
        permission?: string;
      }>('status');
      // If helper transiently fails or reports unauthorized, fall back to last known
      const authorized =
        typeof data.authorized === 'boolean'
          ? data.authorized
          : this.lastAuthorized;
      this.lastAuthorized = authorized;
      return {
        platform: process.platform,
        supported,
        authorized: this.lastAuthorized,
        connected: this.lastAuthorized,
        permission:
          (data.permission as MacContactsStatus['permission']) ??
          (this.lastAuthorized ? 'authorized' : 'notDetermined'),
      };
    } catch (e: any) {
      // On error, do not flip to disconnected if we were authorized before
      return {
        platform: process.platform,
        supported,
        authorized: this.lastAuthorized,
        connected: this.lastAuthorized,
        error: e?.message || 'Error',
      };
    }
  }

  async list(params?: {
    limit?: number;
    offset?: number;
  }): Promise<MacContactRecord[]> {
    if (!(await this.getStatus()).authorized) return [];
    const data = await this.call<MacContactRecord[]>('list', params);
    return Array.isArray(data) ? data : [];
  }

  async search(query: string): Promise<MacContactRecord[]> {
    if (!query || !(await this.getStatus()).authorized) return [];
    try {
      const data = await this.call<MacContactRecord[]>('search', { query });
      return Array.isArray(data) ? data : [];
    } catch {
      const all = await this.list();
      const q = query.toLowerCase();
      return all.filter(
        (c) =>
          (c.first_name || '').toLowerCase().includes(q) ||
          (c.last_name || '').toLowerCase().includes(q) ||
          (c.organization || '').toLowerCase().includes(q)
      );
    }
  }

  async getById(id: string): Promise<MacContactRecord | null> {
    if (!(await this.getStatus()).authorized) return null;
    try {
      return (await this.call<MacContactRecord>('getById', { id })) || null;
    } catch {
      return null;
    }
  }

  /**
   * Fetch contact changes from the Swift helper.
   *
   * Wire contract (source of truth: `handleGetChanges` in
   * native/mac/ContactsHelper/Sources/main.swift):
   * - Request param is `token` (base64 archived CNChangeHistory token).
   *   No/empty token makes the helper perform a full sync.
   * - Response carries the NEW token in `token` (not `nextToken`), plus
   *   `full_sync`, `changes` (incremental) and `contacts` (full sync).
   *
   * If the helper rejects an incremental request (expired/invalid token,
   * `CNChangeHistoryFetchRequest` unavailable on the OS), retry once without
   * a token so the helper answers with a clean full resync.
   */
  async getChanges(sinceToken?: string): Promise<MacContactsChanges> {
    if (!(await this.getStatus()).authorized) return emptyChanges();
    return fetchChangesWithFallback({
      fetch: (token) => this.fetchChanges(token),
      sinceToken,
    });
  }

  /** Single RPC round-trip for getChanges; maps the helper payload to the normalized shape. */
  private async fetchChanges(sinceToken?: string): Promise<MacContactsChanges> {
    const raw = await this.call<HelperChangeResult>(
      'getChanges',
      // Helper reads params["token"] — nil/empty means full sync.
      sinceToken ? { token: sinceToken } : undefined
    );
    return parseHelperChangeResult(raw);
  }

  // New write capabilities for two-way sync. `options.transactionAuthor`
  // (Story 53.5 AC3) is forwarded to the Swift helper, which sets
  // `CNSaveRequest.transactionAuthor` when present -- write-side echo
  // suppression, paired with the 53.4 fetch-side
  // `excludedTransactionAuthors`. Optional/additive: existing callers that
  // don't pass it keep the prior (untagged) behavior.
  // Shared authorized-guard + RPC + error-logging for the write methods; null
  // on unauthorized/failure so each caller maps its own fallback. DRYs the
  // triplicated boilerplate to keep this file within max-lines after the merge.
  private async authorizedWrite<T>(
    method: RpcRequest['method'],
    params: Record<string, unknown>,
    failMessage: string,
    logContext: Record<string, unknown> = {}
  ): Promise<T | null> {
    if (!(await this.getStatus()).authorized) return null;
    try {
      return (await this.call<T>(method, params)) || null;
    } catch (error) {
      logger.error(failMessage, { ...logContext, error });
      return null;
    }
  }

  async create(
    contact: Omit<MacContactRecord, 'id'>,
    options?: { transactionAuthor?: string }
  ): Promise<MacContactRecord | null> {
    return this.authorizedWrite<MacContactRecord>(
      'create',
      { contact, transactionAuthor: options?.transactionAuthor },
      'Failed to create Apple Contact'
    );
  }

  async update(
    id: string,
    contact: Partial<MacContactRecord>,
    options?: { transactionAuthor?: string }
  ): Promise<MacContactRecord | null> {
    return this.authorizedWrite<MacContactRecord>(
      'update',
      { id, fields: contact, transactionAuthor: options?.transactionAuthor },
      'Failed to update Apple Contact',
      { id }
    );
  }

  async delete(
    id: string,
    options?: { transactionAuthor?: string }
  ): Promise<boolean> {
    const result = await this.authorizedWrite<{ success: boolean }>(
      'delete',
      { id, transactionAuthor: options?.transactionAuthor },
      'Failed to delete Apple Contact',
      { id }
    );
    return result?.success || false;
  }

  async bulkImport(params?: {
    limit?: number;
    offset?: number;
    groupId?: string;
  }): Promise<{
    contacts: MacContactRecord[];
    total: number;
    hasMore: boolean;
  }> {
    if (!(await this.getStatus()).authorized) {
      return { contacts: [], total: 0, hasMore: false };
    }
    try {
      const result = await this.call<{
        contacts: MacContactRecord[];
        total: number;
        hasMore: boolean;
      }>('bulkImport', params);
      return result || { contacts: [], total: 0, hasMore: false };
    } catch (error) {
      logger.error('Failed to bulk import Apple Contacts', { error });
      return { contacts: [], total: 0, hasMore: false };
    }
  }

  async bulkExport(contacts: MacContactRecord[]): Promise<{
    success: boolean;
    exported: number;
    failed: number;
    errors?: string[];
  }> {
    if (!(await this.getStatus()).authorized) {
      return { success: false, exported: 0, failed: contacts.length };
    }
    try {
      const result = await this.call<{
        success: boolean;
        exported: number;
        failed: number;
        errors?: string[];
      }>('bulkExport', { contacts });
      return result || { success: false, exported: 0, failed: contacts.length };
    } catch (error) {
      logger.error('Failed to bulk export to Apple Contacts', { error });
      return { success: false, exported: 0, failed: contacts.length };
    }
  }

  async getGroups(): Promise<
    Array<{ id: string; name: string; count: number }>
  > {
    if (!(await this.getStatus()).authorized) return [];
    try {
      const groups =
        await this.call<Array<{ id: string; name: string; count: number }>>(
          'getGroups'
        );
      return groups || [];
    } catch (error) {
      logger.error('Failed to get Apple Contact groups', { error });
      return [];
    }
  }
}
