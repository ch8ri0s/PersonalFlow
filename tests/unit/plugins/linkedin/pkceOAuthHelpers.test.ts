// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect } from 'vitest';
import {
  assertNotDisconnectedIntegration,
  OAUTH_ATTEMPT_CANCELLED,
} from '../../../../src/plugins/linkedin/services/pkceOAuthHelpers';

describe('assertNotDisconnectedIntegration', () => {
  it('allows pending and connected integrations', () => {
    expect(() =>
      assertNotDisconnectedIntegration({ properties: { status: 'pending' } })
    ).not.toThrow();
    expect(() =>
      assertNotDisconnectedIntegration({ properties: { status: 'connected' } })
    ).not.toThrow();
    expect(() =>
      assertNotDisconnectedIntegration({ properties: {} })
    ).not.toThrow();
  });

  it('refuses a disconnected integration so a late OAuth callback cannot restore the grant', () => {
    expect(() =>
      assertNotDisconnectedIntegration({
        properties: { status: 'disconnected' },
      })
    ).toThrow(OAUTH_ATTEMPT_CANCELLED);
  });
});
