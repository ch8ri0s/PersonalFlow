// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  registerEmailTagWorkflowHandlers,
  type EmailTagWorkflowHandlerServices,
} from '../../../src/electron/handlers/migrated/emailTagWorkflowHandlers';
import type { EmailHeaderEnvelope } from '../../../src/plugins/core/types';

const CHANNEL = 'kg:workflow:runEmailTagExtraction';

/** Capture the registered handler so the test can invoke it. */
function captureHandler() {
  const handlers: Record<string, (params?: unknown) => Promise<unknown>> = {};
  const factory = {
    register: vi.fn(
      (config: {
        channel: string;
        handler: (p?: unknown) => Promise<unknown>;
      }) => {
        handlers[config.channel] = config.handler;
      }
    ),
  };
  return { factory, handlers };
}

function gmailEnvelope(): EmailHeaderEnvelope {
  return {
    messageId: 'm1',
    internalDate: '2026-06-01T00:00:00.000Z',
    subject: 'Project Falcon kickoff',
    fromEmail: 'alice@acme.com',
    toEmails: ['bob@acme.com'],
    ccEmails: [],
    sourcePlugin: 'gmail',
  };
}

function makeServices(
  overrides: Partial<EmailTagWorkflowHandlerServices> = {}
): { services: EmailTagWorkflowHandlerServices; created: unknown[] } {
  const created: unknown[] = [];
  const emailToContact: Record<string, string> = {
    'alice@acme.com': 'c-alice',
    'bob@acme.com': 'c-bob',
  };

  const services: EmailTagWorkflowHandlerServices = {
    kgEntityService: {
      getEntitiesByType: vi.fn(async (type: string) => ({
        success: true,
        data:
          type === 'Tag'
            ? [
                {
                  id: 't-falcon',
                  type: 'Tag',
                  name: 'Project Falcon',
                  properties: { name: 'Project Falcon' },
                  confidence: 1,
                  is_current: 1,
                  deleted_at: null,
                },
              ]
            : [],
      })),
    } as never,
    kgSearchService: {
      findByEmail: vi.fn(async (email: string) =>
        emailToContact[email]
          ? {
              success: true,
              data: [
                {
                  id: `e-${email}`,
                  type: 'Email',
                  name: email,
                  properties: {},
                  confidence: 1,
                  is_current: 1,
                  deleted_at: null,
                },
              ],
            }
          : { success: true, data: [] }
      ),
    } as never,
    kgRelationshipService: {
      queryRelations: vi.fn(async (opts: Record<string, unknown>) => {
        if (opts.relation_type === 'tagged_with') {
          return { success: true, data: [] };
        }
        // has_email reverse lookup
        const emailEntityId = String(opts.to_entity_id ?? '');
        const email = emailEntityId.replace(/^e-/, '');
        const contactId = emailToContact[email];
        return {
          success: true,
          data: contactId
            ? [
                {
                  id: 'r',
                  from_entity_id: contactId,
                  to_entity_id: emailEntityId,
                  relation_type: 'has_email',
                },
              ]
            : [],
        };
      }),
    } as never,
    suggestionRepository: {
      create: vi.fn(async (input: unknown) => {
        created.push(input);
        return { id: `s-${created.length}` };
      }),
      findWithOptions: vi.fn(async () => []),
    } as never,
    pluginRegistry: {
      getPlugin: vi.fn(() => ({
        status: 'loaded' as const,
        plugin: {
          name: 'gmail',
          async *emitHeaders() {
            yield gmailEnvelope();
          },
          onLoad: async () => {},
          onUnload: async () => {},
          healthCheck: async () => ({ ok: true }),
        },
      })),
    },
    ...overrides,
  };

  return { services, created };
}

describe('registerEmailTagWorkflowHandlers', () => {
  beforeEach(() => vi.clearAllMocks());

  it('registers the runEmailTagExtraction channel', () => {
    const { factory } = captureHandler();
    const { services } = makeServices();
    registerEmailTagWorkflowHandlers(factory as never, services);
    expect(factory.register).toHaveBeenCalledWith(
      expect.objectContaining({ channel: CHANNEL })
    );
  });

  it('runs the Gmail source and creates tag_link suggestions', async () => {
    const { factory, handlers } = captureHandler();
    const { services, created } = makeServices();
    registerEmailTagWorkflowHandlers(factory as never, services);

    const result = (await handlers[CHANNEL]({})) as {
      success: boolean;
      data: { total: { suggestionsCreated: number } };
    };

    expect(result.success).toBe(true);
    expect(result.data.total.suggestionsCreated).toBe(2); // alice + bob
    expect(created).toHaveLength(2);
  });

  it('no-ops the Gmail source when the plugin is not loaded', async () => {
    const { factory, handlers } = captureHandler();
    const { services, created } = makeServices({
      pluginRegistry: { getPlugin: vi.fn(() => undefined) },
    });
    registerEmailTagWorkflowHandlers(factory as never, services);

    const result = (await handlers[CHANNEL]({})) as {
      success: boolean;
      data: { gmail: { envelopesProcessed: number } };
    };
    expect(result.success).toBe(true);
    expect(result.data.gmail.envelopesProcessed).toBe(0);
    expect(created).toHaveLength(0);
  });

  it('returns an error when KG services are unavailable', async () => {
    const { factory, handlers } = captureHandler();
    const { services } = makeServices({ kgEntityService: null });
    registerEmailTagWorkflowHandlers(factory as never, services);

    const result = (await handlers[CHANNEL]({})) as {
      success: boolean;
      error: string;
    };
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unavailable/i);
  });
});
