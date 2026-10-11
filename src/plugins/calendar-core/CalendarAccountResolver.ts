// SPDX-License-Identifier: EUPL-1.2
/**
 * CalendarAccountResolver — finds the calendar-capable accounts across every
 * provider that has a registered connector.
 *
 * Replaces the four copy-pasted `provider: 'gmail'` KG lookups that used to
 * live in the plugin health check, the auto-sync trigger, the IPC handlers,
 * and the Google connector. An account is the KG `Integration` ENTITY id; only
 * entities in `status: 'connected'` are surfaced (a token can actually be
 * obtained for them), which also fixes the old inconsistency where the handlers
 * reported "connected" for a `pending` entity the connector could not use.
 */
import type { CalendarProviderId } from './types';
import type { EntityType } from '../../types/kg/entity.types';
import {
  CALENDAR_ACCOUNT_ENTITY_PROVIDER,
  CALENDAR_ACCOUNT_REQUIRED_SCOPE,
} from './providerVocabulary';

/** A resolved calendar account (a connected KG Integration entity). */
export interface CalendarAccount {
  /** KG Integration entity id — the value passed as `accountId` everywhere. */
  accountId: string;
  provider: CalendarProviderId;
  /** Login email on the provider, when the entity records it. */
  userEmail?: string;
}

/** Minimal EntityService surface the resolver consumes. */
export interface AccountEntityServiceLike {
  queryEntities(
    filter: {
      type: EntityType;
      is_current?: boolean;
      properties?: Record<string, unknown>;
    },
    opts?: { limit?: number }
  ): Promise<{
    success: boolean;
    data?: {
      entities: Array<{
        id: string;
        properties?: Record<string, unknown> | null;
      }>;
    };
  }>;
}

/**
 * True when the entity's recorded `scopes` (as its OAuth flow stored them)
 * include `required` exactly, in its short form (`Calendars.Read`) or as a
 * resource-qualified URI (`https://graph.microsoft.com/Calendars.Read`). No
 * scope-hierarchy expansion. `scopes` may be a string array or a
 * space-delimited string; anything else records nothing.
 */
function grantsScope(
  properties: Record<string, unknown> | null | undefined,
  required: string
): boolean {
  const raw = properties?.scopes;
  let scopes: string[] = [];
  if (Array.isArray(raw)) {
    scopes = raw.filter((s): s is string => typeof s === 'string');
  } else if (typeof raw === 'string') {
    scopes = raw.split(/\s+/);
  }
  return scopes.some((s) => s === required || s.endsWith(`/${required}`));
}

export interface CalendarAccountResolverDeps {
  entityService: AccountEntityServiceLike;
  /**
   * Providers that currently have a registered connector. Only these are
   * queried — resolving a provider with no connector would surface an account
   * nothing can sync. Passed as a thunk so it tracks live registry changes.
   */
  providers: () => readonly CalendarProviderId[];
}

export class CalendarAccountResolver {
  constructor(private readonly deps: CalendarAccountResolverDeps) {}

  /** Every connected account across all registered providers. */
  async listAccounts(): Promise<CalendarAccount[]> {
    const accounts: CalendarAccount[] = [];
    for (const provider of this.deps.providers()) {
      const entityProvider = CALENDAR_ACCOUNT_ENTITY_PROVIDER[provider];
      const requiredScope = CALENDAR_ACCOUNT_REQUIRED_SCOPE[provider];
      const result = await this.deps.entityService.queryEntities(
        {
          type: 'Integration',
          is_current: true,
          properties: { provider: entityProvider, status: 'connected' },
        },
        { limit: 50 }
      );
      if (!result.success || !result.data?.entities) continue;
      for (const entity of result.data.entities) {
        // A same-provider grant without calendar access (e.g. the Outlook
        // contacts connector) is not a calendar account — DW-2.
        if (requiredScope && !grantsScope(entity.properties, requiredScope)) {
          continue;
        }
        const userEmail = entity.properties?.user_email;
        accounts.push({
          accountId: entity.id,
          provider,
          userEmail: typeof userEmail === 'string' ? userEmail : undefined,
        });
      }
    }
    return accounts;
  }

  /** First connected account for a given provider, or null. */
  async findAccount(
    provider: CalendarProviderId
  ): Promise<CalendarAccount | null> {
    const accounts = await this.listAccounts();
    return accounts.find((a) => a.provider === provider) ?? null;
  }

  /**
   * The account the single-account UI surfaces (status/connect/list). v1 has
   * one Google account; when multiple exist the first connected one wins.
   */
  async getPrimaryAccount(): Promise<CalendarAccount | null> {
    const accounts = await this.listAccounts();
    return accounts[0] ?? null;
  }
}
