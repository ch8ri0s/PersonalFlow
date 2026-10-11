// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for CalendarAccountResolver.
 */
import { describe, it, expect, vi } from 'vitest';
import { CalendarAccountResolver } from '../../../../src/plugins/calendar-core/CalendarAccountResolver';
import type {
  AccountEntityServiceLike,
  CalendarAccountResolverDeps,
} from '../../../../src/plugins/calendar-core/CalendarAccountResolver';
import type { CalendarProviderId } from '../../../../src/plugins/calendar-core/types';

/**
 * Entity service fake: returns entities keyed by the queried entity-provider
 * value, so we can assert the resolver maps calendar providers to the right
 * entity provider and filters by status:'connected'.
 */
function makeEntityService(
  byProvider: Record<string, Array<{ id: string; properties?: object }>>
): {
  service: AccountEntityServiceLike;
  queryEntities: ReturnType<typeof vi.fn>;
} {
  const queryEntities = vi.fn(
    async (filter: { properties?: { provider?: string } }) => {
      const provider = filter.properties?.provider ?? '';
      return {
        success: true,
        data: { entities: byProvider[provider] ?? [] },
      };
    }
  );
  return {
    service: { queryEntities } as AccountEntityServiceLike,
    queryEntities,
  };
}

function build(
  deps: Partial<CalendarAccountResolverDeps> & {
    entityService: AccountEntityServiceLike;
  },
  providers: CalendarProviderId[] = ['google']
) {
  return new CalendarAccountResolver({
    entityService: deps.entityService,
    providers: deps.providers ?? (() => providers),
  });
}

/** A Microsoft Integration whose grant covers Graph calendar reads. */
const CALENDAR_GRANT = { scopes: ['Calendars.Read', 'offline_access'] };

describe('CalendarAccountResolver', () => {
  it('maps google → the gmail integration entity and filters by connected status', async () => {
    const { service, queryEntities } = makeEntityService({
      gmail: [{ id: 'acct-google', properties: { user_email: 'a@b.com' } }],
    });
    const resolver = build({ entityService: service }, ['google']);

    const accounts = await resolver.listAccounts();

    expect(accounts).toEqual([
      { accountId: 'acct-google', provider: 'google', userEmail: 'a@b.com' },
    ]);
    expect(queryEntities).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      }),
      expect.anything()
    );
  });

  it('resolves accounts across multiple registered providers', async () => {
    const { service } = makeEntityService({
      gmail: [{ id: 'acct-google' }],
      outlook: [{ id: 'acct-ms', properties: CALENDAR_GRANT }],
    });
    const resolver = build({ entityService: service }, ['google', 'microsoft']);

    const accounts = await resolver.listAccounts();

    expect(accounts).toEqual([
      { accountId: 'acct-google', provider: 'google', userEmail: undefined },
      { accountId: 'acct-ms', provider: 'microsoft', userEmail: undefined },
    ]);
  });

  it('only queries providers that have a registered connector', async () => {
    const { service, queryEntities } = makeEntityService({
      gmail: [{ id: 'acct-google' }],
    });
    // microsoft NOT in the providers thunk → never queried.
    const resolver = build({ entityService: service }, ['google']);

    await resolver.listAccounts();

    const queriedProviders = queryEntities.mock.calls.map(
      (c) =>
        (c[0] as { properties?: { provider?: string } }).properties?.provider
    );
    expect(queriedProviders).toEqual(['gmail']);
  });

  it('getPrimaryAccount returns the first connected account or null', async () => {
    const empty = makeEntityService({});
    const emptyResolver = build({ entityService: empty.service }, ['google']);
    expect(await emptyResolver.getPrimaryAccount()).toBeNull();

    const populated = makeEntityService({ gmail: [{ id: 'acct-google' }] });
    const resolver = build({ entityService: populated.service }, ['google']);
    expect(await resolver.getPrimaryAccount()).toEqual({
      accountId: 'acct-google',
      provider: 'google',
      userEmail: undefined,
    });
  });

  it('findAccount filters by provider', async () => {
    const { service } = makeEntityService({
      gmail: [{ id: 'acct-google' }],
      outlook: [{ id: 'acct-ms', properties: CALENDAR_GRANT }],
    });
    const resolver = build({ entityService: service }, ['google', 'microsoft']);
    expect(await resolver.findAccount('microsoft')).toEqual({
      accountId: 'acct-ms',
      provider: 'microsoft',
      userEmail: undefined,
    });
  });

  // DW-2 — Story 54.1's Outlook contacts grant (Contacts.Read only, tokens
  // under personalflow-outlook-oauth) is also an Integration{provider:'outlook'};
  // it must never surface as a calendar account.
  describe('Microsoft accounts require a calendar grant', () => {
    it.each([
      ['short scope', ['Calendars.Read']],
      ['full Graph URI', ['https://graph.microsoft.com/Calendars.Read']],
      ['space-delimited string', 'offline_access Calendars.Read User.Read'],
    ])(
      'lists an outlook integration granted Calendars.Read (%s)',
      async (_label, scopes) => {
        const { service } = makeEntityService({
          outlook: [{ id: 'acct-ms', properties: { scopes } }],
        });
        const resolver = build({ entityService: service }, ['microsoft']);
        expect(await resolver.listAccounts()).toEqual([
          { accountId: 'acct-ms', provider: 'microsoft', userEmail: undefined },
        ]);
      }
    );

    it.each([
      [
        'the 54.1 contacts-only grant',
        ['Contacts.Read', 'offline_access', 'openid', 'profile', 'User.Read'],
      ],
      ['no scopes recorded', undefined],
      ['a non-array, non-string scopes value', 42],
      [
        'only non-exact calendar scopes (exact match required, no hierarchy expansion)',
        ['Calendars.ReadWrite.Shared', 'MyCalendars.Read'],
      ],
    ])('skips an outlook integration with %s', async (_label, scopes) => {
      const { service } = makeEntityService({
        outlook: [
          {
            id: 'acct-contacts',
            properties: { scopes, user_email: 'c@d.com' },
          },
        ],
      });
      const resolver = build({ entityService: service }, ['microsoft']);
      expect(await resolver.listAccounts()).toEqual([]);
      expect(await resolver.findAccount('microsoft')).toBeNull();
      expect(await resolver.getPrimaryAccount()).toBeNull();
    });

    it('keeps the calendar-granted account when a contacts-only one sits beside it', async () => {
      const { service } = makeEntityService({
        outlook: [
          { id: 'acct-contacts', properties: { scopes: ['Contacts.Read'] } },
          { id: 'acct-cal', properties: CALENDAR_GRANT },
        ],
      });
      const resolver = build({ entityService: service }, ['microsoft']);
      expect(await resolver.listAccounts()).toEqual([
        { accountId: 'acct-cal', provider: 'microsoft', userEmail: undefined },
      ]);
    });

    it('leaves google resolution unchanged — no scope requirement', async () => {
      const { service } = makeEntityService({
        gmail: [{ id: 'acct-google' }],
        outlook: [
          { id: 'acct-contacts', properties: { scopes: ['Contacts.Read'] } },
        ],
      });
      const resolver = build({ entityService: service }, [
        'google',
        'microsoft',
      ]);
      expect(await resolver.getPrimaryAccount()).toEqual({
        accountId: 'acct-google',
        provider: 'google',
        userEmail: undefined,
      });
      expect(await resolver.listAccounts()).toHaveLength(1);
    });
  });
});
