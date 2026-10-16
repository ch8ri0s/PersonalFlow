// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  markGmailAttemptFailed,
  markIntegrationDisconnected,
  reconcileMissingCredentials,
  resolveGmailIntegrationEntity,
} from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthEntities';
import type { SecureStorage } from '../../../../../../src/plugins/core/types';
import type { OAuthConfig } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthTypes';
import { logger } from '../../../../../../src/utils/logger';
import type { EntityService } from '../../../../../../src/services/kg/EntityService.types';

function entityServiceWith(updateEntity: ReturnType<typeof vi.fn>) {
  return { updateEntity } as unknown as EntityService;
}

describe('gmailOAuthEntities disconnected-status writes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('markIntegrationDisconnected writes status disconnected with a timestamp', async () => {
    const updateEntity = vi.fn().mockResolvedValue({ success: true });

    await markIntegrationDisconnected(
      entityServiceWith(updateEntity),
      'int-123456789'
    );

    expect(updateEntity).toHaveBeenCalledTimes(1);
    const [id, patch] = updateEntity.mock.calls[0];
    expect(id).toBe('int-123456789');
    expect(patch.status).toBe('disconnected');
    expect(patch.disconnected_at).toBeInstanceOf(Date);
  });

  it('reconcileMissingCredentials marks the integration disconnected and logs a truncated id', async () => {
    const updateEntity = vi.fn().mockResolvedValue({ success: true });

    await reconcileMissingCredentials(
      entityServiceWith(updateEntity),
      'int-123456789'
    );

    expect(updateEntity.mock.calls[0][0]).toBe('int-123456789');
    expect(updateEntity.mock.calls[0][1].status).toBe('disconnected');
    expect(logger.warn).toHaveBeenCalledWith(
      'Gmail credentials missing — integration marked disconnected',
      { integration_id: 'int-1234...' }
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('reconcileMissingCredentials logs and swallows a failed update', async () => {
    const failure = new Error('db locked');
    const updateEntity = vi.fn().mockRejectedValue(failure);

    await expect(
      reconcileMissingCredentials(
        entityServiceWith(updateEntity),
        'int-123456789'
      )
    ).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(
      'Failed to reconcile missing Gmail credentials',
      failure
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe('gmailOAuthEntities attempt status (DW-201)', () => {
  const config = {
    client_id: 'cid',
    client_secret: 'secret',
    redirect_uri: 'http://127.0.0.1/callback',
    scopes: ['scope'],
  } as unknown as OAuthConfig;
  const secureStorage = {
    setPassword: vi.fn().mockResolvedValue(undefined),
  } as unknown as SecureStorage;

  function entityServiceReturning(entities: unknown[]) {
    return {
      queryEntities: vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities } }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'int-new', properties: { status: 'pending' } },
      }),
    } as unknown as EntityService;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['connected', true],
    ['error', false],
    ['disconnected', false],
    [undefined, false],
  ])(
    'reusing an entity whose status was %s reports wasConnected=%s and still writes pending',
    async (status, wasConnected) => {
      const entityService = entityServiceReturning([
        { id: 'int-1', properties: { status } },
      ]);

      const result = await resolveGmailIntegrationEntity(
        entityService,
        secureStorage,
        config
      );

      expect(result.integration.id).toBe('int-1');
      expect(result.wasConnected).toBe(wasConnected);
      expect(entityService.updateEntity).toHaveBeenCalledWith(
        'int-1',
        expect.objectContaining({ status: 'pending' })
      );
    }
  );

  it.each([
    ['pending', true, true],
    ['pending', false, false],
    ['error', true, false],
  ])(
    'status %s with a stored grant=%s reports wasConnected=%s (durable evidence, not the transient status)',
    async (status, stored, wasConnected) => {
      const entityService = entityServiceReturning([
        { id: 'int-1', properties: { status } },
      ]);
      const hasStoredGrant = vi.fn().mockResolvedValue(stored);

      const result = await resolveGmailIntegrationEntity(
        entityService,
        secureStorage,
        config,
        hasStoredGrant
      );

      expect(result.wasConnected).toBe(wasConnected);
      if (status === 'pending') {
        expect(hasStoredGrant).toHaveBeenCalledWith('int-1');
      } else {
        expect(hasStoredGrant).not.toHaveBeenCalled();
      }
    }
  );

  it('a freshly created entity is never wasConnected', async () => {
    const entityService = entityServiceReturning([]);

    const result = await resolveGmailIntegrationEntity(
      entityService,
      secureStorage,
      config
    );

    expect(result).toEqual({
      integration: { id: 'int-new', properties: { status: 'pending' } },
      wasConnected: false,
    });
  });

  it.each([
    [true, 'connected'],
    [false, 'error'],
  ])(
    'markGmailAttemptFailed(wasConnected=%s) writes status %s',
    async (wasConnected, status) => {
      const updateEntity = vi.fn().mockResolvedValue({ success: true });

      await markGmailAttemptFailed(
        entityServiceWith(updateEntity),
        'int-1',
        wasConnected
      );

      expect(updateEntity).toHaveBeenCalledWith('int-1', { status });
    }
  );

  it('markGmailAttemptFailed throws when the write is refused', async () => {
    const updateEntity = vi
      .fn()
      .mockResolvedValue({ success: false, error: 'not found' });

    await expect(
      markGmailAttemptFailed(entityServiceWith(updateEntity), 'int-1', false)
    ).rejects.toThrow('not found');
  });

  it('markGmailAttemptFailed falls back to a generic message', async () => {
    const updateEntity = vi.fn().mockResolvedValue({ success: false });

    await expect(
      markGmailAttemptFailed(entityServiceWith(updateEntity), 'int-1', true)
    ).rejects.toThrow('Failed to settle the Gmail integration status');
  });
});
