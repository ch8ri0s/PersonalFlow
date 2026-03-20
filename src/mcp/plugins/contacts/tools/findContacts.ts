// SPDX-License-Identifier: EUPL-1.2
/**
 * find-contacts tool — Search contacts by name, email, company, tag, or free text.
 * Story 30.2
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

const inputSchema = {
  query: z.string().describe('Free text search — searches name, email, company, tags, notes'),
  tag: z.string().optional().describe('Filter by tag'),
  company: z.string().optional().describe('Filter by company name'),
  limit: z.number().optional().describe('Max results (default: 20)'),
};

export function registerFindContacts(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'find-contacts',
    {
      title: 'Find Contacts',
      description: 'Search PersonalFLOW contacts by name, email, company, tag, or free text.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { query, tag, company, limit = 20 } = args;

        const searchResult = await (services.searchService as any).search({
          query,
          entity_types: ['Contact'],
          limit,
          ...(tag ? { tags: [tag] } : {}),
        });

        if (!searchResult.success || !searchResult.data) {
          return {
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify({ contacts: [], total: 0 }, null, 2),
              },
            ],
          };
        }

        let contacts = searchResult.data.map((result: any) => {
          const entity = result.entity || result;
          const props = entity.properties || {};
          return {
            id: entity.id,
            first_name: props.first_name || '',
            last_name: props.last_name || '',
            company: props.company || null,
            job_title: props.job_title || null,
            tags: props.tags || [],
            emails: props.emails?.map((e: any) => e.address || e) || [],
          };
        });

        // Client-side filter by company name if provided
        if (company) {
          const lowerCompany = company.toLowerCase();
          contacts = contacts.filter(
            (c: any) =>
              c.company && c.company.toLowerCase().includes(lowerCompany)
          );
        }

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                { contacts: contacts.slice(0, limit), total: contacts.length },
                null,
                2
              ),
            },
          ],
        };
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Search failed'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
