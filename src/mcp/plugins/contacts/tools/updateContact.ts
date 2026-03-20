// SPDX-License-Identifier: EUPL-1.2
/**
 * update-contact tool — Update any contact fields (partial update).
 * Story 30.2
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';

const inputSchema = {
  id: z.string().describe('Contact entity ID to update'),
  first_name: z.string().optional().describe('Updated first name'),
  last_name: z.string().optional().describe('Updated last name'),
  emails: z.array(z.string()).optional().describe('Replace all emails'),
  phones: z.array(z.string()).optional().describe('Replace all phones'),
  company: z.string().optional().describe('Change company (updates works_at relation)'),
  job_title: z.string().optional().describe('Updated job title'),
  tags: z.array(z.string()).optional().describe('Replace all tags'),
  linkedin_url: z.string().optional().describe('Updated LinkedIn URL'),
};

/** Build properties update payload from partial args. */
function buildUpdatePayload(updates: Omit<z.infer<z.ZodObject<typeof inputSchema>>, 'id'>): Record<string, any> {
  const properties: Record<string, any> = {};

  if (updates.first_name !== undefined) properties.first_name = updates.first_name;
  if (updates.last_name !== undefined) properties.last_name = updates.last_name;
  if (updates.job_title !== undefined) properties.job_title = updates.job_title;
  if (updates.linkedin_url !== undefined) properties.linkedin_url = updates.linkedin_url;
  if (updates.company !== undefined) properties.company = updates.company;
  if (updates.tags !== undefined) properties.tags = updates.tags;

  if (updates.emails !== undefined) {
    properties.emails = updates.emails.map((address, i) => ({
      address,
      type: 'other',
      is_primary: i === 0,
    }));
  }

  if (updates.phones !== undefined) {
    properties.phones = updates.phones.map((number, i) => ({
      number,
      type: 'other',
      is_primary: i === 0,
    }));
  }

  return properties;
}

/** Build the success response for an updated contact entity. */
function buildUpdateResponse(entity: any): { content: { type: 'text'; text: string }[] } {
  const props = entity.properties || {};

  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            contact: {
              id: entity.id,
              first_name: props.first_name || '',
              last_name: props.last_name || '',
              company: props.company || null,
              job_title: props.job_title || null,
              tags: props.tags || [],
              emails: props.emails?.map((e: any) => e.address || e) || [],
              phones: props.phones?.map((p: any) => p.number || p) || [],
            },
          },
          null,
          2
        ),
      },
    ],
  };
}

export function registerUpdateContact(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'update-contact',
    {
      title: 'Update Contact',
      description: 'Update one or more fields on an existing PersonalFLOW contact.',
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const { id, ...updates } = args;
        const properties = buildUpdatePayload(updates);

        const result = await (services.entityService as any).updateEntity(id, {
          properties,
        });

        if (!result.success || !result.data) {
          return {
            content: [
              {
                type: 'text' as const,
                text: `Error updating contact: ${result.error || 'Not found'}`,
              },
            ],
            isError: true,
          };
        }

        return buildUpdateResponse(result.data);
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Error: ${error.message || 'Failed to update contact'}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
