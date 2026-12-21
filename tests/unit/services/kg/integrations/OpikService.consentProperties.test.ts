// SPDX-License-Identifier: EUPL-1.2
/**
 * Pins the `opik_observability` Consent property bag written by
 * OpikService's opt-in writer. The consent-revoke-gate integration test
 * feeds this same builder to ConsentService, so a change here (notably an
 * added `integration_type`) must be deliberate.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  OpikService,
  buildOpikConsentProperties,
} from '../../../../../src/services/kg/integrations/OpikService';
import { SecureConfigService } from '../../../../../src/services/kg/SecureConfigService';

describe('buildOpikConsentProperties', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('builds the exact opik_observability Consent bag with no activation integration_type', () => {
    const before = Date.now();
    const bag = buildOpikConsentProperties();

    const { granted_at, ...rest } = bag;
    expect(rest).toEqual({
      consent_type: 'opik_observability',
      granted: true,
      purpose: 'LLM observability and performance monitoring',
      data_categories: [
        'performance_metrics',
        'llm_traces',
        'system_telemetry',
      ],
      revocable: true,
      integration_name: 'Opik',
      auto_granted: false,
      granted_via: 'privacy.opikEnabled',
      notice: 'Opik observability enabled for development and debugging',
    });
    expect(granted_at).toBeInstanceOf(Date);
    expect((granted_at as Date).getTime()).toBeGreaterThanOrEqual(before);
    expect(bag).not.toHaveProperty('integration_type');
  });

  it('returns a new granted_at Date instance per call (no shared module-level Date)', () => {
    expect(buildOpikConsentProperties().granted_at).not.toBe(
      buildOpikConsentProperties().granted_at
    );
  });

  it('OpikService opt-in writes exactly the builder bag as its Consent entity', async () => {
    vi.spyOn(
      SecureConfigService.prototype,
      'getOAuthCredential'
    ).mockImplementation(async (_provider: string, key: string) =>
      key === 'api_key' ? 'opik-api-key' : null
    );
    const entityService = {
      queryEntities: vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } }),
      createEntity: vi.fn().mockResolvedValue({ success: true }),
    };
    const settingsService = {
      getSetting: vi.fn(async (key: string) => ({
        success: true,
        data: key === 'privacy.opikEnabled',
      })),
    };

    const svc = new OpikService(
      entityService as any,
      settingsService as any,
      {} as any
    );
    await svc.initialize();

    expect(entityService.createEntity).toHaveBeenCalledTimes(1);
    expect(entityService.createEntity).toHaveBeenCalledWith('Consent', {
      ...buildOpikConsentProperties(),
      granted_at: expect.any(Date),
    });
  });
});
