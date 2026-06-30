// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IMessageDiscoveryService } from '../../../../src/plugins/imessage/services/IMessageDiscoveryService';
import type { IMessageSyncStateRepository } from '../../../../src/plugins/imessage/repositories/IMessageSyncStateRepository';
import type { IMessageBridge } from '../../../../src/plugins/imessage/native/IMessageBridge';
import type {
  IMessageSyncState,
  IMessageSyncStateUpsert,
} from '../../../../src/plugins/imessage/types/IMessage.types';

/** In-memory stand-in for IMessageSyncStateRepository (only used methods). */
class FakeRepo {
  private byHandle = new Map<string, IMessageSyncState>();

  findByHandle(handle: string): IMessageSyncState | null {
    return this.byHandle.get(handle) ?? null;
  }
  findById(id: string): IMessageSyncState | null {
    for (const s of this.byHandle.values()) if (s.id === id) return s;
    return null;
  }
  getMaxSeenRowId(): number {
    let max = 0;
    for (const s of this.byHandle.values())
      max = Math.max(max, s.last_seen_rowid);
    return max;
  }
  upsert(state: IMessageSyncStateUpsert): void {
    this.byHandle.set(state.handle, {
      ...state,
      display_name: state.display_name ?? null,
      contact_id: state.contact_id ?? null,
      last_message_at: state.last_message_at ?? null,
      metadata: state.metadata ?? null,
      last_synced: 'now',
    } as IMessageSyncState);
  }
  markImported(id: string, contactId: string): void {
    const s = this.findById(id);
    if (s) {
      s.status = 'imported';
      s.contact_id = contactId;
    }
  }
  markIgnored(id: string): void {
    const s = this.findById(id);
    if (s) s.status = 'ignored';
  }
  listByStatus(status?: string): IMessageSyncState[] {
    return [...this.byHandle.values()].filter(
      (s) => !status || s.status === status
    );
  }
}

function makeBridge(handles: any[], connected = true): IMessageBridge {
  return {
    getStatus: () => ({ available: true, connected, reason: connected ? undefined : 'no access' }),
    listHandlesSince: vi.fn().mockReturnValue(handles),
  } as unknown as IMessageBridge;
}

const NO_DUPLICATE = {
  success: true,
  data: { contact: null, duplicates_found: [], requires_confirmation: false },
};

