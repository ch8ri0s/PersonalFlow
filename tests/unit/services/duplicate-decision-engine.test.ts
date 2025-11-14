import { describe, it, expect } from 'vitest';
import {
  DuplicateDecisionEngine,
  type DuplicateDetectionResult,
} from '../../../src/services/contact/DuplicateDecisionEngine';
import type { WorkflowOptions } from '../../../src/services/contact/StreamlinedContactWorkflow';

describe('DuplicateDecisionEngine', () => {
  describe('decideDuplicateAction', () => {
    it('should return proceed when no duplicates found', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
      };

      const options: WorkflowOptions = {};

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('proceed');
    });

    it('should return proceed when duplicates array is empty', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [],
      };

      const options: WorkflowOptions = {};

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('proceed');
    });

    it('should return merge when confidence is above auto-merge threshold', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 99,
        possibleDuplicates: [
          { id: '1', confidence: 99, name: 'John Doe' },
          { id: '2', confidence: 92, name: 'John D' },
        ],
      };

      const options: WorkflowOptions = {};

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('merge');
    });

    it('should return proceed when confidence is below duplicate threshold', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 70,
        possibleDuplicates: [{ id: '1', confidence: 70, name: 'John Doe' }],
      };

      const options: WorkflowOptions = {};

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('proceed');
    });

    it('should return confirm when confidence is above threshold but below auto-merge', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 88,
        possibleDuplicates: [{ id: '1', confidence: 88, name: 'John Doe' }],
      };

      const options: WorkflowOptions = {
        backgroundMode: false,
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('confirm');
    });

    it('should return proceed in background mode even with high confidence', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 88,
        possibleDuplicates: [{ id: '1', confidence: 88, name: 'John Doe' }],
      };

      const options: WorkflowOptions = {
        backgroundMode: true,
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('proceed');
    });

    it('should use maximum confidence from multiple duplicates', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 85,
        possibleDuplicates: [
          { id: '1', confidence: 75, name: 'John Doe' },
          { id: '2', confidence: 92, name: 'John D' }, // This should be used
          { id: '3', confidence: 80, name: 'J. Doe' },
        ],
      };

      const options: WorkflowOptions = {
        backgroundMode: false,
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('confirm'); // 92 is above 85 threshold but below 95 auto-merge
    });

    it('should handle duplicates without confidence scores', () => {
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 85,
        possibleDuplicates: [
          { id: '1', name: 'John Doe' }, // No confidence property
          { id: '2', confidence: null, name: 'John D' }, // Null confidence
        ],
      };

      const options: WorkflowOptions = {};

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        options
      );
      expect(action).toBe('proceed'); // Should default confidence to 0
    });
  });

  describe('formatDuplicatesForUI', () => {
    it('should format duplicates with proper field mapping', () => {
      const duplicates = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          confidence: 92,
          email: 'john@example.com',
          phone: '+1234567890',
          company: 'Acme Corp',
          job_title: 'Developer',
        },
        {
          contact_id: 'contact-2', // Different ID field
          firstName: 'Jane', // Different name fields
          lastName: 'Smith',
          confidence: 88,
          emails: [{ value: 'jane@example.com' }],
          phones: [{ value: '+0987654321' }],
          company: 'Tech Inc',
          jobTitle: 'Designer', // Different job title field
        },
      ];

      const formatted =
        DuplicateDecisionEngine.formatDuplicatesForUI(duplicates);

      expect(formatted).toHaveLength(2);

      // First duplicate
      expect(formatted[0]).toMatchObject({
        id: 'contact-1',
        name: 'John Doe',
        confidence: 92,
        email: 'john@example.com',
        phone: '+1234567890',
        company: 'Acme Corp',
        jobTitle: 'Developer',
      });

      // Second duplicate
      expect(formatted[1]).toMatchObject({
        id: 'contact-2',
        name: 'Jane Smith',
        confidence: 88,
        email: 'jane@example.com',
        phone: '+0987654321',
        company: 'Tech Inc',
        jobTitle: 'Designer',
      });
    });

    it('should handle missing fields gracefully', () => {
      const duplicates = [
        {
          id: 'contact-1',
          confidence: 85,
          // Missing names, email, phone, etc.
        },
      ];

      const formatted =
        DuplicateDecisionEngine.formatDuplicatesForUI(duplicates);

      expect(formatted[0]).toMatchObject({
        id: 'contact-1',
        name: '', // Should be empty string when names are missing
        confidence: 85,
        email: '',
        phone: '',
        company: '',
        jobTitle: '',
      });
    });

    it('should default confidence to 85 when missing', () => {
      const duplicates = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          // No confidence
        },
      ];

      const formatted =
        DuplicateDecisionEngine.formatDuplicatesForUI(duplicates);

      expect(formatted[0].confidence).toBe(85);
    });

    it('should preserve all original duplicate data', () => {
      const duplicates = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          confidence: 90,
          customField: 'custom value',
          metadata: { source: 'import' },
        },
      ];

      const formatted =
        DuplicateDecisionEngine.formatDuplicatesForUI(duplicates);

      expect(formatted[0]).toMatchObject({
        id: 'contact-1',
        name: 'John Doe',
        confidence: 90,
        customField: 'custom value',
        metadata: { source: 'import' },
      });
    });
  });

  describe('getThresholds', () => {
    it('should return correct threshold values', () => {
      const thresholds = DuplicateDecisionEngine.getThresholds();

      expect(thresholds).toEqual({
        duplicateThreshold: 85,
        autoMergeThreshold: 98,
      });
    });
  });

  describe('threshold edge cases', () => {
    it('should handle exact threshold boundaries correctly', () => {
      // Exactly at duplicate threshold (85)
      const duplicateResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 85,
        possibleDuplicates: [{ id: '1', confidence: 85, name: 'John Doe' }],
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        { backgroundMode: false }
      );
      expect(action).toBe('confirm'); // 85 is >= 85, so should confirm

      // Exactly at auto-merge threshold (98)
      const autoMergeResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 98,
        possibleDuplicates: [{ id: '1', confidence: 98, name: 'John Doe' }],
      };

      const mergeAction = DuplicateDecisionEngine.decideDuplicateAction(
        autoMergeResult,
        {}
      );
      expect(mergeAction).toBe('merge'); // 98 is >= 98, so should auto-merge
    });

    it('should handle just below thresholds correctly', () => {
      // Just below duplicate threshold
      const belowThresholdResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 84.9,
        possibleDuplicates: [{ id: '1', confidence: 84.9, name: 'John Doe' }],
      };

      const proceedAction = DuplicateDecisionEngine.decideDuplicateAction(
        belowThresholdResult,
        {}
      );
      expect(proceedAction).toBe('proceed');

      // Just below auto-merge threshold
      const belowAutoMergeResult: DuplicateDetectionResult = {
        hasDuplicates: true,
        confidence: 94.9,
        possibleDuplicates: [{ id: '1', confidence: 94.9, name: 'John Doe' }],
      };

      const confirmAction = DuplicateDecisionEngine.decideDuplicateAction(
        belowAutoMergeResult,
        { backgroundMode: false }
      );
      expect(confirmAction).toBe('confirm');
    });
  });
});
