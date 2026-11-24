// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 62.6 AC6 — enumerated seven-site audit: each getValidAccessToken
 * caller distinguishes CONSENT_* codes from a generic token failure.
 *
 * Sites (by name, not sampled):
 * 1. gmail/index.ts emitHeaders getAccessToken (Shape A → refused object)
 * 2. GmailScanService.requireAccessToken (Shape B → ConsentGatedError)
 * 3. GmailScanAdapter.requireAccessToken (Shape B → ConsentGatedError)
 * 4. gmailDataHandlers getRecentEmails (Shape C → code on ServiceResult)
 * 5. gmailDataHandlers getUpcomingEvents (Shape C → code on ServiceResult)
 * 6. GmailService.getMessages (Shape B → code preserved through catch)
 * 7. GmailService.getContacts (Shape B → code preserved through catch)
 */
import { describe, it, expect, vi } from 'vitest';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../../../src/services/kg/privacy/consentInterlock';
import { resolveGmailAccessTokenOrThrow } from '../../../../src/plugins/gmail/services/resolveGmailAccessToken';
import { GmailPlugin } from '../../../../src/plugins/gmail';
import { GmailScanService } from '../../../../src/plugins/gmail/services/GmailScanService';
import { GmailScanAdapter } from '../../../../src/plugins/gmail/scanning/GmailScanAdapter';
import { GmailService } from '../../../../src/plugins/gmail/services/GmailService';
import { registerGmailDataHandlers } from '../../../../src/plugins/gmail/handlers/gmailDataHandlers';
import { GmailConnector } from '../../../../src/plugins/gmail/GmailConnector';

describe('Story 62.6 AC6 — seven-site consent code preservation', () => {
  it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE])(
    'gmail/index.ts emitHeaders preserves %s through the production caller',
    async (code) => {
      const plugin = new GmailPlugin();
      Object.assign(plugin, {
        _gmailService: {
          getConnectedIntegrationId: vi.fn().mockResolvedValue('gmail-1'),
          getValidAccessToken: vi.fn().mockResolvedValue({
            success: false,
            error: 'refused',
            code,
          }),
        },
      });

      await expect(async () => {
        for await (const _ of plugin.emitHeaders()) {
          /* drain */
        }
      }).rejects.toMatchObject({
        name: 'ConsentGatedError',
        code,
      });
    }
  );

  it('gmail/index.ts emitHeaders keeps generic disconnection silent', async () => {
    const plugin = new GmailPlugin();
    Object.assign(plugin, {
      _gmailService: {
        getConnectedIntegrationId: vi.fn().mockResolvedValue(null),
      },
    });
    const out: unknown[] = [];
    for await (const item of plugin.emitHeaders()) out.push(item);
    expect(out).toEqual([]);
  });

  it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE])(
    'the other six production callers preserve %s',
    async (code) => {
      const tokenRefusal = {
        success: false as const,
        error: 'refused',
        code,
      };
      const gmailService = {
        getValidAccessToken: vi.fn().mockResolvedValue(tokenRefusal),
      };

      // Sites 2 and 3: each production requireAccessToken boundary throws the
      // coded error consumed by its scan/orchestration layer.
      const scanService = Object.create(GmailScanService.prototype);
      Object.assign(scanService, { gmailService });
      await expect(
        (scanService as any).requireAccessToken('gmail-1')
      ).rejects.toMatchObject({ name: 'ConsentGatedError', code });

      const scanAdapter = Object.create(GmailScanAdapter.prototype);
      Object.assign(scanAdapter, {
        gmailService,
        integrationId: 'gmail-1',
      });
      await expect(
        (scanAdapter as any).requireAccessToken()
      ).rejects.toMatchObject({ name: 'ConsentGatedError', code });

      // Sites 4 and 5: execute both registered production handlers.
      const handlers = new Map<string, any>();
      registerGmailDataHandlers(
        {
          register: (config: { channel: string }) => {
            handlers.set(config.channel, config);
          },
        } as any,
        {
          gmailService,
          kgEntityService: {
            queryEntities: vi.fn().mockResolvedValue({
              success: true,
              data: { entities: [{ id: 'gmail-1' }] },
            }),
          },
        } as any
      );
      for (const channel of [
        'gmail:getRecentEmails',
        'gmail:getUpcomingEvents',
      ]) {
        await expect(
          handlers.get(channel).handler({ limit: 5 })
        ).resolves.toMatchObject({ success: false, code });
      }

      // Sites 6 and 7: execute both GmailService data methods through their
      // production catch/ServiceResult conversion.
      const service = Object.create(GmailService.prototype);
      Object.assign(service, {
        getValidAccessToken: vi.fn().mockResolvedValue(tokenRefusal),
      });
      await expect(service.getMessages('gmail-1')).resolves.toMatchObject({
        success: false,
        code,
      });
      await expect(service.getContacts('gmail-1')).resolves.toMatchObject({
        success: false,
        code,
      });
    }
  );

  it('keeps generic token failures distinct from consent refusals', () => {
    expect(() =>
      resolveGmailAccessTokenOrThrow({
        success: false,
        error: 'Failed to get access token for Gmail API',
      })
    ).toThrow('Failed to get access token for Gmail API');
    expect(() =>
      resolveGmailAccessTokenOrThrow({
        success: false,
        error: 'Failed to get access token for Gmail API',
      })
    ).not.toThrow(ConsentGatedError);
  });
});

// DW-227 — GmailConnector.fetchData keeps the code of a refused getMessages.
describe('GmailConnector.fetchData — getMessages code preservation (DW-227)', () => {
  function connectorWith(messagesResult: unknown) {
    const gmailService = {
      getMessages: vi.fn().mockResolvedValue(messagesResult),
    };
    return new GmailConnector(gmailService as any);
  }

  it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE])(
    'returns the %s code of a refused getMessages',
    async (code) => {
      const connector = connectorWith({
        success: false,
        error: 'Consent for Gmail is missing or has been withdrawn',
        code,
      });

      const result = await connector.fetchData({ integrationId: 'gmail-1' });

      expect(result.success).toBe(false);
      expect(result.code).toBe(code);
    }
  );

  it('keeps a code-less failure code-less', async () => {
    const connector = connectorWith({ success: false, error: 'quota' });

    const result = await connector.fetchData({ integrationId: 'gmail-1' });

    expect(result).toEqual({ success: false, error: 'quota' });
  });
});
