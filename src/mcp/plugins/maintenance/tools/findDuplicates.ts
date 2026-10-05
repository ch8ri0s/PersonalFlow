// SPDX-License-Identifier: EUPL-1.2
/**
 * find-duplicates tool — List candidate duplicate contact pairs.
 * Story 32.4
 *
 * Runs the same blocked, Fellegi-Sunter-scored full scan the app uses, with
 * `persist: false`: this is a read tool, it may run on a read-only connection
 * (AD-2), and it must not add to the app's duplicate review queue. Merging
 * happens in the app, not here.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import type { DuplicateSuggestion } from '../../../../types/duplicate';
import {
  textResponse,
  errorResponse,
  mapEntityToContact,
} from '../../../utils';

/** Pairs returned per call; `total_pairs` still reports the full count. */
const MAX_PAIRS = 50;

const inputSchema = {
  contact_id: z
    .string()
    .optional()
    .describe('Only list pairs involving this contact (omit for all)'),
  threshold: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      "Minimum match confidence 0.0-1.0 (default: the app's review threshold)"
    ),
};

/** Look up each contact once and map it to the shared contact summary. */
async function resolveContacts(
  services: ServiceContainer,
  pairs: DuplicateSuggestion[]
): Promise<Map<string, Record<string, any>>> {
  const ids = [
    ...new Set(pairs.flatMap((p) => [p.contact1_id, p.contact2_id])),
  ];
  const results = await Promise.all(
    ids.map((id) => services.entityService.getEntity(id))
  );
  const contacts = new Map<string, Record<string, any>>();
  ids.forEach((id, i) => {
    // eslint-disable-next-line security/detect-object-injection -- index of ids
    const entity = results[i]?.data;
    contacts.set(id, entity ? mapEntityToContact(entity) : { id });
  });
  return contacts;
}

export function registerFindDuplicates(
  server: McpServer,
  services: ServiceContainer
): void {
  server.registerTool(
    'find-duplicates',
    {
      title: 'Find Duplicates',
      description:
        'List candidate duplicate PersonalFLOW contacts as scored pairs. Read-only: the user merges them in the app.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { contact_id, threshold } = args;

        if (contact_id) {
          const contact = await services.entityService.getEntity(contact_id);
          if (!contact.success || !contact.data) {
            return errorResponse(`Contact not found: ${contact_id}`);
          }
        }

        const scan = await services.duplicateDetectionService.runFullScan({
          similarity_threshold: threshold,
          persist: false,
        });
        if (!scan.success || !scan.data) {
          return errorResponse(
            `Error scanning for duplicates: ${scan.error || 'Failed'}`
          );
        }

        const pairs = scan.data.suggestions
          .filter(
            (p) =>
              !contact_id ||
              p.contact1_id === contact_id ||
              p.contact2_id === contact_id
          )
          .sort((a, b) => b.confidence - a.confidence);
        const shown = pairs.slice(0, MAX_PAIRS);
        const contacts = await resolveContacts(services, shown);

        return textResponse({
          pairs: shown.map((p) => ({
            contacts: [
              contacts.get(p.contact1_id),
              contacts.get(p.contact2_id),
            ],
            confidence: p.confidence,
            match_reasons: p.match_reasons.map((r) => r.field ?? r.type),
          })),
          total_pairs: pairs.length,
          truncated: pairs.length > MAX_PAIRS,
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Duplicate scan failed'}`
        );
      }
    }
  );
}
