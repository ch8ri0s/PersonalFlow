import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { usePreSaveDuplicateCheck } from '../../../src/renderer/src/hooks/domain/usePreSaveDuplicateCheck';
import type { ContactFormData } from '../../../src/types/contactModal';
import type { UnifiedContactFormData } from '../../../src/renderer/src/types/UnifiedContactModal';

// Mock the duplicateDetection module
vi.mock('../../../src/renderer/src/utils/duplicateDetection', () => {
  return {
    checkForDuplicates: vi.fn(),
    DuplicateChecker: class MockDuplicateChecker {
      cancel = vi.fn();
      constructor(_debounceMs?: number) {}
    },
  };
});

// Mock the logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Import the mocked function for test control
import { checkForDuplicates } from '../../../src/renderer/src/utils/duplicateDetection';

const mockCheckForDuplicates = checkForDuplicates as ReturnType<typeof vi.fn>;

describe('usePreSaveDuplicateCheck', () => {
  // Sample form data
  const sampleContactFormData: ContactFormData = {
    firstName: 'John',
    lastName: 'Doe',
    emails: [{ id: 'e1', value: 'john@example.com', isPrimary: true }],
    phones: [{ id: 'p1', value: '555-1234', isPrimary: true }],
    company: 'Acme Corp',
    jobTitle: 'Engineer',
    linkedinUrl: '',
    notes: '',
    meetingIds: [],
  };

  const sampleUnifiedFormData: UnifiedContactFormData = {
    firstName: 'Jane',
    lastName: 'Smith',
    emails: [{ id: 'e2', value: 'jane@example.com', isPrimary: true }],
    phones: [{ id: 'p2', value: '555-5678', isPrimary: true }],
    addresses: [],
    meetingIds: [],
    company: 'Tech Inc',
    jobTitle: 'Manager',
    linkedinUrl: '',
    notes: '',
    skipDuplicateCheck: false,
  };

  // Sample duplicate check result from the utility
  const sampleDuplicateResult = {
    hasDuplicates: true,
    confidence: 85,
    possibleDuplicates: [
      {
        id: 'contact-1',
        name: 'John Doe',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '555-0001',
        company: 'Acme',
        confidence: 85,
        matchingFields: ['email', 'name'],
      },
    ],
    reasoning: 'Email domain and name similarity detected',
  };

  const noDuplicatesResult = {
    hasDuplicates: false,
    confidence: 0,
    possibleDuplicates: [],
    reasoning: 'No duplicates found',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('initialization', () => {
    it('should return initial state with null result, not checking, no error', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      expect(result.current.duplicateResult).toBeNull();
      expect(result.current.isChecking).toBe(false);
      expect(result.current.error).toBeNull();
      expect(typeof result.current.checkDuplicates).toBe('function');
      expect(typeof result.current.clearResult).toBe('function');
      expect(typeof result.current.hasCheckableData).toBe('function');
    });

    it('should not call checkForDuplicates on mount', () => {
      renderHook(() => usePreSaveDuplicateCheck());

      expect(mockCheckForDuplicates).not.toHaveBeenCalled();
    });

    it('should return stable function references', () => {
      const { result, rerender } = renderHook(() => usePreSaveDuplicateCheck());

      const checkDuplicatesRef = result.current.checkDuplicates;
      const clearResultRef = result.current.clearResult;
      const hasCheckableDataRef = result.current.hasCheckableData;

      rerender();

      expect(result.current.checkDuplicates).toBe(checkDuplicatesRef);
      expect(result.current.clearResult).toBe(clearResultRef);
      expect(result.current.hasCheckableData).toBe(hasCheckableDataRef);
    });
  });

  describe('hasCheckableData', () => {
    it('should return true when form has firstName', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      const hasData = result.current.hasCheckableData({
        firstName: 'John',
        lastName: '',
        emails: [],
        phones: [],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        meetingIds: [],
      });

      expect(hasData).toBe(true);
    });

    it('should return true when form has lastName', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      const hasData = result.current.hasCheckableData({
        firstName: '',
        lastName: 'Doe',
        emails: [],
        phones: [],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        meetingIds: [],
      });

      expect(hasData).toBe(true);
    });

    it('should return true when form has email', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      const hasData = result.current.hasCheckableData({
        firstName: '',
        lastName: '',
        emails: [{ id: 'e1', value: 'test@example.com', isPrimary: true }],
        phones: [],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        meetingIds: [],
      });

      expect(hasData).toBe(true);
    });

    it('should return true when form has phone', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      const hasData = result.current.hasCheckableData({
        firstName: '',
        lastName: '',
        emails: [],
        phones: [{ id: 'p1', value: '555-1234', isPrimary: true }],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        meetingIds: [],
      });

      expect(hasData).toBe(true);
    });

    it('should return false when form is empty', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      const hasData = result.current.hasCheckableData({
        firstName: '',
        lastName: '',
        emails: [],
        phones: [],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        meetingIds: [],
      });

      expect(hasData).toBe(false);
    });

    it('should return false when form has only whitespace', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      const hasData = result.current.hasCheckableData({
        firstName: '   ',
        lastName: '   ',
        emails: [{ id: 'e1', value: '   ', isPrimary: true }],
        phones: [{ id: 'p1', value: '   ', isPrimary: true }],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        meetingIds: [],
      });

      expect(hasData).toBe(false);
    });

    it('should handle UnifiedContactFormData', () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      const hasData = result.current.hasCheckableData(sampleUnifiedFormData);

      expect(hasData).toBe(true);
    });
  });

  describe('checkDuplicates', () => {
    it('should set isChecking to true when checking', async () => {
      let resolvePromise: (value: typeof noDuplicatesResult) => void;
      mockCheckForDuplicates.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePromise = resolve;
          })
      );

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      act(() => {
        result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.isChecking).toBe(true);

      await act(async () => {
        resolvePromise!(noDuplicatesResult);
      });

      expect(result.current.isChecking).toBe(false);
    });

    it('should return null when no duplicates found', async () => {
      mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      let checkResult: any;
      await act(async () => {
        checkResult = await result.current.checkDuplicates(
          sampleContactFormData
        );
      });

      expect(checkResult).toBeNull();
      expect(result.current.duplicateResult).toBeNull();
    });

    it('should return converted result when duplicates found above threshold', async () => {
      mockCheckForDuplicates.mockResolvedValue(sampleDuplicateResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      let checkResult: any;
      await act(async () => {
        checkResult = await result.current.checkDuplicates(
          sampleContactFormData
        );
      });

      expect(checkResult).not.toBeNull();
      expect(checkResult.isDuplicate).toBe(true);
      expect(checkResult.confidence).toBe(0.85); // Converted from percentage to decimal
      expect(checkResult.matches).toHaveLength(1);
      expect(checkResult.matches[0].id).toBe('contact-1');
      expect(checkResult.matches[0].firstName).toBe('John');
      expect(checkResult.matches[0].lastName).toBe('Doe');
      expect(checkResult.matches[0].matchType).toBe('similar'); // 85% = similar
      expect(checkResult.matches[0].matchReasons).toEqual(['email', 'name']);
      expect(checkResult.matches[0].confidence).toBe(0.85);
    });

    it('should set duplicateResult state when duplicates found', async () => {
      mockCheckForDuplicates.mockResolvedValue(sampleDuplicateResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult).not.toBeNull();
      expect(result.current.duplicateResult?.isDuplicate).toBe(true);
    });

    it('should return null when duplicates found but below threshold', async () => {
      const lowConfidenceResult = {
        ...sampleDuplicateResult,
        confidence: 40,
        possibleDuplicates: [
          {
            ...sampleDuplicateResult.possibleDuplicates[0],
            confidence: 40,
          },
        ],
      };
      mockCheckForDuplicates.mockResolvedValue(lowConfidenceResult);

      const { result } = renderHook(() =>
        usePreSaveDuplicateCheck({ warningThreshold: 0.5 })
      );

      let checkResult: any;
      await act(async () => {
        checkResult = await result.current.checkDuplicates(
          sampleContactFormData
        );
      });

      expect(checkResult).toBeNull();
      expect(result.current.duplicateResult).toBeNull();
    });

    it('should return null when disabled', async () => {
      mockCheckForDuplicates.mockResolvedValue(sampleDuplicateResult);

      const { result } = renderHook(() =>
        usePreSaveDuplicateCheck({ enabled: false })
      );

      let checkResult: any;
      await act(async () => {
        checkResult = await result.current.checkDuplicates(
          sampleContactFormData
        );
      });

      expect(checkResult).toBeNull();
      expect(mockCheckForDuplicates).not.toHaveBeenCalled();
    });

    it('should return null when form has no checkable data', async () => {
      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      let checkResult: any;
      await act(async () => {
        checkResult = await result.current.checkDuplicates({
          firstName: '',
          lastName: '',
          emails: [],
          phones: [],
          company: '',
          jobTitle: '',
          linkedinUrl: '',
          notes: '',
          meetingIds: [],
        });
      });

      expect(checkResult).toBeNull();
      expect(mockCheckForDuplicates).not.toHaveBeenCalled();
    });

    it('should handle ContactFormData correctly', async () => {
      mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(mockCheckForDuplicates).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'John',
          lastName: 'Doe',
          emails: expect.any(Array),
          phones: expect.any(Array),
          addresses: [],
        })
      );
    });

    it('should handle UnifiedContactFormData correctly', async () => {
      mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleUnifiedFormData);
      });

      expect(mockCheckForDuplicates).toHaveBeenCalledWith(
        sampleUnifiedFormData
      );
    });

    it('should clear previous error on new check', async () => {
      mockCheckForDuplicates
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce(noDuplicatesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      // First call fails
      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.error).not.toBeNull();

      // Second call succeeds
      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe('confidence conversion and match types', () => {
    it('should convert exact match (>=90%)', async () => {
      const exactMatchResult = {
        hasDuplicates: true,
        confidence: 95,
        possibleDuplicates: [
          {
            id: 'contact-1',
            name: 'John Doe',
            confidence: 95,
            matchingFields: ['email'],
          },
        ],
        reasoning: 'Exact email match',
      };
      mockCheckForDuplicates.mockResolvedValue(exactMatchResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].matchType).toBe(
        'exact'
      );
      expect(result.current.duplicateResult?.matches[0].confidence).toBe(0.95);
    });

    it('should convert similar match (70-89%)', async () => {
      const similarMatchResult = {
        hasDuplicates: true,
        confidence: 75,
        possibleDuplicates: [
          {
            id: 'contact-1',
            name: 'John Doe',
            confidence: 75,
            matchingFields: ['name'],
          },
        ],
        reasoning: 'Name similarity detected',
      };
      mockCheckForDuplicates.mockResolvedValue(similarMatchResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].matchType).toBe(
        'similar'
      );
      expect(result.current.duplicateResult?.matches[0].confidence).toBe(0.75);
    });

    it('should convert possible match (<70%)', async () => {
      const possibleMatchResult = {
        hasDuplicates: true,
        confidence: 55,
        possibleDuplicates: [
          {
            id: 'contact-1',
            name: 'John Doe',
            confidence: 55,
            matchingFields: ['company'],
          },
        ],
        reasoning: 'Company match',
      };
      mockCheckForDuplicates.mockResolvedValue(possibleMatchResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].matchType).toBe(
        'possible'
      );
      expect(result.current.duplicateResult?.matches[0].confidence).toBe(0.55);
    });
  });

  describe('suggested action', () => {
    it('should suggest merge for high confidence (>=90%)', async () => {
      const highConfidenceResult = {
        hasDuplicates: true,
        confidence: 95,
        possibleDuplicates: [
          { id: 'c1', name: 'John', confidence: 95, matchingFields: [] },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(highConfidenceResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.suggestedAction).toBe('merge');
    });

    it('should suggest merge for medium confidence (50-89%)', async () => {
      const mediumConfidenceResult = {
        hasDuplicates: true,
        confidence: 70,
        possibleDuplicates: [
          { id: 'c1', name: 'John', confidence: 70, matchingFields: [] },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(mediumConfidenceResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.suggestedAction).toBe('merge');
    });

    it('should suggest create_new for low confidence (<50%)', async () => {
      const lowConfidenceResult = {
        hasDuplicates: true,
        confidence: 45,
        possibleDuplicates: [
          { id: 'c1', name: 'John', confidence: 45, matchingFields: [] },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(lowConfidenceResult);

      // Use lower threshold to allow result through
      const { result } = renderHook(() =>
        usePreSaveDuplicateCheck({ warningThreshold: 0.4 })
      );

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.suggestedAction).toBe(
        'create_new'
      );
    });
  });

  describe('error handling', () => {
    it('should set error on failed check', async () => {
      const testError = new Error('Network error');
      mockCheckForDuplicates.mockRejectedValue(testError);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.error).toBe('Network error');
      expect(result.current.isChecking).toBe(false);
      expect(result.current.duplicateResult).toBeNull();
    });

    it('should handle non-Error rejection', async () => {
      mockCheckForDuplicates.mockRejectedValue('String error');

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.error).toBe('Unknown error during duplicate check');
    });

    it('should return null on error (not blocking contact creation)', async () => {
      mockCheckForDuplicates.mockRejectedValue(new Error('API error'));

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      let checkResult: any;
      await act(async () => {
        checkResult = await result.current.checkDuplicates(
          sampleContactFormData
        );
      });

      expect(checkResult).toBeNull();
    });
  });

  describe('clearResult', () => {
    it('should clear duplicateResult', async () => {
      mockCheckForDuplicates.mockResolvedValue(sampleDuplicateResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult).not.toBeNull();

      act(() => {
        result.current.clearResult();
      });

      expect(result.current.duplicateResult).toBeNull();
    });

    it('should clear error', async () => {
      mockCheckForDuplicates.mockRejectedValue(new Error('Test error'));

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.error).not.toBeNull();

      act(() => {
        result.current.clearResult();
      });

      expect(result.current.error).toBeNull();
    });

    it('should allow new check after clear', async () => {
      mockCheckForDuplicates.mockResolvedValue(sampleDuplicateResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      act(() => {
        result.current.clearResult();
      });

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult).not.toBeNull();
      expect(mockCheckForDuplicates).toHaveBeenCalledTimes(2);
    });
  });

  describe('options', () => {
    it('should use default warningThreshold of 0.5', async () => {
      const borderlineResult = {
        hasDuplicates: true,
        confidence: 49, // Just below 50%
        possibleDuplicates: [
          { id: 'c1', name: 'John', confidence: 49, matchingFields: [] },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(borderlineResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      // Should be filtered out because 49% < 50% threshold
      expect(result.current.duplicateResult).toBeNull();
    });

    it('should respect custom warningThreshold', async () => {
      const lowConfidenceResult = {
        hasDuplicates: true,
        confidence: 35,
        possibleDuplicates: [
          { id: 'c1', name: 'John', confidence: 35, matchingFields: [] },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(lowConfidenceResult);

      const { result } = renderHook(() =>
        usePreSaveDuplicateCheck({ warningThreshold: 0.3 })
      );

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      // 35% is above 30% threshold
      expect(result.current.duplicateResult).not.toBeNull();
    });

    it('should respect enabled option', async () => {
      mockCheckForDuplicates.mockResolvedValue(sampleDuplicateResult);

      const { result, rerender } = renderHook(
        ({ enabled }) => usePreSaveDuplicateCheck({ enabled }),
        { initialProps: { enabled: false } }
      );

      // When disabled
      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(mockCheckForDuplicates).not.toHaveBeenCalled();

      // Enable and check again
      rerender({ enabled: true });

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(mockCheckForDuplicates).toHaveBeenCalledTimes(1);
    });
  });

  describe('name extraction from DuplicateContact', () => {
    it('should use firstName and lastName when available', async () => {
      const resultWithNames = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          {
            id: 'c1',
            name: 'J D',
            firstName: 'John',
            lastName: 'Doe',
            confidence: 90,
            matchingFields: [],
          },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(resultWithNames);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].firstName).toBe('John');
      expect(result.current.duplicateResult?.matches[0].lastName).toBe('Doe');
    });

    it('should extract names from name field when first/last not available', async () => {
      const resultWithFullName = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          {
            id: 'c1',
            name: 'John Michael Doe',
            confidence: 90,
            matchingFields: [],
          },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(resultWithFullName);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].firstName).toBe('John');
      expect(result.current.duplicateResult?.matches[0].lastName).toBe(
        'Michael Doe'
      );
    });

    it('should handle missing name gracefully', async () => {
      const resultWithNoName = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          {
            id: 'c1',
            confidence: 90,
            matchingFields: [],
          },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(resultWithNoName);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].firstName).toBe('');
      expect(result.current.duplicateResult?.matches[0].lastName).toBe('');
    });
  });

  describe('contact field extraction', () => {
    it('should extract email from email field', async () => {
      const resultWithEmail = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          {
            id: 'c1',
            name: 'John',
            email: 'john@example.com',
            confidence: 90,
            matchingFields: [],
          },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(resultWithEmail);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].email).toBe(
        'john@example.com'
      );
    });

    it('should extract phone from phone field', async () => {
      const resultWithPhone = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          {
            id: 'c1',
            name: 'John',
            phone: '555-1234',
            confidence: 90,
            matchingFields: [],
          },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(resultWithPhone);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].phone).toBe('555-1234');
    });

    it('should extract company', async () => {
      const resultWithCompany = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          {
            id: 'c1',
            name: 'John',
            company: 'Acme Corp',
            confidence: 90,
            matchingFields: [],
          },
        ],
        reasoning: '',
      };
      mockCheckForDuplicates.mockResolvedValue(resultWithCompany);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches[0].company).toBe(
        'Acme Corp'
      );
    });
  });

  describe('form data normalization', () => {
    it('should add addresses array to ContactFormData', async () => {
      mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(mockCheckForDuplicates).toHaveBeenCalledWith(
        expect.objectContaining({
          addresses: [],
        })
      );
    });

    it('should convert email format correctly', async () => {
      mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      const callArg = mockCheckForDuplicates.mock.calls[0][0];
      expect(callArg.emails[0]).toEqual({
        id: 'e1',
        value: 'john@example.com',
        isPrimary: true,
      });
    });

    it('should convert phone format correctly', async () => {
      mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      const callArg = mockCheckForDuplicates.mock.calls[0][0];
      expect(callArg.phones[0]).toEqual({
        id: 'p1',
        value: '555-1234',
        isPrimary: true,
      });
    });

    it('should handle missing ids in email/phone', async () => {
      mockCheckForDuplicates.mockResolvedValue(noDuplicatesResult);

      const formDataWithoutIds: ContactFormData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [{ value: '555-1234', isPrimary: true }],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
        meetingIds: [],
      };

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(formDataWithoutIds);
      });

      const callArg = mockCheckForDuplicates.mock.calls[0][0];
      expect(callArg.emails[0].id).toBe('email-0');
      expect(callArg.phones[0].id).toBe('phone-0');
    });
  });

  describe('multiple matches', () => {
    it('should handle multiple duplicate matches', async () => {
      const multipleMatchesResult = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          {
            id: 'c1',
            name: 'John Doe',
            email: 'john1@example.com',
            confidence: 95,
            matchingFields: ['email'],
          },
          {
            id: 'c2',
            name: 'Johnny Doe',
            email: 'john2@example.com',
            confidence: 80,
            matchingFields: ['name'],
          },
          {
            id: 'c3',
            name: 'Jon Doe',
            phone: '555-1234',
            confidence: 70,
            matchingFields: ['phone'],
          },
        ],
        reasoning: 'Multiple matches found',
      };
      mockCheckForDuplicates.mockResolvedValue(multipleMatchesResult);

      const { result } = renderHook(() => usePreSaveDuplicateCheck());

      await act(async () => {
        await result.current.checkDuplicates(sampleContactFormData);
      });

      expect(result.current.duplicateResult?.matches).toHaveLength(3);
      expect(result.current.duplicateResult?.matches[0].matchType).toBe(
        'exact'
      );
      expect(result.current.duplicateResult?.matches[1].matchType).toBe(
        'similar'
      );
      expect(result.current.duplicateResult?.matches[2].matchType).toBe(
        'similar'
      );
    });
  });

  describe('cleanup', () => {
    // vi.doMock after renderHook does not rewire the hook's imports, and the
    // hook only instantiates DuplicateChecker on check() — not on mount. A
    // meaningful assertion here needs top-level mock + triggering a check
    // before unmount. Marked todo rather than asserting nothing.
    it.todo(
      'should cancel checker on unmount (needs top-level mock + triggered check)'
    );
  });
});
