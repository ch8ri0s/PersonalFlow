// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactLookupService (Stories 90.4, 90.3) — deterministic contact search
 * behind one call, no model, no AI call:
 * - the text leg: `FullTextSearchService.fullTextSearch` (FTS5 `unicode61`
 *   folds accents and case, so `zoe` finds `Zoé`), extended by an email leg
 *   (the pure matcher in `contacts/emailQuery.ts` over every current contact
 *   address, since addresses mostly live on separate `Email` entities);
 * - the phone leg: the pure matcher in `contacts/phoneQuery.ts` over the
 *   current contact phones.
 *
 * Throws on failure; the facade wraps the result in a `ServiceResult`.
 */

import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { AgentReadScope } from '../../../types/kg/agentReadScope';
import type { EntityType } from '../EntityService.types';
import type {
  ContactPhoneSearchOptions,
  ContactSearchOptions,
  SearchResult,
} from '../SearchService.types';
import type {
  ContactEntityRow,
  ContactPhoneRow,
} from '../../../repositories/ContactPhoneRepository';
import type { ContactEmailRow } from '../../../repositories/ContactEmailRepository';
import { emailMatches, emailQueryToken } from '../contacts/emailQuery';
import {
  matchesWithoutHiddenDetails,
  seesAllContactDetails,
} from '../contacts/contactDetailBlind';
import {
  buildPhoneNeedles,
  parseContactQuery,
  phoneMatches,
  storedPhoneDigits,
} from '../contacts/phoneQuery';
import { RowTransformers } from './helpers/RowTransformers';

/** The repository reads the phone leg needs. */
export interface ContactPhoneReads {
  listContactPhones(agent_scope?: AgentReadScope): ContactPhoneRow[];
  findContactsByIds(ids: readonly string[]): ContactEntityRow[];
}

/** The repository read the email leg needs (Story 90.3). */
export interface ContactEmailReads {
  listContactEmails(agent_scope?: AgentReadScope): ContactEmailRow[];
}

