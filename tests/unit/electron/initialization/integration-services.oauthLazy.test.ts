// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.1 (AD-31) — building a plugin context must not construct the
 * OAuth redirect handler: its constructor registers the custom OAuth scheme
 * and an `open-url` listener that only the OAuth plugins (all hidden sources)
 * use. The handler is resolved on first use of a `PluginContext.oauth` call.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');

const oauth = vi.hoisted(() => {
  const handler = { stopLoopbackServer: vi.fn() };
  return { handler, getInstance: vi.fn(() => handler) };
});

vi.mock('../../../../src/electron/oauth/OAuthRedirectHandler', () => ({
  OAuthRedirectHandler: { getInstance: oauth.getInstance },
}));

import { buildElectronContext } from '../../../../src/electron/initialization/integration-services';
import {
  createContactSyncTestDb,
  type ContactSyncTestDb,
} from '../../services/kg/integrations/contactSync/contactSyncTestDb';

describe('buildElectronContext — OAuth redirect handler is lazy', () => {
  let fixture: ContactSyncTestDb;

  beforeEach(async () => {
    vi.clearAllMocks();
    fixture = await createContactSyncTestDb();
  });

  afterEach(() => {
    fixture.rawDb.close();
  });

  it('does not construct the handler while building a context, only on first oauth use', async () => {
    const context = buildElectronContext('apple-contacts', {
      kgEntityService: {} as never,
      kgRelationshipService: {} as never,
      kgSearchService: {} as never,
      kgSettingsService: {} as never,
      transactionManager: {} as never,
      suggestionRepository: {} as never,
      activityRegistryService: null,
      auditLogService: null,
      consentService: {} as never,
      db: fixture.db,
      pluginRegistry: {} as never,
    });

    expect(oauth.getInstance).not.toHaveBeenCalled();

    await context.oauth?.stopLoopbackServer();

    expect(oauth.getInstance).toHaveBeenCalledTimes(1);
    expect(oauth.handler.stopLoopbackServer).toHaveBeenCalledTimes(1);
  });
});
