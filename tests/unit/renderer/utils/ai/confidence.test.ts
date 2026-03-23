import { describe, it, expect } from 'vitest';
import {
  confidenceToLevel,
  confidenceToPercentage,
  confidenceToLabel,
  getConfidenceAriaLabel,
  requiresReview,
  getReviewReason,
} from '../../../../../src/renderer/src/utils/ai/confidence';
import type { ConfidenceThresholds } from '../../../../../src/renderer/src/types/ai-confidence';

describe('confidence utilities', () => {
  describe('confidenceToLevel', () => {
    it('should return "high" for scores >= 0.8', () => {
      expect(confidenceToLevel(0.8)).toBe('high');
      expect(confidenceToLevel(0.9)).toBe('high');
      expect(confidenceToLevel(1.0)).toBe('high');
    });

    it('should return "medium" for scores >= 0.6 and < 0.8', () => {
      expect(confidenceToLevel(0.6)).toBe('medium');
      expect(confidenceToLevel(0.7)).toBe('medium');
      expect(confidenceToLevel(0.79)).toBe('medium');
    });

    it('should return "low" for scores < 0.6', () => {
      expect(confidenceToLevel(0.0)).toBe('low');
      expect(confidenceToLevel(0.3)).toBe('low');
      expect(confidenceToLevel(0.59)).toBe('low');
    });

    it('should respect custom thresholds', () => {
      const customThresholds: ConfidenceThresholds = {
        high: 0.9,
        medium: 0.7,
        low: 0.0,
      };

      expect(confidenceToLevel(0.85, customThresholds)).toBe('medium');
      expect(confidenceToLevel(0.9, customThresholds)).toBe('high');
      expect(confidenceToLevel(0.65, customThresholds)).toBe('low');
    });
  });

  describe('confidenceToPercentage', () => {
    it('should convert score to percentage string', () => {
      expect(confidenceToPercentage(0)).toBe('0%');
      expect(confidenceToPercentage(0.5)).toBe('50%');
      expect(confidenceToPercentage(1)).toBe('100%');
    });

    it('should round to nearest integer', () => {
      expect(confidenceToPercentage(0.456)).toBe('46%');
      expect(confidenceToPercentage(0.444)).toBe('44%');
      expect(confidenceToPercentage(0.995)).toBe('100%');
    });
  });

  describe('confidenceToLabel', () => {
    it('should return capitalized label for each level', () => {
      expect(confidenceToLabel('high')).toBe('High');
      expect(confidenceToLabel('medium')).toBe('Medium');
      expect(confidenceToLabel('low')).toBe('Low');
    });
  });

  describe('getConfidenceAriaLabel', () => {
    it('should return accessible description', () => {
      expect(getConfidenceAriaLabel(0.85)).toBe(
        'Confidence: 85% (high confidence)'
      );
      expect(getConfidenceAriaLabel(0.65)).toBe(
        'Confidence: 65% (medium confidence)'
      );
      expect(getConfidenceAriaLabel(0.45)).toBe(
        'Confidence: 45% (low confidence)'
      );
    });
  });

  describe('requiresReview', () => {
    it('should return true for scores below medium threshold', () => {
      expect(requiresReview(0.0)).toBe(true);
      expect(requiresReview(0.5)).toBe(true);
      expect(requiresReview(0.59)).toBe(true);
    });

    it('should return false for scores at or above medium threshold', () => {
      expect(requiresReview(0.6)).toBe(false);
      expect(requiresReview(0.8)).toBe(false);
      expect(requiresReview(1.0)).toBe(false);
    });

    it('should respect custom thresholds', () => {
      const customThresholds: ConfidenceThresholds = {
        high: 0.9,
        medium: 0.7,
        low: 0.0,
      };

      expect(requiresReview(0.65, customThresholds)).toBe(true);
      expect(requiresReview(0.7, customThresholds)).toBe(false);
    });
  });

  describe('getReviewReason', () => {
    it('should return reason for low confidence', () => {
      expect(getReviewReason('low')).toBe(
        'Review recommended - AI confidence is low for this suggestion'
      );
    });

    it('should return null for medium and high confidence', () => {
      expect(getReviewReason('medium')).toBe(null);
      expect(getReviewReason('high')).toBe(null);
    });
  });
});