/** The text leg: `FullTextSearchService.fullTextSearch`'s signature. */
export interface ContactTextSearch {
  fullTextSearch(
    query: string,
    entityTypes?: EntityType[],
    limit?: number,
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<SearchResult[]>>;
}

export interface ContactLookupServiceDeps {
  phones: ContactPhoneReads;
  emails: ContactEmailReads;
  textSearch: ContactTextSearch;
}

/** Canonical shapes live in `SearchService.types` (the facade contract). */
export type FindContactsByPhoneOptions = ContactPhoneSearchOptions;
export type SearchContactsOptions = ContactSearchOptions;

/** Case-insensitive, locale-free order (deterministic across machines). */
function compareText(a: string | null, b: string | null): number {
  const left = (a ?? '').toLowerCase();
  const right = (b ?? '').toLowerCase();
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Ids of a contact-id → name map, by name then id. */
function idsByName(matched: Map<string, string | null>): string[] {
  return [...matched.entries()]
    .sort(
      ([idA, nameA], [idB, nameB]) =>
        compareText(nameA, nameB) || compareText(idA, idB)
    )
    .map(([id]) => id);
}

/**
 * What the text leg searches. It drops the phone run when text remains and
 * a phone leg runs (`Al 1234`); a digits-only query ("8001", "2024") or a
 * type list without Contact still reaches FTS whole, so postcodes, years
 * and company numbers keep matching. Story 90.6, a second layer for a
 * caller that may not see a kind (the main check is the post-filter in
 * `searchText`): with phones hidden the phone run never reaches FTS, even
 * alone; with emails hidden no token containing `@` does.
 */
function textLegQuery(
  query: string,
  parsed: ReturnType<typeof parseContactQuery>,
  legs: { runPhoneLeg: boolean; matchPhones: boolean; matchEmails: boolean }
): string {
  const dropPhoneRun =
    parsed.phone !== null &&
    (!legs.matchPhones || (legs.runPhoneLeg && parsed.text !== ''));
  const text = dropPhoneRun ? parsed.text : query.trim();
  if (legs.matchEmails) return text;
  return text
    .split(/\s+/)
    .filter((token) => token !== '' && !token.includes('@'))
    .join(' ');
}

export class ContactLookupService {
  private readonly phones: ContactPhoneReads;
  private readonly emails: ContactEmailReads;
  private readonly textSearch: ContactTextSearch;

  constructor(deps: ContactLookupServiceDeps) {
    this.phones = deps.phones;
    this.emails = deps.emails;
    this.textSearch = deps.textSearch;
  }

  /**
   * Contacts with a phone containing the query's phone run, in any format.
   * Empty when the query has fewer than 4 digits. Ordered by name, then id;
   * capped at `limit`.
   */
  findContactsByPhone(
    query: string,
    options: FindContactsByPhoneOptions
  ): SearchResult[] {
    if (options.limit <= 0) return [];
    const ids = this.matchPhoneIds(query, options);
    return this.loadInOrder(ids.slice(0, options.limit));
  }

  /**
   * One search box: the text leg gets the non-phone part of the query, the
   * phone leg the phone run. The text leg is the FTS hits in rank order,
   * then contacts matched only by an address (by name). Union order:
   * contacts matched by text and phone, then the other text results, then
   * phone-only matches (by name). Capped at `limit`.
   */
  async searchContacts(
    query: string,
    options: SearchContactsOptions
  ): Promise<SearchResult[]> {
    const { limit, entity_types, agent_scope } = options;
    if (limit <= 0) return [];
    const matchPhones = options.match_phones !== false;
    const matchEmails = options.match_emails !== false;
    const parsed = parseContactQuery(query);
    const contactsSearched =
      !entity_types?.length || entity_types.includes('Contact');
    const runPhoneLeg =
      matchPhones && parsed.phone !== null && contactsSearched;

    const phoneIds = runPhoneLeg
      ? this.matchPhoneIds(query, { agent_scope })
      : [];
    const textQuery = textLegQuery(query, parsed, {
      runPhoneLeg,
      matchPhones,
      matchEmails,
    });
    const textHits = textQuery ? await this.searchText(textQuery, options) : [];
    const emailIds =
      matchEmails && textQuery && contactsSearched
        ? this.matchEmailIds(textQuery, agent_scope)
        : [];

    const hitById = new Map(textHits.map((hit) => [hit.entity.id, hit]));
    const textIds = [
      ...textHits.map((hit) => hit.entity.id),
      ...emailIds.filter((id) => !hitById.has(id)),
    ];
    const textIdSet = new Set(textIds);
    const phoneIdSet = new Set(phoneIds);
    const ordered = [
      ...textIds.filter((id) => phoneIdSet.has(id)),
      ...textIds.filter((id) => !phoneIdSet.has(id)),
      ...phoneIds.filter((id) => !textIdSet.has(id)),
    ].slice(0, limit);

    const loaded = new Map(
      this.loadInOrder(ordered.filter((id) => !hitById.has(id))).map((r) => [
        r.entity.id,
        r,
      ])
    );
    const results: SearchResult[] = [];
    for (const id of ordered) {
      const result = hitById.get(id) ?? loaded.get(id);
      if (result) results.push(result);
    }
    return results;
  }

  /**
   * Every contact id with an address containing the query (Story 90.3), by
   * name then id. Empty, with no read, when the query is not an email query
   * (several words, or one token under 3 characters without `@`).
   */
  private matchEmailIds(
    query: string,
    agent_scope: AgentReadScope | undefined
  ): string[] {
    const token = emailQueryToken(query);
    if (!token) return [];
    const matched = new Map<string, string | null>();
    for (const row of this.emails.listContactEmails(agent_scope)) {
      if (!matched.has(row.contact_id) && emailMatches(token, row.address)) {
        matched.set(row.contact_id, row.contact_name);
      }
    }
    return idsByName(matched);
  }

  /** Every contact id whose phone matches the query, by name then id. */
  private matchPhoneIds(
    query: string,
    options: Pick<FindContactsByPhoneOptions, 'default_country' | 'agent_scope'>
  ): string[] {
    const { phone } = parseContactQuery(query);
    if (!phone) return [];

    const rows = this.phones.listContactPhones(options.agent_scope);
    const countries = new Set<string | null>([options.default_country ?? null]);
    for (const row of rows) countries.add(row.country);
    const needles = buildPhoneNeedles(phone, [...countries]);

    const matched = new Map<string, string | null>();
    for (const row of rows) {
      if (
        !matched.has(row.contact_id) &&
        phoneMatches(needles, storedPhoneDigits(row.number))
      ) {
        matched.set(row.contact_id, row.contact_name);
      }
    }

    return idsByName(matched);
  }

  private async searchText(
    text: string,
    options: SearchContactsOptions
  ): Promise<SearchResult[]> {
    const result = await this.textSearch.fullTextSearch(
      text,
      options.entity_types,
      options.limit,
      options.agent_scope
    );
    if (!result.success) {
      throw new Error(result.error ?? 'Contact text search failed');
    }
    const hits = result.data ?? [];
    // Story 90.6: FTS (and its LIKE fallback) read the whole `properties`.
    // For a caller that may not see a kind, keep only the hits that still
    // match with those values removed, so no hit rests on a hidden value.
    const visibility = {
      match_phones: options.match_phones !== false,
      match_emails: options.match_emails !== false,
    };
    if (seesAllContactDetails(visibility)) return hits;
    return hits.filter((hit) =>
      matchesWithoutHiddenDetails(hit.entity, text, visibility)
    );
  }

  private loadInOrder(ids: string[]): SearchResult[] {
    if (ids.length === 0) return [];
    const byId = new Map(
      this.phones.findContactsByIds(ids).map((row) => [row.id, row])
    );
    const results: SearchResult[] = [];
    for (const id of ids) {
      const row = byId.get(id);
      if (row) results.push({ entity: RowTransformers.rowToEntity(row) });
    }
    return results;
  }
}
