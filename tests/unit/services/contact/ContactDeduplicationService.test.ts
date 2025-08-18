import { vi } from 'vitest';
import { ContactDeduplicationService } from '../../../../src/services/contact/ContactDeduplicationService';

vi.mock('../../../../src/services/contact/deduplicationResponseParser', () => ({
  parseLLMResponse: vi.fn((data: any) => data.__mockParsed || { possibleDuplicates: [], reasoning: 'mock' }),
}));

describe('ContactDeduplicationService', () => {
  const makeMocks = () => {
    const promptManager = {
      isInitialized: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      getPrompt: vi.fn().mockResolvedValue('CONFIDENCE_THRESHOLD: 85\nPrompt body...'),
    } as any;

    const aiService = {
      generateResponse: vi.fn().mockResolvedValue({ success: true, data: { __mockParsed: { possibleDuplicates: [], reasoning: 'ok' } } }),
    } as any;

    const contactService = {
      getAll: vi.fn().mockResolvedValue([{ id: 'e1', first_name: 'John', last_name: 'Doe' }]),
    } as any;

    return { promptManager, aiService, contactService };
  };

  function makeForm(firstName = 'John', lastName = 'Doe', email = 'john@acme.com') {
    return {
      firstName,
      lastName,
      displayName: `${firstName} ${lastName}`,
      emails: [{ value: email }],
      phones: [],
      addresses: [],
      company: 'Acme',
      jobTitle: '',
      linkedinUrl: '',
    } as any;
  }

  test('returns disabled result when config.enabled is false', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    await svc.updateConfig({ enabled: false });
    const res = await svc.checkForDuplicates(makeForm());
    expect(res.hasDuplicates).toBe(false);
    expect(res.reasoning).toMatch(/disabled/i);
  });

  test('returns no duplicates when there are no existing contacts', async () => {
    const { promptManager, aiService } = makeMocks();
    const contactService = { getAll: vi.fn().mockResolvedValue([]) } as any;
    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    const res = await svc.checkForDuplicates(makeForm());
    expect(res.hasDuplicates).toBe(false);
    expect(res.possibleDuplicates.length).toBe(0);
  });

  test('applies confidence threshold from prompt (85) and filters out lower-confidence matches', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    // Mock AI to return an 80% match, which should be filtered out when threshold=85
    (aiService.generateResponse as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { __mockParsed: { possibleDuplicates: [{ id: 'c2', confidence: 80 }], reasoning: 'mock' } },
    });

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    const res = await svc.checkForDuplicates(makeForm());
    expect(res.hasDuplicates).toBe(false);
    expect(res.possibleDuplicates.length).toBe(0);
  });

  test('LLM reports ~50% (0.5) similarity → not duplicate with threshold 85', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    (aiService.generateResponse as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { __mockParsed: { possibleDuplicates: [{ id: 'cX', confidence: 50 }], reasoning: 'mock 0.5' } },
    });

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    const res = await svc.checkForDuplicates(makeForm('Alice', 'Smith', 'alice@acme.com'));
    expect(res.hasDuplicates).toBe(false);
    expect(res.possibleDuplicates.length).toBe(0);
  });

  test('LLM reports >0.85 (e.g., 86%) similarity → duplicate with threshold 85', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    (aiService.generateResponse as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { __mockParsed: { possibleDuplicates: [{ id: 'cY', confidence: 86 }], reasoning: 'mock 0.86' } },
    });

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    const res = await svc.checkForDuplicates(makeForm('Alicia', 'Smyth', 'alicia@acme.com'));
    expect(res.hasDuplicates).toBe(true);
    expect(res.possibleDuplicates[0].confidence).toBeGreaterThanOrEqual(86);
  });

  test('detects duplicates when confidence >= threshold from prompt', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    (aiService.generateResponse as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { __mockParsed: { possibleDuplicates: [{ id: 'c3', confidence: 92 }], reasoning: 'mock' } },
    });

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    const res = await svc.checkForDuplicates(makeForm());
    expect(res.hasDuplicates).toBe(true);
    expect(res.possibleDuplicates.length).toBe(1);
  });

  test('caches results for same input (prompt fetched only once)', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    (aiService.generateResponse as jest.Mock).mockResolvedValue({
      success: true,
      data: { __mockParsed: { possibleDuplicates: [], reasoning: 'ok' } },
    });

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    const form = makeForm('Amy', 'Wong', 'amy@acme.com');
    await svc.checkForDuplicates(form);
    await svc.checkForDuplicates(form);
    expect(promptManager.getPrompt).toHaveBeenCalledTimes(1);
  });

  test('falls back to fuzzy matching when AI fails', async () => {
    const { promptManager, contactService } = makeMocks();
    const aiService = { generateResponse: vi.fn().mockResolvedValue({ success: false }) } as any;
    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    const res = await svc.checkForDuplicates(makeForm('Jon', 'Do', 'jon@acme.com'));
    // Should not throw; structure should be valid
    expect(res).toHaveProperty('hasDuplicates');
    expect(res).toHaveProperty('possibleDuplicates');
  });
});


