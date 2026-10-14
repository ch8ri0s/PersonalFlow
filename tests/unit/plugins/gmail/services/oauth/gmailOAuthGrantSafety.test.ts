// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock(
  '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthEntities',
  () => ({
    createConsentEntity: vi.fn().mockResolvedValue(undefined),
  })
);

import {
  GMAIL_OAUTH_STATE_INVALID,
  abandonLiveAttempt,
  assertAttemptLive,
  assertNotDisconnected,
  assertRefreshStillAllowed,
  commitGmailGrant,
  loadIntegration,
  type GmailGrantSafety,
} from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthGrantSafety';
import { createConsentEntity } from '../../../../../../src/plugins/gmail/services/oauth/gmailOAuthEntities';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

function connectedEntity(overrides: Partial<Entity> = {}): Entity {
  return {
    id: 'int-1',
    type: 'Integration',
    name: 'Gmail',
    properties: { status: 'connected' },
    ...overrides,
  } as Entity;
}

function buildSafety(
  overrides: Partial<GmailGrantSafety> = {}
): GmailGrantSafety {
  return {
    entityService: {
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: connectedEntity(),
      }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
    } as never,
    tokenStore: {
      get: vi.fn().mockResolvedValue({ refresh_token: 'rt-old' }),
      store: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    } as never,
    oauthStateStore: {
      delete: vi.fn().mockResolvedValue(undefined),
    } as never,
    unregisterCallback: vi.fn(),
    liveStateByIntegration: new Map([['int-1', 'state-1']]),
    cancelledIntegrations: new Set(),
    ...overrides,
  };
}

describe('gmailOAuthGrantSafety', () => {
  describe('abandonLiveAttempt', () => {
    it('marks the integration cancelled and drops the live state', async () => {
      const safety = buildSafety();
      await abandonLiveAttempt(safety, 'int-1');
      expect(safety.cancelledIntegrations.has('int-1')).toBe(true);
      expect(safety.liveStateByIntegration.has('int-1')).toBe(false);
      expect(safety.unregisterCallback).toHaveBeenCalledWith('state-1');
      expect(safety.oauthStateStore.delete).toHaveBeenCalledWith('state-1');
    });

    it('still cancels when no live state is registered', async () => {
      const safety = buildSafety({ liveStateByIntegration: new Map() });
      await abandonLiveAttempt(safety, 'int-1');
      expect(safety.cancelledIntegrations.has('int-1')).toBe(true);
      expect(safety.unregisterCallback).not.toHaveBeenCalled();
    });
  });

  describe('assertAttemptLive', () => {
    it('throws after Disconnect cancels the attempt', () => {
      const safety = buildSafety({
        cancelledIntegrations: new Set(['int-1']),
      });
      expect(() => assertAttemptLive(safety, 'int-1', 'state-1')).toThrow(
        GMAIL_OAUTH_STATE_INVALID
      );
    });

    it('throws when a newer attempt replaced the state', () => {
      const safety = buildSafety({
        liveStateByIntegration: new Map([['int-1', 'state-2']]),
      });
      expect(() => assertAttemptLive(safety, 'int-1', 'state-1')).toThrow(
        GMAIL_OAUTH_STATE_INVALID
      );
    });

    it('allows the current live state', () => {
      expect(() =>
        assertAttemptLive(buildSafety(), 'int-1', 'state-1')
      ).not.toThrow();
    });
  });

  describe('assertNotDisconnected / assertRefreshStillAllowed', () => {
    it('rejects a disconnected integration', () => {
      expect(() =>
        assertNotDisconnected(
          connectedEntity({
            properties: { status: 'disconnected' },
          })
        )
      ).toThrow(GMAIL_OAUTH_STATE_INVALID);
    });

    it('rejects refresh after Disconnect', () => {
      const safety = buildSafety({
        cancelledIntegrations: new Set(['int-1']),
      });
      expect(() => assertRefreshStillAllowed(safety, 'int-1')).toThrow(
        GMAIL_OAUTH_STATE_INVALID
      );
    });
  });

  describe('loadIntegration', () => {
    it('throws when the entity is missing', async () => {
      const entityService = {
        getEntity: vi.fn().mockResolvedValue({ success: false }),
      };
      await expect(
        loadIntegration(entityService as never, 'int-1')
      ).rejects.toThrow('Integration not found');
    });
  });

  describe('commitGmailGrant', () => {
    const grant = {
      integrationId: 'int-1',
      state: 'state-1',
      tokens: { access_token: 'at-new', refresh_token: 'rt-new' },
      userInfo: { email: 'a@b.com', id: 'g-1' },
      scopes: ['s'],
    };

    it('stores tokens, marks connected, and clears the live attempt', async () => {
      const safety = buildSafety();
      await commitGmailGrant(safety, grant);
      expect(safety.tokenStore.store).toHaveBeenCalledWith(
        'int-1',
        grant.tokens
      );
      expect(safety.entityService.updateEntity).toHaveBeenCalledWith(
        'int-1',
        expect.objectContaining({
          status: 'connected',
          user_email: 'a@b.com',
        })
      );
      expect(createConsentEntity).toHaveBeenCalled();
      expect(safety.liveStateByIntegration.has('int-1')).toBe(false);
    });

    it('restores the previous grant when mark-connected fails', async () => {
      const safety = buildSafety();
      (
        safety.entityService.updateEntity as ReturnType<typeof vi.fn>
      ).mockResolvedValue({ success: false, error: 'disk full' });
      await expect(commitGmailGrant(safety, grant)).rejects.toThrow(
        'disk full'
      );
      expect(safety.tokenStore.store).toHaveBeenCalledWith('int-1', {
        refresh_token: 'rt-old',
      });
    });

    it('deletes the new blob when Disconnect cancelled the attempt after store', async () => {
      const safety = buildSafety();
      (safety.tokenStore.store as ReturnType<typeof vi.fn>).mockImplementation(
        async () => {
          safety.cancelledIntegrations.add('int-1');
        }
      );
      await expect(commitGmailGrant(safety, grant)).rejects.toThrow(
        GMAIL_OAUTH_STATE_INVALID
      );
      expect(safety.tokenStore.delete).toHaveBeenCalledWith('int-1');
    });
  });
});
