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
      outlook: [{ id: 'acct-ms' }],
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
      outlook: [{ id: 'acct-ms' }],
    });
    const resolver = build({ entityService: service }, ['google', 'microsoft']);
    expect(await resolver.findAccount('microsoft')).toEqual({
      accountId: 'acct-ms',
      provider: 'microsoft',
      userEmail: undefined,
    });
  });
});