describe('IMessageDiscoveryService.syncDiscovery', () => {
  let repo: FakeRepo;

  beforeEach(() => {
    repo = new FakeRepo();
  });

  it('surfaces an unknown handle as a new suggestion', async () => {
    const bridge = makeBridge([
      { handle: '+14155551234', lastRowId: 10, messageCount: 5, lastMessageAt: 1_700_000_000_000 },
    ]);
    const contactWorkflow = { createContact: vi.fn().mockResolvedValue(NO_DUPLICATE) };
    const svc = new IMessageDiscoveryService(
      bridge,
      repo as unknown as IMessageSyncStateRepository,
      contactWorkflow
    );

    const result = await svc.syncDiscovery();

    expect(result.success).toBe(true);
    expect(result.data?.discovered).toBe(1);
    expect(result.data?.matchedExisting).toBe(0);
    // Dedup ran in check-only mode (no entity created during discovery).
    expect(contactWorkflow.createContact).toHaveBeenCalledWith(
      expect.objectContaining({ check_only: true })
    );
    const suggestions = svc.getSuggestions();
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].status).toBe('new');
    expect(suggestions[0].identifier_kind).toBe('phone');
    expect(suggestions[0].normalized_identifier).toBe('+14155551234');
  });

  it('records a handle that matches an existing contact as imported, not new', async () => {
    const bridge = makeBridge([
      { handle: 'jane@icloud.com', lastRowId: 20, messageCount: 3, lastMessageAt: null },
    ]);
    const contactWorkflow = {
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: {
          contact: null,
          duplicates_found: [{ id: 'existing-contact-1' }],
          requires_confirmation: true,
        },
      }),
    };
    const svc = new IMessageDiscoveryService(
      bridge,
      repo as unknown as IMessageSyncStateRepository,
      contactWorkflow
    );

    const result = await svc.syncDiscovery();

    expect(result.data?.discovered).toBe(0);
    expect(result.data?.matchedExisting).toBe(1);
    expect(svc.getSuggestions()).toHaveLength(0); // not surfaced as 'new'
    const imported = repo.listByStatus('imported');
    expect(imported).toHaveLength(1);
    expect(imported[0].contact_id).toBe('existing-contact-1');
  });

  it('keeps a previously ignored handle suppressed and advances its cursor', async () => {
    // Seed an ignored handle at rowid 5.
    repo.upsert({
      id: 'sync-1',
      handle: '+14155550000',
      normalized_identifier: '+14155550000',
      identifier_kind: 'phone',
      last_seen_rowid: 5,
      message_count: 1,
      status: 'ignored',
    });
    const bridge = makeBridge([
      { handle: '+14155550000', lastRowId: 50, messageCount: 9, lastMessageAt: null },
    ]);
    const contactWorkflow = { createContact: vi.fn().mockResolvedValue(NO_DUPLICATE) };
    const svc = new IMessageDiscoveryService(
      bridge,
      repo as unknown as IMessageSyncStateRepository,
      contactWorkflow
    );

    const result = await svc.syncDiscovery();

    expect(result.data?.skippedIgnored).toBe(1);
    expect(result.data?.discovered).toBe(0);
    // Dedup is never run for an already-ignored handle.
    expect(contactWorkflow.createContact).not.toHaveBeenCalled();
    const state = repo.findByHandle('+14155550000')!;
    expect(state.status).toBe('ignored');
    expect(state.last_seen_rowid).toBe(50); // cursor advanced
  });

  it('fails cleanly when the Messages database is not accessible', async () => {
    const bridge = makeBridge([], false);
    const contactWorkflow = { createContact: vi.fn() };
    const svc = new IMessageDiscoveryService(
      bridge,
      repo as unknown as IMessageSyncStateRepository,
      contactWorkflow
    );

    const result = await svc.syncDiscovery();
    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
  });
});

describe('IMessageDiscoveryService accept/ignore', () => {
  let repo: FakeRepo;

  beforeEach(() => {
    repo = new FakeRepo();
    repo.upsert({
      id: 'sug-1',
      handle: '+14155551234',
      normalized_identifier: '+14155551234',
      identifier_kind: 'phone',
      last_seen_rowid: 10,
      message_count: 2,
      status: 'new',
    });
  });

  it('accepting a suggestion creates a contact and links it', async () => {
    const contactWorkflow = {
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: { contact: { id: 'new-contact-9' }, duplicates_found: [] },
      }),
    };
    const svc = new IMessageDiscoveryService(
      makeBridge([]),
      repo as unknown as IMessageSyncStateRepository,
      contactWorkflow
    );

    const result = await svc.acceptSuggestion('sug-1');

    expect(result.success).toBe(true);
    expect(result.data?.contactId).toBe('new-contact-9');
    // The create call is a real creation (not check_only).
    expect(contactWorkflow.createContact).toHaveBeenCalledWith(
      expect.objectContaining({ create_relations: true })
    );
    expect(repo.findById('sug-1')?.status).toBe('imported');
    expect(repo.findById('sug-1')?.contact_id).toBe('new-contact-9');
  });

  it('ignoring a suggestion marks it ignored', () => {
    const svc = new IMessageDiscoveryService(
      makeBridge([]),
      repo as unknown as IMessageSyncStateRepository,
      { createContact: vi.fn() }
    );

    const result = svc.ignoreSuggestion('sug-1');
    expect(result.success).toBe(true);
    expect(repo.findById('sug-1')?.status).toBe('ignored');
  });

  it('returns an error when accepting an unknown suggestion', async () => {
    const svc = new IMessageDiscoveryService(
      makeBridge([]),
      repo as unknown as IMessageSyncStateRepository,
      { createContact: vi.fn() }
    );
    const result = await svc.acceptSuggestion('does-not-exist');
    expect(result.success).toBe(false);
  });
});
