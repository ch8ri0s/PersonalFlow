// SPDX-License-Identifier: EUPL-1.2
/**
 * find-contacts tool — Search contacts by name, email, company, tag, or free text.
 * Story 32.2
 */

import type { AgentSurfaceServices } from '../../../types';
import type { ToolResult } from '../../../toolTypes';
import type { findContactsEntry } from '../../../catalog/entries/contacts';
import type { EntryArgs } from '../../../catalog/types';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
} from '../../../utils';

type FindContactsArgs = EntryArgs<typeof findContactsEntry>;

export async function findContactsHandler(
  services: AgentSurfaceServices,
  args: FindContactsArgs
): Promise<ToolResult> {
  try {
    const { query, tag, company, limit = 20 } = args;

    const searchResult = await (services.searchService as any).search({
      query,
      entity_types: ['Contact'],
      limit,
      ...(tag ? { tags: [tag] } : {}),
    });

    if (!searchResult.success || !searchResult.data) {
      return textResponse({ contacts: [], total: 0 });
    }

    let contacts = searchResult.data.map((result: any) => {
      const entity = result.entity || result;
      return mapEntityToContact(entity);
    });

    // Client-side filter by company name if provided
    if (company) {
      const lowerCompany = company.toLowerCase();
      contacts = contacts.filter(
        (c: any) => c.company && c.company.toLowerCase().includes(lowerCompany)
      );
    }

    return textResponse({
      contacts: contacts.slice(0, limit),
      total: contacts.length,
    });
  } catch (error: any) {
    return errorResponse(`Error: ${error.message || 'Search failed'}`);
  }
}
