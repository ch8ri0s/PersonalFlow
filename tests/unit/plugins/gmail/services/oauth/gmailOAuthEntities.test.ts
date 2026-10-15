// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  markIntegrationDisconnected,
  reconcileMissingCredentials,
} from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthEntities';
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
