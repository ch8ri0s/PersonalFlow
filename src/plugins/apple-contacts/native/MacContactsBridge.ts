// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';
import { logger } from '../../../utils/logger';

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
}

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
  private pending = new Map<
    string,
    { resolve: (v: any) => void; reject: (e: any) => void }
  >();
  private lastAuthorized = false;
  private stdoutBuffer = '';

  private resolveHelperPath(): string | null {
    try {
      const candidates: string[] = [];
      // 1) Production: within app bundle resources
      if (process.resourcesPath) {
        candidates.push(path.join(process.resourcesPath, 'ContactsHelper'));
      }
      // 2) Dev: SwiftPM build outputs (arm64/x86_64 and generic)
      const devRoots = [
        path.join(
          process.cwd(),
          'native',
          'mac',
          'ContactsHelper',
          '.build',
          'arm64-apple-macosx',
          'release',
          'ContactsHelper'
        ),
        path.join(
          process.cwd(),
          'native',
          'mac',
          'ContactsHelper',
          '.build',
          'x86_64-apple-macosx',
          'release',
          'ContactsHelper'
        ),
        path.join(
          process.cwd(),
          'native',
          'mac',
          'ContactsHelper',
          '.build',
          'release',
          'ContactsHelper'
        ),
      ];
      candidates.push(...devRoots);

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
      const rec = await this.call<MacContactRecord>('getById', { id });
      return rec || null;
    } catch {
      return null;
    }
  }

  async getChanges(sinceToken?: string): Promise<{
    contacts: MacContactRecord[];
    deletes: string[];
    nextToken?: string;
  }> {
    if (!(await this.getStatus()).authorized)
      return { contacts: [], deletes: [] };
    try {
      const result = await this.call<{
        contacts: MacContactRecord[];
        deletes: string[];
        nextToken?: string;
      }>('getChanges', { sinceToken });
      return result || { contacts: [], deletes: [] };
    } catch {
      return { contacts: [], deletes: [] };
    }
  }

  // New write capabilities for two-way sync
  async create(
    contact: Omit<MacContactRecord, 'id'>
  ): Promise<MacContactRecord | null> {
    if (!(await this.getStatus()).authorized) return null;
    try {
      const created = await this.call<MacContactRecord>('create', { contact });
      return created || null;
    } catch (error) {
      logger.error('Failed to create Apple Contact', { error });
      return null;
    }
  }

  async update(
    id: string,
    contact: Partial<MacContactRecord>
  ): Promise<MacContactRecord | null> {
    if (!(await this.getStatus()).authorized) return null;
    try {
      const updated = await this.call<MacContactRecord>('update', {
        id,
        fields: contact,
      });
      return updated || null;
    } catch (error) {
      logger.error('Failed to update Apple Contact', { id, error });
      return null;
    }
  }

  async delete(id: string): Promise<boolean> {
    if (!(await this.getStatus()).authorized) return false;
    try {
      const result = await this.call<{ success: boolean }>('delete', { id });
      return result?.success || false;
    } catch (error) {
      logger.error('Failed to delete Apple Contact', { id, error });
      return false;
    }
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
