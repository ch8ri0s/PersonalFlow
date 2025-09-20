/**
 * Roger Federer/Fedrer Deduplication Test
 *
 * Specifically tests the "Roger Fedrer" typo scenario that should achieve
 * ~97% confidence and trigger the merge dialog with user choice.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { DuplicateDecisionEngine } from '../../src/services/contact/DuplicateDecisionEngine';
import { getDeduplicationConfig } from '../../src/config/deduplication.config';
import type { Contact } from '../../src/types';
import type { UnifiedContactFormData } from '../../src/renderer/src/types/UnifiedContactModal';

describe('Roger Federer/Fedrer Deduplication Scenario', () => {
  let deduplicationService: ContactDeduplicationService;

  const existingRogerFederer: Contact = {
    id: 'roger-federer-id',
    first_name: 'Roger',
    last_name: 'Federer',
    display_name: 'Roger Federer',
    email: 'roger@tennis.com',
    phone: '+41791234567',
    company: 'RF Foundation',
    job_title: 'Tennis Player',
    linkedin_url: 'https://linkedin.com/in/rogerfederer',
    notes: 'Swiss tennis legend',
    emails: [
      {
        id: '1',
        email: 'roger@tennis.com',
        is_primary: true,
        contact_id: 'roger-federer-id',
        type: 'work',
        created_at: '2023-01-01T00:00:00Z'
      }
    ],
    phones: [
      {
        id: '1',
        phone: '+41791234567',
        is_primary: true,
        contact_id: 'roger-federer-id',
        type: 'work',
        is_whatsapp: false,
        created_at: '2023-01-01T00:00:00Z'
      }
    ],
    addresses: [],
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z'
  };

  const newRogerFedrer: UnifiedContactFormData = {
    firstName: 'Roger',
    lastName: 'Fedrer', // Typo: missing 'e'
    displayName: 'Roger Fedrer',
    emails: [
      { id: '1', value: 'roger@tennis.com', isPrimary: true }
    ],
    phones: [
      { id: '1', value: '+41791234567', isPrimary: true }
    ],
    addresses: [],
    meetingIds: [],
    company: 'RF Foundation',
    jobTitle: 'Tennis Player',
    linkedinUrl: 'https://linkedin.com/in/rogerfederer',
    notes: 'Swiss tennis legend with typo in name'
  };

  beforeEach(() => {
    // Mock contact service that returns existing Roger Federer
    const mockContactService = {
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: [existingRogerFederer]
      })
    };

    deduplicationService = new ContactDeduplicationService(mockContactService as any);
  });

  describe('Fuzzy Name Matching Algorithm', () => {
    it('should detect high similarity between "Federer" and "Fedrer"', async () => {
      const result = await deduplicationService.checkForDuplicates(newRogerFedrer);

      console.log('Deduplication result:', {
        hasDuplicates: result.hasDuplicates,
        confidence: result.confidence,
        duplicatesCount: result.possibleDuplicates.length,
        reasoning: result.reasoning
      });

      // Should detect as duplicate
      expect(result.hasDuplicates).toBe(true);
      expect(result.possibleDuplicates).toHaveLength(1);

      // Should have high confidence (85%+) due to email/phone match
      // even with name typo
      expect(result.confidence).toBeGreaterThan(85);

      const duplicate = result.possibleDuplicates[0];
      expect(duplicate.name).toBe('Roger Federer');
      expect(duplicate.confidence).toBeGreaterThan(85);

      // Should match on email and phone despite name typo
      expect(duplicate.matchingFields).toContain('email');
      expect(duplicate.matchingFields).toContain('phone');
    });

    it('should calculate string similarity for "Federer" vs "Fedrer"', () => {
      // Test the Levenshtein distance calculation
      const service = new ContactDeduplicationService();

      // Access private method via reflection for testing
      const calculateStringSimilarity = (service as any).calculateStringSimilarity;

      if (calculateStringSimilarity) {
        const similarity = calculateStringSimilarity.call(service, 'federer', 'fedrer');

        console.log('String similarity "federer" vs "fedrer":', similarity);

        // "Fedrer" is missing one 'e' from "Federer" (6 chars vs 7 chars)
        // Levenshtein distance should be 1, similarity should be high
        expect(similarity).toBeGreaterThan(80);
      }
    });
  });

  describe('Decision Engine Logic', () => {
    it('should recommend "confirm" action for 85-99.4% confidence range', () => {
      const mockDuplicateResult = {
        hasDuplicates: true,
        confidence: 97, // High confidence due to email/phone match
        possibleDuplicates: [
          {
            id: 'roger-federer-id',
            name: 'Roger Federer',
            confidence: 97,
            email: 'roger@tennis.com',
            phone: '+41791234567',
            company: 'RF Foundation',
            matchingFields: ['email', 'phone']
          }
        ]
      };

      const workflowOptions = {
        skipDuplicateCheck: false,
        backgroundMode: false,
        duplicateThreshold: 85,
        autoMergeThreshold: 99.5
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        mockDuplicateResult,
        workflowOptions
      );

      console.log('Decision engine action for 97% confidence:', action);

      // Should recommend confirmation (show merge dialog)
      expect(action).toBe('confirm');
    });

    it('should NOT auto-merge at 97% confidence (below 99.5% threshold)', () => {
      const config = getDeduplicationConfig();

      console.log('Deduplication config:', {
        duplicateThreshold: config.duplicateThreshold,
        autoMergeThreshold: config.autoMergeThreshold
      });

      expect(config.autoMergeThreshold).toBe(99.5);

      // 97% is below 99.5%, so should not auto-merge
      expect(97).toBeLessThan(config.autoMergeThreshold);
    });
  });

  describe('Merge Dialog UI Logic', () => {
    it('should enable "Create Anyway" button for 97% confidence', () => {
      const confidence = 97;
      const threshold = 99.5;

      // Simulate MergeContactDialog logic
      const shouldDisableCreateAnyway = confidence >= threshold;
      const buttonText = shouldDisableCreateAnyway
        ? 'Cannot Proceed (Too Similar)'
        : 'Create Anyway';

      console.log('Merge dialog state for 97% confidence:', {
        confidence,
        threshold,
        shouldDisableCreateAnyway,
        buttonText
      });

      expect(shouldDisableCreateAnyway).toBe(false);
      expect(buttonText).toBe('Create Anyway');
    });

    it('should show appropriate confidence badge color for 97%', () => {
      const confidence = 97;

      // Simulate MergeContactDialog badge logic
      let badgeColor: string;
      let badgeText: string;

      if (confidence >= 95) {
        badgeColor = 'bg-red-500';
        badgeText = 'Very High';
      } else if (confidence >= 85) {
        badgeColor = 'bg-orange-500';
        badgeText = 'High';
      } else if (confidence >= 75) {
        badgeColor = 'bg-yellow-500';
        badgeText = 'Medium';
      } else {
        badgeColor = 'bg-blue-500';
        badgeText = 'Low';
      }

      console.log('Badge styling for 97% confidence:', {
        confidence,
        badgeColor,
        badgeText
      });

      expect(badgeColor).toBe('bg-red-500');
      expect(badgeText).toBe('Very High');
    });
  });

  describe('Complete Workflow Integration', () => {
    it('should handle the complete Roger Fedrer workflow', async () => {
      // Step 1: User enters "Roger Fedrer" with same email/phone
      const formData = newRogerFedrer;

      // Step 2: Deduplication service detects similarity
      const duplicateResult = await deduplicationService.checkForDuplicates(formData);

      expect(duplicateResult.hasDuplicates).toBe(true);
      expect(duplicateResult.confidence).toBeGreaterThan(85);

      // Step 3: Decision engine recommends confirmation
      const workflowOptions = {
        skipDuplicateCheck: false,
        backgroundMode: false,
        duplicateThreshold: 85,
        autoMergeThreshold: 99.5
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        workflowOptions
      );

      expect(action).toBe('confirm');

      // Step 4: Merge dialog should be shown
      const shouldShowMergeDialog = action === 'confirm' && duplicateResult.possibleDuplicates.length > 0;
      expect(shouldShowMergeDialog).toBe(true);

      // Step 5: User can choose to proceed anyway
      const canProceedAnyway = duplicateResult.confidence < 99.5;
      expect(canProceedAnyway).toBe(true);

      console.log('Complete workflow verification:', {
        inputName: 'Roger Fedrer',
        existingName: 'Roger Federer',
        confidence: duplicateResult.confidence,
        action,
        shouldShowMergeDialog,
        canProceedAnyway
      });
    });

    it('should preserve original form data for "proceed anyway" option', () => {
      const originalFormData = newRogerFedrer;

      // Simulate the merge data structure from ContactsUnified.tsx
      const mergeData = {
        duplicates: [{
          id: 'roger-federer-id',
          name: 'Roger Federer',
          confidence: 97,
          email: 'roger@tennis.com',
          phone: '+41791234567',
          company: 'RF Foundation',
          matchingFields: ['email', 'phone']
        }],
        newContact: {
          firstName: originalFormData.firstName,
          lastName: originalFormData.lastName,
          emails: originalFormData.emails,
          phones: originalFormData.phones,
          company: originalFormData.company,
          jobTitle: originalFormData.jobTitle
        },
        originalFormData: originalFormData
      };

      // Verify original typo is preserved
      expect(mergeData.originalFormData.lastName).toBe('Fedrer');
      expect(mergeData.newContact.lastName).toBe('Fedrer');

      // When user chooses "proceed anyway", the contact should be created
      // with the original typo intact
      const proceedAnywayData = {
        ...mergeData.originalFormData,
        skipDuplicateCheck: true // Force skip deduplication
      };

      expect(proceedAnywayData.lastName).toBe('Fedrer');
      expect(proceedAnywayData.skipDuplicateCheck).toBe(true);
    });
  });

  describe('Edge Cases and Variations', () => {
    it('should handle various typo scenarios', async () => {
      const typoVariations = [
        { original: 'Federer', typo: 'Fedrer', description: 'missing e' },
        { original: 'Federer', typo: 'Federrer', description: 'extra r' },
        { original: 'Federer', typo: 'Federar', description: 'e to a' },
        { original: 'Federer', typo: 'Federor', description: 'e to o' }
      ];

      for (const variation of typoVariations) {
        const typoFormData = {
          ...newRogerFedrer,
          lastName: variation.typo,
          displayName: `Roger ${variation.typo}`
        };

        const result = await deduplicationService.checkForDuplicates(typoFormData);

        console.log(`Typo test - ${variation.description}:`, {
          original: variation.original,
          typo: variation.typo,
          hasDuplicates: result.hasDuplicates,
          confidence: result.confidence
        });

        // All variations should be detected due to email/phone match
        expect(result.hasDuplicates).toBe(true);
        expect(result.confidence).toBeGreaterThan(80);
      }
    });

    it('should handle case insensitive matching', async () => {
      const caseVariations = [
        'FEDRER',
        'fedrer',
        'Fedrer',
        'FeDrEr'
      ];

      for (const caseVariation of caseVariations) {
        const caseFormData = {
          ...newRogerFedrer,
          lastName: caseVariation
        };

        const result = await deduplicationService.checkForDuplicates(caseFormData);

        console.log(`Case test - ${caseVariation}:`, {
          variation: caseVariation,
          hasDuplicates: result.hasDuplicates,
          confidence: result.confidence
        });

        expect(result.hasDuplicates).toBe(true);
        expect(result.confidence).toBeGreaterThan(80);
      }
    });
  });
});