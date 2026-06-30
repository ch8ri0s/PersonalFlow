// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { IMessageConnector } from '../../../../src/plugins/imessage/connector/IMessageConnector';
import type { IMessageSyncService } from '../../../../src/plugins/imessage/services/IMessageSyncService';

function makeSyncService(connected: boolean): IMessageSyncService {
  return {
    getStatus: vi.fn().mockResolvedValue({
      success: true,
      data: { available: true, connected, reason: connected ? undefined : 'no access' },
    }),
    sync: vi.fn().mockResolvedValue({
      success: true,
      data: { processed: 3, discovered: 2, matchedExisting: 1, skippedIgnored: 0, errors: 0 },
    }),
  } as unknown as IMessageSyncService;
}

describe('IMessageConnector', () => {
  it('advertises the reserved messaging source type, read-only', () => {
    const connector = new IMessageConnector(makeSyncService(true));
    expect(connector.metadata.name).toBe('imessage');
    expect(connector.metadata.sourceType).toBe('messaging');
    expect(connector.metadata.capabilities.supportsBidirectionalSync).toBe(false);
    expect(connector.metadata.capabilities.supportsIncrementalSync).toBe(true);
  });

  it('reports authenticated only when the Messages DB is readable', async () => {
    expect(await new IMessageConnector(makeSyncService(true)).isAuthenticated('x')).toBe(true);
    expect(await new IMessageConnector(makeSyncService(false)).isAuthenticated('x')).toBe(false);
  });

  it('fetchData runs a discovery sync and reports the processed count', async () => {
    const connector = new IMessageConnector(makeSyncService(true));
    const result = await connector.fetchData({ integrationId: 'imessage' });
    expect(result.success).toBe(true);
    expect(result.data?.itemCount).toBe(3);
    expect(result.data?.hasMore).toBe(false);
  });

  it('extract methods are interface stubs (handles persisted by the sync service)', async () => {
    const connector = new IMessageConnector(makeSyncService(true));
    expect(await connector.extractContacts([])).toEqual([]);
    expect(await connector.extractInteractions([])).toEqual([]);
  });
});
