/**
 * Integration test for contact creation orchestration
 * Verifies: server-side dedup blocking, company auto-extraction, and post-create enrichment
 */
import { jest } from '@jest/globals';

// Minimal IPC mock layer
const ipcInvoke = async (channel: string, ...args: any[]) => {
  // Route to mocked handlers map in test environment
  const handler = (global as any).__ipcHandlers?.get(channel);
  if (!handler) throw new Error(`No handler for ${channel}`);
  return handler(...args);
};

describe('Contact creation orchestration - integration', () => {
  beforeAll(() => {
    // Build a minimal handler registry in globals for this test
    (global as any).__ipcHandlers = new Map<string, Function>();

    // Mock services
    const services: any = {
      contactDeduplicationService: {
        checkForDuplicates: jest.fn().mockResolvedValue({ hasDuplicates: false, confidence: 0 }),
        getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
      },
      companyExtractionService: {
        extractFromEmail: jest.fn().mockResolvedValue({ success: true, data: { id: 'comp-9', name: 'Globex' } }),
      },
      publicLinkedInScraperService: {
        enhanceContact: jest.fn().mockResolvedValue({ success: true, data: { jobTitle: 'VP Eng' } }),
      },
      contactService: {
        create: jest.fn().mockImplementation(async (data: any) => ({ success: true, data: { id: 'c-1', ...data } })),
        update: jest.fn().mockResolvedValue({ success: true }),
      },
    };

    // Register only the create handler surface we care about
    (global as any).__ipcHandlers.set('contact:create', async (data: any) => {
      // Simulate the middleware sequence executed in production
      // 1) Pre-create: dedup + extraction
      const pre = await (await import('../../../src/services/contact/ContactCreateOrchestrator')).ContactCreateOrchestrator.runPreCreate(data, services);
      // 2) Create
      const result = await services.contactService.create(pre);
      // 3) Post-create (fire and forget in app; await here for determinism)
      await (await import('../../../src/services/contact/ContactCreateOrchestrator')).ContactCreateOrchestrator.runPostCreate(result.data, services);
      return result;
    });

    (global as any).window = { api: { invoke: ipcInvoke } } as any;
  });

  test('creates, attaches company, and enriches after creation', async () => {
    const newContact = {
      first_name: 'Lara',
      last_name: 'Croft',
      emails: [{ value: 'lara@globex.com', isPrimary: true }],
    };

    const result = await (global as any).window.api.invoke('contact:create', newContact);
    expect(result.success).toBe(true);
    expect(result.data.company_id).toBe('comp-9');
  });

  test('blocks creation when dedup returns high confidence', async () => {
    (global as any).__ipcHandlers.set('contact:create', async (data: any) => {
      const services: any = (global as any).__servicesOverride || {};
      const orch = (await import('../../../src/services/contact/ContactCreateOrchestrator')).ContactCreateOrchestrator;
      await orch.runPreCreate(data, {
        contactDeduplicationService: {
          checkForDuplicates: jest.fn().mockResolvedValue({ hasDuplicates: true, confidence: 95 }),
          getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
        },
        companyExtractionService: { extractFromEmail: jest.fn().mockResolvedValue({ success: true, data: null }) },
      } as any);
      return { success: true };
    });

    await expect((global as any).window.api.invoke('contact:create', { first_name: 'Dup', last_name: 'User' }))
      .rejects.toThrow(/Duplicate detected/);
  });

  test('allows creation when dedup confidence below threshold', async () => {
    (global as any).__ipcHandlers.set('contact:create', async (data: any) => {
      const services: any = {
        contactDeduplicationService: {
          checkForDuplicates: jest.fn().mockResolvedValue({ hasDuplicates: true, confidence: 84 }),
          getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
        },
        companyExtractionService: {
          extractFromEmail: jest.fn().mockResolvedValue({ success: true, data: { id: 'comp-low', name: 'LowCo' } }),
        },
        publicLinkedInScraperService: {
          enhanceContact: jest.fn().mockResolvedValue({ success: true, data: {} }),
        },
        contactService: {
          create: jest.fn().mockImplementation(async (payload: any) => ({ success: true, data: { id: 'c-low', ...payload } })),
          update: jest.fn().mockResolvedValue({ success: true }),
        },
      };
      const { ContactCreateOrchestrator } = await import('../../../src/services/contact/ContactCreateOrchestrator');
      const pre = await ContactCreateOrchestrator.runPreCreate({
        first_name: 'Below',
        last_name: 'Threshold',
        emails: [{ value: 'below@low.co', isPrimary: true }],
      }, services);
      const created = await services.contactService.create(pre);
      await ContactCreateOrchestrator.runPostCreate(created.data, services);
      return created;
    });

    const result = await (global as any).window.api.invoke('contact:create', { first_name: 'Below', last_name: 'Threshold', emails: [{ value: 'below@low.co', isPrimary: true }] });
    expect(result.success).toBe(true);
    expect(result.data.id).toBe('c-low');
  });

  test('blocks creation when dedup confidence equals threshold', async () => {
    (global as any).__ipcHandlers.set('contact:create', async (data: any) => {
      const services: any = {
        contactDeduplicationService: {
          checkForDuplicates: jest.fn().mockResolvedValue({ hasDuplicates: true, confidence: 85 }),
          getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
        },
        companyExtractionService: { extractFromEmail: jest.fn().mockResolvedValue({ success: true, data: null }) },
      };
      const { ContactCreateOrchestrator } = await import('../../../src/services/contact/ContactCreateOrchestrator');
      await ContactCreateOrchestrator.runPreCreate(data, services);
      return { success: true };
    });

    await expect((global as any).window.api.invoke('contact:create', { first_name: 'Equal', last_name: 'Threshold' }))
      .rejects.toThrow(/Duplicate detected/);
  });

  test('falls back to rule-based company extraction when LLM company service fails', async () => {
    (global as any).__ipcHandlers.set('contact:create', async (data: any) => {
      const services: any = {
        contactDeduplicationService: {
          checkForDuplicates: jest.fn().mockResolvedValue({ hasDuplicates: false, confidence: 0 }),
          getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
        },
        companyLLMExtractionService: {
          extractOrCreateFromInput: jest.fn().mockRejectedValue(new Error('LLM failed')),
        },
        companyExtractionService: {
          extractFromEmail: jest.fn().mockResolvedValue({ success: true, data: { id: 'comp-fallback', name: 'Fallback Inc' } }),
        },
        publicLinkedInScraperService: {
          enhanceContact: jest.fn().mockResolvedValue({ success: true, data: {} }),
        },
        contactService: {
          create: jest.fn().mockResolvedValue({ success: true, data: { id: 'c-fallback' } }),
          update: jest.fn().mockResolvedValue({ success: true }),
        },
      };
      const { ContactCreateOrchestrator } = await import('../../../src/services/contact/ContactCreateOrchestrator');
      const pre = await ContactCreateOrchestrator.runPreCreate({
        first_name: 'Rule',
        last_name: 'Fallback',
        emails: [{ value: 'rule@fallback.io', isPrimary: true }],
      }, services);
      expect(pre.company_id).toBe('comp-fallback');
      return { success: true, data: pre };
    });

    const result = await (global as any).window.api.invoke('contact:create', { first_name: 'Rule', last_name: 'Fallback', emails: [{ value: 'rule@fallback.io', isPrimary: true }] });
    expect(result.success).toBe(true);
    expect(result.data.company_id).toBe('comp-fallback');
  });

  test('post-create enrichment updates missing fields', async () => {
    const update = jest.fn().mockResolvedValue({ success: true });
    (global as any).__ipcHandlers.set('contact:create', async (data: any) => {
      const services: any = {
        contactDeduplicationService: {
          checkForDuplicates: jest.fn().mockResolvedValue({ hasDuplicates: false, confidence: 0 }),
          getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
        },
        companyExtractionService: { extractFromEmail: jest.fn().mockResolvedValue({ success: true, data: null }) },
        publicLinkedInScraperService: {
          enhanceContact: jest.fn().mockResolvedValue({ success: true, data: { jobTitle: 'VP Eng', linkedinUrl: 'https://www.linkedin.com/in/example' } }),
        },
        contactService: {
          create: jest.fn().mockImplementation(async (payload: any) => ({ success: true, data: { id: 'c-enrich', ...payload } })),
          update,
        },
      };
      const { ContactCreateOrchestrator } = await import('../../../src/services/contact/ContactCreateOrchestrator');
      const pre = await ContactCreateOrchestrator.runPreCreate({ first_name: 'Post', last_name: 'Enrich' }, services);
      const created = await services.contactService.create(pre);
      await ContactCreateOrchestrator.runPostCreate(created.data, services);
      return created;
    });

    const result = await (global as any).window.api.invoke('contact:create', { first_name: 'Post', last_name: 'Enrich' });
    expect(result.success).toBe(true);
    expect(update).toHaveBeenCalledWith('c-enrich', expect.objectContaining({ job_title: 'VP Eng', linkedin_url: 'https://www.linkedin.com/in/example' }));
  });

  test('handles missing emails and company gracefully', async () => {
    (global as any).__ipcHandlers.set('contact:create', async (data: any) => {
      const services: any = {
        contactDeduplicationService: {
          checkForDuplicates: jest.fn().mockResolvedValue({ hasDuplicates: false, confidence: 0 }),
          getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
        },
        companyExtractionService: { extractFromEmail: jest.fn() },
        publicLinkedInScraperService: { enhanceContact: jest.fn().mockResolvedValue({ success: true, data: {} }) },
        contactService: { create: jest.fn().mockResolvedValue({ success: true, data: { id: 'c-missing' } }), update: jest.fn() },
      };
      const { ContactCreateOrchestrator } = await import('../../../src/services/contact/ContactCreateOrchestrator');
      const pre = await ContactCreateOrchestrator.runPreCreate({ first_name: 'No', last_name: 'EmailOrCompany' }, services);
      expect(pre.company_id).toBeUndefined();
      const created = await services.contactService.create(pre);
      await ContactCreateOrchestrator.runPostCreate(created.data, services);
      return created;
    });

    const result = await (global as any).window.api.invoke('contact:create', { first_name: 'No', last_name: 'EmailOrCompany' });
    expect(result.success).toBe(true);
    expect(result.data.id).toBe('c-missing');
  });
});


