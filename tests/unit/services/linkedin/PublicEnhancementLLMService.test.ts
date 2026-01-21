import { vi } from 'vitest';
import PublicEnhancementLLMService from '../../../../src/services/linkedin/PublicEnhancementLLMService';

describe('PublicEnhancementLLMService', () => {
  const makeDeps = (llmResp: any, searchData: any) => {
    const aiService = {
      generateResponse: vi.fn().mockResolvedValue(llmResp),
    } as any;
    const publicLinkedInScraperService = {
      searchLinkedInProfile: vi.fn().mockResolvedValue(searchData),
    } as any;
    return { aiService, publicLinkedInScraperService };
  };

  test('returns empty when name is missing', async () => {
    const { aiService, publicLinkedInScraperService } = makeDeps({ success: true, data: {} }, { success: true, data: [] });
    const svc = new PublicEnhancementLLMService(aiService, publicLinkedInScraperService);
    const out = await svc.enhanceFromPublic({ first_name: '', last_name: '' });
    expect(out.success).toBe(true);
    expect(out.data).toEqual({});
  });

  test('uses top 5 public results (Olivier Schaer) and parses LLM JSON', async () => {
    const directoryUrl = 'https://www.linkedin.com/pub/dir/Olivier/Schaer';
    const llm = { success: true, data: { response: JSON.stringify({ linkedinUrl: directoryUrl, jobTitle: 'Founder' }) } };
    const search = { success: true, data: { items: [
      { title: 'Olivier Schaer - Directory', url: directoryUrl, snippet: 'Public LinkedIn directory results' },
      { title: 'O. Schaer - Profile', url: 'https://linkedin.com/in/o-schaer', snippet: '...' },
    ] } };
    const { aiService, publicLinkedInScraperService } = makeDeps(llm, search);
    const providers = [
      async () => [
        { title: 'Olivier Schaer - Directory', url: directoryUrl, snippet: 'Public LinkedIn directory results', source: 'linkedin.com/pub/dir' },
        { title: 'Olivier Schaer - Profile (Crunchbase)', url: 'https://www.crunchbase.com/person/olivier-schaer', snippet: '...', source: 'crunchbase' },
      ],
    ];
    const providerWeights = { 'linkedin.com/pub/dir': 1.0, crunchbase: 0.7 } as any;
    const svc = new PublicEnhancementLLMService(aiService, publicLinkedInScraperService, undefined as any, providers, providerWeights);
    const out = await svc.enhanceFromPublic({ first_name: 'Olivier', last_name: 'Schaer', company: 'Acme' });
    expect(out.success).toBe(true);
    expect(out.data).toEqual({ linkedinUrl: directoryUrl, jobTitle: 'Founder' });
  });

  test('returns empty on LLM failure', async () => {
    const { aiService, publicLinkedInScraperService } = makeDeps({ success: false }, { success: true, data: { items: [] } });
    const svc = new PublicEnhancementLLMService(aiService, publicLinkedInScraperService);
    const out = await svc.enhanceFromPublic({ first_name: 'A', last_name: 'B' });
    expect(out.success).toBe(true);
    expect(out.data).toEqual({});
  });
});


