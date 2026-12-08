// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactLookupService (Story 90.4) — deterministic contact search: a phone
 * leg (the pure matcher in `contacts/phoneQuery.ts` over the current contact
 * phones) put together with the text leg behind one call. No model, no AI
 * call.
 *
 * The text leg is today's `FullTextSearchService.fullTextSearch`; it is the
 * slot Story 90.3's name/email matcher replaces.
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

export class ContactLookupService {
  private readonly phones: ContactPhoneReads;
  private readonly textSearch: ContactTextSearch;

  constructor(deps: ContactLookupServiceDeps) {
    this.phones = deps.phones;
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
   * phone leg the phone run. Union order: contacts matched by both, then the
   * other text results in FTS order, then phone-only matches (by name).
   * Capped at `limit`.
   */
  async searchContacts(
    query: string,
    options: SearchContactsOptions
  ): Promise<SearchResult[]> {
    const { limit, entity_types, agent_scope } = options;
    if (limit <= 0) return [];
    const parsed = parseContactQuery(query);
    const runPhoneLeg =
      parsed.phone !== null &&
      (!entity_types?.length || entity_types.includes('Contact'));

    const phoneIds = runPhoneLeg
      ? this.matchPhoneIds(query, { agent_scope })
      : [];
    // The text leg drops the phone run only when a phone leg runs AND text
    // remains (`Al 1234`). A digits-only query ("8001", "2024") or a type
    // list without Contact still reaches FTS whole, so postcodes, years and
    // company numbers keep matching as before.
    const textQuery = runPhoneLeg && parsed.text ? parsed.text : query.trim();
    const textHits = textQuery ? await this.searchText(textQuery, options) : [];

    const phoneIdSet = new Set(phoneIds);
    const textIds = new Set(textHits.map((hit) => hit.entity.id));
    const both = textHits.filter((hit) => phoneIdSet.has(hit.entity.id));
    const textOnly = textHits.filter((hit) => !phoneIdSet.has(hit.entity.id));
    const ranked = [...both, ...textOnly].slice(0, limit);
    const room = limit - ranked.length;
    const phoneOnly =
      room > 0
        ? this.loadInOrder(
            phoneIds.filter((id) => !textIds.has(id)).slice(0, room)
          )
        : [];
    return [...ranked, ...phoneOnly];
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

    return [...matched.entries()]
      .sort(
        ([idA, nameA], [idB, nameB]) =>
          compareText(nameA, nameB) || compareText(idA, idB)
      )
      .map(([id]) => id);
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
    return result.data ?? [];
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
