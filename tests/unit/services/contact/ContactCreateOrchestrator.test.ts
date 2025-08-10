import { ContactCreateOrchestrator } from '../../../../src/services/contact/ContactCreateOrchestrator';

describe('ContactCreateOrchestrator - unit', () => {
  const makeServices = (overrides: any = {}) => {
    const services: any = {
      contactDeduplicationService: {
        checkForDuplicates: jest.fn().mockResolvedValue({
          hasDuplicates: false,
          confidence: 0,
          possibleDuplicates: [],
        }),
        getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
      },
      companyExtractionService: {
        extractFromEmail: jest.fn().mockResolvedValue({
          success: true,
          data: { id: 'comp-1', name: 'Acme' },
        }),
      },
      companyLLMExtractionService: {
        extractOrCreateFromInput: jest.fn().mockResolvedValue({
          success: true,
          data: { id: 'llm-7', name: 'LLM Co' },
        }),
      },
      publicLinkedInScraperService: {
        enhanceContact: jest.fn().mockResolvedValue({
          success: true,
          data: {
            jobTitle: 'CTO',
            linkedinUrl: 'https://linkedin.com/in/john',
          },
        }),
      },
      contactService: {
        update: jest.fn().mockResolvedValue({ success: true }),
      },
      companyService: {
        create: jest.fn().mockResolvedValue({
          success: true,
          data: { id: 'cmp-1', name: 'Acme' },
        }),
      },
      ...overrides,
    };
    return services;
  };

  test('runPreCreate passes when dedup below threshold', async () => {
    const services = makeServices({
      contactDeduplicationService: {
        checkForDuplicates: jest
          .fn()
          .mockResolvedValue({ hasDuplicates: true, confidence: 70 }),
        getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
      },
    });

    const input = {
      first_name: 'John',
      last_name: 'Doe',
      emails: [{ value: 'john@acme.com', isPrimary: true }],
    };
    const out = await ContactCreateOrchestrator.runPreCreate(input, services);
    expect(out).toBeTruthy();
    expect(
      services.contactDeduplicationService.checkForDuplicates
    ).toHaveBeenCalled();
  });

  test('runPreCreate blocks when dedup above threshold', async () => {
    const services = makeServices({
      contactDeduplicationService: {
        checkForDuplicates: jest
          .fn()
          .mockResolvedValue({ hasDuplicates: true, confidence: 90 }),
        getConfig: jest.fn().mockReturnValue({ confidenceThreshold: 85 }),
      },
    });

    const input = {
      first_name: 'Jane',
      last_name: 'Doe',
      emails: [{ value: 'jane@acme.com', isPrimary: true }],
    };
    await expect(
      ContactCreateOrchestrator.runPreCreate(input, services)
    ).rejects.toThrow(/Duplicate detected/);
  });

  test('runPreCreate attaches company_id and company from extractor', async () => {
    const services = makeServices({
      companyLLMExtractionService: {
        extractOrCreateFromInput: jest
          .fn()
          .mockResolvedValue({ success: true, data: null }),
      },
    });
    const input = {
      first_name: 'Sam',
      last_name: 'Lee',
      emails: [{ value: 'sam@acme.com', isPrimary: true }],
    };
    const out = await ContactCreateOrchestrator.runPreCreate(input, services);
    expect(out.company_id).toBe('comp-1');
    expect(out.company).toBe('Acme');
  });

  test('runPreCreate prefers LLM company decision when available', async () => {
    const services = makeServices({
      companyLLMExtractionService: {
        extractOrCreateFromInput: jest.fn().mockResolvedValue({
          success: true,
          data: { id: 'llm-8', name: 'LLM Preferred' },
        }),
      },
      companyExtractionService: { extractFromEmail: jest.fn() },
    });
    const input = {
      first_name: 'Nina',
      last_name: 'P',
      emails: [{ value: 'nina@newco.com', isPrimary: true }],
    };
    const out = await ContactCreateOrchestrator.runPreCreate(input, services);
    expect(out.company_id).toBe('llm-8');
    expect(out.company).toBe('LLM Preferred');
    expect(
      services.companyExtractionService.extractFromEmail
    ).not.toHaveBeenCalled();
  });

  test('runPreCreate swallows extraction errors (non-fatal) when both LLM and legacy fail/return null', async () => {
    const services = makeServices({
      companyLLMExtractionService: {
        extractOrCreateFromInput: jest
          .fn()
          .mockResolvedValue({ success: true, data: null }),
      },
      companyExtractionService: {
        extractFromEmail: jest.fn().mockRejectedValue(new Error('network')),
      },
    });
    const input = {
      first_name: 'Ana',
      last_name: 'Fox',
      emails: [{ value: 'ana@acme.com', isPrimary: true }],
    };
    const out = await ContactCreateOrchestrator.runPreCreate(input, services);
    expect(out.company_id).toBeUndefined();
    expect(out.company).toBeUndefined();
  });

  test('creates company via LLM result when only name/domain present (no id)', async () => {
    const services = makeServices({
      companyLLMExtractionService: {
        extractOrCreateFromInput: jest.fn().mockResolvedValue({
          success: true,
          data: { name: 'Logitech', domain: 'logitech.com' },
        }),
      },
      companyService: {
        create: jest.fn().mockResolvedValue({
          success: true,
          data: { id: 'cmp-123', name: 'Logitech' },
        }),
      },
    });
    const input = {
      first_name: 'Dana',
      last_name: 'Scully',
      emails: [{ value: 'dana.scully@logitech.com', isPrimary: true }],
    };
    const out = await ContactCreateOrchestrator.runPreCreate(
      input,
      services as any
    );
    expect(services.companyService.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Logitech', domain: 'logitech.com' })
    );
    expect(out.company_id).toBe('cmp-123');
    expect(out.company).toBe('Logitech');
  });

  test('creates company via rule-based extractor when only name/domain present (no id)', async () => {
    const services = makeServices({
      companyLLMExtractionService: {
        extractOrCreateFromInput: jest
          .fn()
          .mockResolvedValue({ success: true, data: null }),
      },
      companyExtractionService: {
        extractFromEmail: jest.fn().mockResolvedValue({
          success: true,
          data: { name: 'Globex', domain: 'globex.com' },
        }),
      },
      companyService: {
        create: jest.fn().mockResolvedValue({
          success: true,
          data: { id: 'cmp-9', name: 'Globex' },
        }),
      },
    });
    const input = {
      first_name: 'Hank',
      last_name: 'Scorpio',
      emails: [{ value: 'hank@globex.com', isPrimary: true }],
    };
    const out = await ContactCreateOrchestrator.runPreCreate(
      input,
      services as any
    );
    expect(
      services.companyExtractionService.extractFromEmail
    ).toHaveBeenCalledWith('hank@globex.com');
    expect(services.companyService.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Globex', domain: 'globex.com' })
    );
    expect(out.company_id).toBe('cmp-9');
    expect(out.company).toBe('Globex');
  });

  test('runPostCreate updates job title and LinkedIn URL when enrichment returns data', async () => {
    const services = makeServices();
    const contact: any = { id: 'c1', first_name: 'John', last_name: 'Doe' };
    await ContactCreateOrchestrator.runPostCreate(contact, services);
    expect(
      services.publicLinkedInScraperService.enhanceContact
    ).toHaveBeenCalled();
    expect(services.contactService.update).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        job_title: 'CTO',
        linkedin_url: 'https://linkedin.com/in/john',
      })
    );
  });

  test('runPostCreate swallows enrichment errors', async () => {
    const services = makeServices({
      publicLinkedInScraperService: {
        enhanceContact: jest.fn().mockRejectedValue(new Error('rate limit')),
      },
    });
    const contact: any = { id: 'c2', first_name: 'Zoe', last_name: 'King' };
    await expect(
      ContactCreateOrchestrator.runPostCreate(contact, services)
    ).resolves.toBeUndefined();
    expect(services.contactService.update).not.toHaveBeenCalled();
  });
});
