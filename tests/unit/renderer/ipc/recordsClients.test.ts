// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * Typed renderer clients for the typed-records channels (slice 1a): each
 * method reaches the exact main-process channel, camelCase params go out
 * snake_case, snake_case results come back camelCase (AD-5). Guards the
 * channel-name pair drift class (renderer name ≠ handler name).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  attributeClient,
  attributeOptionClient,
  attributeValueClient,
  recordsClient,
  viewClient,
  historyClient,
} from '../../../../src/renderer/src/ipc/clients';

describe('typed-records IPC clients', () => {
  const invoke = vi.fn();

  beforeEach(() => {
    invoke.mockReset().mockResolvedValue({
      success: true,
      data: { api_slug: 'tier', value_set_at: 1 },
    });
    (window as any).kg = { invoke };
  });

  afterEach(() => {
    delete (window as any).kg;
  });

  it.each([
    [
      'kg:attribute:list',
      () => attributeClient.list({ entityType: 'Contact' }),
    ],
    [
      'kg:attribute:create',
      () =>
        attributeClient.create({
          target: { entityType: 'Contact' },
          title: 'Tier',
          fieldType: 'select',
        }),
    ],
    [
      'kg:attribute:option:upsert',
      () =>
        attributeOptionClient.upsert({
          attributeId: 'a1',
          option: { title: 'A' },
        }),
    ],
    [
      'kg:attribute:value:set',
      () => attributeValueClient.set({ entityId: 'c1', values: { a1: 'o1' } }),
    ],
    [
      'kg:records:query',
      () => recordsClient.query({ entityType: 'Contact', viewConfig: {} }),
    ],
    ['kg:view:list', () => viewClient.list({ entityType: 'Contact' })],
    [
      'kg:view:create',
      () => viewClient.create({ entityType: 'Contact', name: 'A', config: {} }),
    ],
    [
      'kg:view:update',
      () => viewClient.update({ id: 'v1', patch: { name: 'B' } }),
    ],
    [
      'kg:history:field',
      () => historyClient.field({ entityId: 'c1', field: 'attr:a1' }),
    ],
  ])('%s', async (channel, callClient) => {
    const result = await callClient();
    expect(invoke.mock.calls[0][0]).toBe(channel);
    expect(result).toMatchObject({
      success: true,
      data: { apiSlug: 'tier', valueSetAt: 1 },
    });
  });

  it('sends snake_case keys and keeps attribute-id keys intact', async () => {
    await attributeValueClient.set({
      entityId: 'c1',
      values: { '0f8e2c1a-1b2c-4d5e-8f90-123456789abc': 5 },
    });
    expect(invoke).toHaveBeenCalledWith('kg:attribute:value:set', {
      entity_id: 'c1',
      values: { '0f8e2c1a-1b2c-4d5e-8f90-123456789abc': 5 },
    });
  });
});
