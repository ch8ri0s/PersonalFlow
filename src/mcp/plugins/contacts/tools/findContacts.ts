// SPDX-License-Identifier: EUPL-1.2
/**
 * find-contacts tool — Search contacts by name, email, phone, company or tag.
 * Story 32.2; Story 90.6: name, email and phone lookups go through the
 * in-app deterministic matcher (`ContactLookupService`, via
 * `AgentReadService.searchContacts`), so assistants find the same contacts
 * as in-app search, minus those out of scope.
 */

import { FIND_CONTACTS } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
} from '../../../utils';

/** No settings on the call: match no email or phone (fail closed). */
const NO_CONTACT_DETAILS = { match_phones: false, match_emails: false };

export function createFindContactsHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof FIND_CONTACTS> {
  return async (args, { scope, contact_lookup }) => {
    try {
      const { query, tag, company, limit = 20 } = args;

      // Story 72.5: scoped in SQL; a contact whose company is hidden comes
      // back without it (D2), so the company filter below cannot match it.
      let contacts = (
        await services.agentReadService.searchContacts(scope, {
          query,
          limit,
          // FR-L23: never match a kind the assistant does not receive.
          ...(contact_lookup ?? NO_CONTACT_DETAILS),
        })
      ).map((entity) => mapEntityToContact(entity));

      // Client-side filter by company name if provided
      if (company) {
        const lowerCompany = company.toLowerCase();
        contacts = contacts.filter((c: any) =>
          c.company?.toLowerCase().includes(lowerCompany)
        );
      }

      // Client-side filter by tag if provided (exact name, case-insensitive)
      if (tag) {
        const lowerTag = tag.trim().toLowerCase();
        contacts = contacts.filter((c: any) =>
          (Array.isArray(c.tags) ? c.tags : []).some(
            (t: unknown) =>
              typeof t === 'string' && t.toLowerCase() === lowerTag
          )
        );
      }

      return textResponse({
        contacts: contacts.slice(0, limit),
        total: contacts.length,
      });
    } catch (error: any) {
      return errorResponse(`Error: ${error.message || 'Search failed'}`);
    }
  };
}
