import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { PromptManager } from '../../src/services/PromptManager';
import AIService from '../../src/services/AIService';
import { ContactService } from '../../src/services/ContactService';
import { DatabaseService } from '../../src/services/database';
import { SettingsService } from '../../src/services/SettingsService';
import { UnifiedContactFormData } from '../../src/renderer/src/types/UnifiedContactModal';

describe('Contact Deduplication Integration Tests', () => {
  let deduplicationService: ContactDeduplicationService;
  let promptManager: PromptManager;
  let aiService: AIService;
  let contactService: ContactService;
  let db: DatabaseService;
  let settings: SettingsService;

  beforeEach(async () => {
    // Initialize services
    db = new DatabaseService();
    await db.initialize();

    settings = new SettingsService(db);
    await settings.initialize();

    promptManager = new PromptManager();
    await promptManager.initialize();

    aiService = new AIService(settings, null);
    await aiService.initialize();

    contactService = new ContactService(db);
    await contactService.initialize();

    deduplicationService = new ContactDeduplicationService(
      promptManager,
      aiService,
      contactService
    );
    await deduplicationService.initialize();
  });

  afterEach(async () => {
    // Cleanup
    await db.close();
  });

  it('should load deduplication prompt successfully', async () => {
    const prompt = await promptManager.getPrompt('contact-deduplication', 'prompt');
    expect(prompt).toBeDefined();
    expect(prompt).toContain('You are an expert contact deduplication system');
  });

  it('should handle deduplication with no existing contacts', async () => {
    const testContact: UnifiedContactFormData = {
      firstName: 'Roger',
      lastName: 'Federer',
      emails: [{ value: 'theboss@aol.com', label: 'Personal' }],
      phones: [{ value: '', label: 'Mobile' }],
      company: 'A',
      jobTitle: ''
    };

    const result = await deduplicationService.checkForDuplicates(testContact);

    expect(result).toBeDefined();
    expect(result.hasDuplicates).toBe(false);
    expect(result.confidence).toBe(0);
    expect(result.possibleDuplicates).toEqual([]);
    expect(result.reasoning).toContain('No existing contacts');
  });

  it('should handle deduplication errors gracefully', async () => {
    // Test with invalid contact data
    const invalidContact = {} as UnifiedContactFormData;

    const result = await deduplicationService.checkForDuplicates(invalidContact);

    expect(result).toBeDefined();
    expect(result.hasDuplicates).toBe(false);
    expect(result.confidence).toBe(0);
    expect(result.possibleDuplicates).toEqual([]);
    // Should not throw error, should return safe fallback
  });

  it('should cache deduplication results', async () => {
    const testContact: UnifiedContactFormData = {
      firstName: 'Test',
      lastName: 'User',
      emails: [{ value: 'test@example.com', label: 'Personal' }],
      phones: [{ value: '', label: 'Mobile' }],
      company: 'Test Company',
      jobTitle: ''
    };

    // First call
    const result1 = await deduplicationService.checkForDuplicates(testContact);
    
    // Second call should use cache
    const result2 = await deduplicationService.checkForDuplicates(testContact);

    expect(result1).toEqual(result2);
  });

  it('should return valid deduplication configuration', () => {
    const config = deduplicationService.getConfig();
    
    expect(config).toBeDefined();
    expect(config.enabled).toBe(true);
    expect(config.confidenceThreshold).toBeGreaterThan(0);
    expect(config.checkFields).toContain('firstName');
    expect(config.checkFields).toContain('lastName');
  });
}); 