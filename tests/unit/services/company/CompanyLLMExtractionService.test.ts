import { vi } from 'vitest';
import CompanyLLMExtractionService from '../../../../src/services/company/CompanyLLMExtractionService';

describe('CompanyLLMExtractionService', () => {
  const makeServices = (resp: any) => {
    const aiService = {
      generateResponse: vi.fn().mockResolvedValue(resp),
    } as any;
    const companyService = {
      getAll: vi.fn().mockResolvedValue([
        { id: 'co-1', name: 'Acme', domain: 'acme.com' },
        { id: 'co-2', name: 'Globex', domain: 'globex.com' },
      ]),
      create: vi.fn().mockResolvedValue({ success: true, data: { id: 'co-9', name: 'NewCo' } }),
    } as any;
    return { aiService, companyService };
  };

  test('matches existing company when confidence >= 85', async () => {
    const decision = { matchedCompanyId: 'co-2', confidence: 90, createNew: false };
    const { aiService, companyService } = makeServices({ success: true, data: { response: JSON.stringify(decision) } });
    const svc = new CompanyLLMExtractionService(aiService, companyService);
    const out = await svc.extractOrCreateFromInput({ email: 'user@globex.com' });
    expect(out.success).toBe(true);
    expect(out.data).toEqual({ id: 'co-2', name: 'Globex' });
    expect(companyService.create).not.toHaveBeenCalled();
  });

  test('creates new company when createNew=true and suggestedName provided', async () => {
    const decision = { createNew: true, suggestedName: 'NewCo', confidence: 70 };
    const { aiService, companyService } = makeServices({ success: true, data: { response: JSON.stringify(decision) } });
    const svc = new CompanyLLMExtractionService(aiService, companyService);
    const out = await svc.extractOrCreateFromInput({ company: 'newco.io' });
    expect(out.success).toBe(true);
    expect(out.data).toEqual({ id: 'co-9', name: 'NewCo' });
    expect(companyService.create).toHaveBeenCalledWith({ name: 'NewCo' });
  });

  test('returns null on weak match without createNew', async () => {
    const decision = { matchedCompanyId: 'co-1', confidence: 50, createNew: false };
    const { aiService, companyService } = makeServices({ success: true, data: { response: JSON.stringify(decision) } });
    const svc = new CompanyLLMExtractionService(aiService, companyService);
    const out = await svc.extractOrCreateFromInput({ email: 'user@acme.com' });
    expect(out.success).toBe(true);
    expect(out.data).toBeNull();
  });

  test('swallows errors and returns null', async () => {
    const { aiService, companyService } = makeServices({ success: false });
    const svc = new CompanyLLMExtractionService(aiService, companyService);
    const out = await svc.extractOrCreateFromInput({ company: 'error.io' });
    expect(out.success).toBe(true);
    expect(out.data).toBeNull();
  });
});


