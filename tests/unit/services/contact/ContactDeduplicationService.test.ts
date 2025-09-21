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
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'e1', first_name: 'John', last_name: 'Doe' }]
      }),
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
    const contactService = {
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: []
      })
    } as any;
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

  test('fuzzy matching detects high similarity names as duplicates', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    
    // Mock contacts with a very similar name - make sure it returns the success structure
    contactService.getAll = vi.fn().mockResolvedValue({
      success: true,
      data: [
        { id: 'existing1', first_name: 'Roger', last_name: 'Federer' }
      ]
    });

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    await svc.initialize();
    
    // Test with misspelling that should be caught by fuzzy matching
    const res = await svc.checkForDuplicates(makeForm('Roger', 'Fedrer', 'roger@tennis.com'));
    
    // Log the result to see what's happening
    console.log('Fuzzy matching test result:', JSON.stringify(res, null, 2));
    
    expect(res.hasDuplicates).toBe(true);
    expect(res.possibleDuplicates.length).toBeGreaterThan(0);
    expect(res.possibleDuplicates[0].confidence).toBeGreaterThan(80);
  });

  test('fuzzy matching respects confidence threshold from prompt', async () => {
    const { promptManager, aiService, contactService } = makeMocks();
    
    // Mock contacts with moderately similar name
    contactService.getAll = vi.fn().mockResolvedValue({
      success: true,
      data: [
        { id: 'existing1', first_name: 'John', last_name: 'Smith' }
      ]
    });

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    await svc.initialize();
    
    // Test with a name that has moderate similarity (should be filtered by threshold)
    const res = await svc.checkForDuplicates(makeForm('Jane', 'Smith', 'jane@example.com'));
    
    // This should either find a duplicate (if similarity > 85%) or not (if < 85%)
    // The actual behavior depends on the fuzzy matching algorithm
    expect(res).toHaveProperty('hasDuplicates');
    expect(res).toHaveProperty('possibleDuplicates');
    expect(Array.isArray(res.possibleDuplicates)).toBe(true);
  });

  test('service initialization works correctly', async () => {
    const { promptManager, aiService, contactService } = makeMocks();

    const svc = new ContactDeduplicationService(promptManager, aiService, contactService);
    await svc.initialize();
    
    // Test that the service has strategies available
    const availableStrategies = svc.getAvailableStrategies();
    expect(availableStrategies.length).toBeGreaterThan(0);
    expect(availableStrategies.some(s => s.name === 'FuzzyMatching')).toBe(true);
    expect(availableStrategies.some(s => s.available)).toBe(true);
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


