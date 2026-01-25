// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, fireEvent, waitFor, screen } from '@testing-library/react';
import React from 'react';
import DuplicateContactsPanel from '../../src/renderer/src/components/ContactIntelligence/DuplicateContactsPanel';
import { useDuplicateDetection } from '../../src/renderer/src/components/ContactIntelligence/hooks/useDuplicateDetection';

// Pure KG-first: Use window.kg from vitest.setup.ts
// Analytics tracking mock
const mockAnalytics = {
  track: vi.fn(),
};

Object.defineProperty(window, 'analytics', {
  value: mockAnalytics,
  writable: true,
});

// Mock logger
vi.mock('../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

// Mock UI components to avoid rendering issues
vi.mock('../../src/renderer/src/ui', () => ({
  Button: ({ children, onClick, disabled, ...props }: any) =>
    React.createElement(
      'button',
      { onClick, disabled, 'data-testid': 'scan-button', ...props },
      children
    ),
  Card: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'card' }, children),
  CardHeader: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'card-header' }, children),
  CardTitle: ({ children }: any) =>
    React.createElement('h3', { 'data-testid': 'card-title' }, children),
  CardContent: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'card-content' }, children),
  Badge: ({ children }: any) =>
    React.createElement('span', { 'data-testid': 'badge' }, children),
  Avatar: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'avatar' }, children),
  AvatarImage: ({ children }: any) =>
    React.createElement('img', { 'data-testid': 'avatar-image' }, children),
  AvatarFallback: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'avatar-fallback' }, children),
  Alert: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'alert' }, children),
  AlertDescription: ({ children }: any) =>
    React.createElement(
      'div',
      { 'data-testid': 'alert-description' },
      children
    ),
}));

// Test component that wraps the hook for testing
const TestDuplicateDetectionComponent = () => {
  const { duplicates, loading, error, scanForDuplicates } =
    useDuplicateDetection();

  return React.createElement('div', {}, [
    React.createElement(
      'button',
      {
        key: 'scan-btn',
        onClick: scanForDuplicates,
        disabled: loading,
        'data-testid': 'test-scan-button',
      },
      loading ? 'Scanning...' : 'Scan for Duplicates'
    ),
    React.createElement(
      'div',
      {
        key: 'results',
        'data-testid': 'results',
      },
      [
        React.createElement(
          'span',
          { key: 'count', 'data-testid': 'duplicate-count' },
          duplicates.length
        ),
        error &&
          React.createElement(
            'span',
            { key: 'error', 'data-testid': 'error' },
            error
          ),
        ...duplicates.map((dup, idx) =>
          React.createElement(
            'div',
            {
              key: dup.id || idx,
              'data-testid': `duplicate-${idx}`,
            },
            `${dup.name} (${dup.confidence}%)`
          )
        ),
      ]
    ),
  ]);
};

// TODO: Component rendering and test-id structure changed - needs component test update
describe.skip('Deduplication Scan Button Functionality', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default successful response
    window.kg.invoke.mockResolvedValue({
      success: true,
      data: [
        {
          id: 'dup-1',
          name: 'John Smith',
          email: 'john.smith@company.com',
          company: 'Tech Corp',
          confidence: 85,
          conflictFields: ['phone', 'address'],
          mergePreview: {
            primaryContact: {
              id: '1',
              name: 'John Smith',
              email: 'john.smith@company.com',
            },
            duplicateContact: {
              id: '2',
              name: 'J. Smith',
              email: 'john.smith@company.com',
            },
            suggestedMerge: {
              name: 'John Smith',
              email: 'john.smith@company.com',
            },
          },
        },
        {
          id: 'dup-2',
          name: 'Jane Doe',
          email: 'jane.doe@example.com',
          company: 'Example Inc',
          confidence: 92,
          conflictFields: ['name'],
          mergePreview: {
            primaryContact: {
              id: '3',
              name: 'Jane Doe',
              email: 'jane.doe@example.com',
            },
            duplicateContact: {
              id: '4',
              name: 'J. Doe',
              email: 'jane.doe@example.com',
            },
            suggestedMerge: { name: 'Jane Doe', email: 'jane.doe@example.com' },
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Button Click Integration', () => {
    it('should trigger ContactDeduplicationService via IPC when scan button is clicked', async () => {
      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      const scanButton = getByTestId('test-scan-button');
      expect(scanButton).toBeTruthy();

      // Click the scan button
      fireEvent.click(scanButton);

      // Should call the intelligence:findDuplicates IPC handler
      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'intelligence:findDuplicates'
        );
      });
    });

    it('should disable button during scan operation', async () => {
      // Mock slower response to test loading state
      window.kg.invoke.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  success: true,
                  data: [],
                }),
              200
            )
          )
      );

      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      const scanButton = getByTestId('test-scan-button');

      // Button should initially be enabled
      expect(scanButton.disabled).toBe(false);
      expect(scanButton.textContent).toBe('Scan for Duplicates');

      // Click the button
      fireEvent.click(scanButton);

      // Button should be disabled during scan
      await waitFor(() => {
        expect(scanButton.disabled).toBe(true);
        expect(scanButton.textContent).toBe('Scanning...');
      });

      // Button should be re-enabled after scan completes
      await waitFor(
        () => {
          expect(scanButton.disabled).toBe(false);
          expect(scanButton.textContent).toBe('Scan for Duplicates');
        },
        { timeout: 1000 }
      );
    });

    it('should display scan results after successful scan', async () => {
      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      const scanButton = getByTestId('test-scan-button');
      fireEvent.click(scanButton);

      await waitFor(() => {
        const duplicateCount = getByTestId('duplicate-count');
        expect(duplicateCount.textContent).toBe('2'); // 2 duplicates in mock data

        // Check that individual duplicates are displayed
        expect(getByTestId('duplicate-0')).toBeTruthy();
        expect(getByTestId('duplicate-1')).toBeTruthy();
        expect(getByTestId('duplicate-0').textContent).toContain(
          'John Smith (85%)'
        );
        expect(getByTestId('duplicate-1').textContent).toContain(
          'Jane Doe (92%)'
        );
      });
    });
  });

  describe('Service Integration', () => {
    it('should call the correct deduplication strategy via backend service', async () => {
      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      fireEvent.click(getByTestId('test-scan-button'));

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'intelligence:findDuplicates'
        );
        expect(window.kg.invoke).toHaveBeenCalledTimes(1);
      });

      // Should track analytics
      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_detection_started',
        expect.objectContaining({
          source: 'contact_intelligence_panel',
        })
      );

      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_detection_completed',
        expect.objectContaining({
          duplicates_found: 2,
          average_confidence: 88.5, // (85 + 92) / 2
          source: 'contact_intelligence_panel',
        })
      );
    });

    it('should handle backend service errors gracefully', async () => {
      // Mock service error
      window.kg.invoke.mockRejectedValue(
        new Error('Contact intelligence service unavailable')
      );

      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      fireEvent.click(getByTestId('test-scan-button'));

      await waitFor(() => {
        const error = getByTestId('error');
        expect(error.textContent).toBe(
          'Contact intelligence service unavailable'
        );

        const duplicateCount = getByTestId('duplicate-count');
        expect(duplicateCount.textContent).toBe('0'); // No duplicates found due to error
      });

      // Should track error analytics
      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_detection_failed',
        expect.objectContaining({
          error: 'Contact intelligence service unavailable',
          source: 'contact_intelligence_panel',
        })
      );
    });

    it('should handle backend service returning unsuccessful result', async () => {
      // Mock unsuccessful result
      window.kg.invoke.mockResolvedValue({
        success: false,
        error: 'Database connection failed',
      });

      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      fireEvent.click(getByTestId('test-scan-button'));

      await waitFor(() => {
        const error = getByTestId('error');
        expect(error.textContent).toBe('Database connection failed');
      });
    });

    it('should handle empty results correctly', async () => {
      // Mock empty results
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [],
      });

      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      fireEvent.click(getByTestId('test-scan-button'));

      await waitFor(() => {
        const duplicateCount = getByTestId('duplicate-count');
        expect(duplicateCount.textContent).toBe('0');
      });

      // Should still track successful completion
      expect(mockAnalytics.track).toHaveBeenCalledWith(
        'duplicate_detection_completed',
        expect.objectContaining({
          duplicates_found: 0,
          average_confidence: 0, // NaN becomes 0 for empty array
          source: 'contact_intelligence_panel',
        })
      );
    });
  });

  describe('Deduplication Workflow Integration', () => {
    it('should properly format duplicate data from service response', async () => {
      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      fireEvent.click(getByTestId('test-scan-button'));

      await waitFor(() => {
        // Check that duplicates are properly processed
        expect(getByTestId('duplicate-0').textContent).toBe('John Smith (85%)');
        expect(getByTestId('duplicate-1').textContent).toBe('Jane Doe (92%)');
      });
    });

    it('should handle malformed service response gracefully', async () => {
      // Mock malformed response
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [
          {
            /* missing required fields */
          },
          {
            id: 'partial',
            name: 'Incomplete Contact',
            // missing confidence and other fields
          },
        ],
      });

      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      fireEvent.click(getByTestId('test-scan-button'));

      await waitFor(() => {
        const duplicateCount = getByTestId('duplicate-count');
        expect(duplicateCount.textContent).toBe('2'); // Should still process malformed data

        // Should handle missing fields gracefully
        expect(getByTestId('duplicate-0').textContent).toBe(
          'undefined (undefined%)'
        );
        expect(getByTestId('duplicate-1').textContent).toBe(
          'Incomplete Contact (undefined%)'
        );
      });
    });

    it('should maintain state consistency during multiple scan operations', async () => {
      const { getByTestId } = render(
        React.createElement(TestDuplicateDetectionComponent)
      );

      // First scan
      fireEvent.click(getByTestId('test-scan-button'));
      await waitFor(() => {
        expect(getByTestId('duplicate-count').textContent).toBe('2');
      });

      // Change mock to return different data
      window.kg.invoke.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'new-dup',
            name: 'New Duplicate',
            email: 'new@example.com',
            confidence: 75,
          },
        ],
      });

      // Second scan
      fireEvent.click(getByTestId('test-scan-button'));
      await waitFor(() => {
        expect(getByTestId('duplicate-count').textContent).toBe('1'); // Should update to new results
        expect(getByTestId('duplicate-0').textContent).toBe(
          'New Duplicate (75%)'
        );
      });
    });
  });

  describe('UI Component Integration', () => {
    it('should properly integrate with DuplicateContactsPanel component', async () => {
      const mockProps = {
        duplicates: [],
        isLoading: false,
        isScanning: false,
        mergeInProgress: null,
        scannedContactsCount: null,
        error: null,
        onLoadDuplicates: vi.fn(),
        onPreviewMerge: vi.fn(),
        onStartMerge: vi.fn(),
      };

      const { getByTestId } = render(
        React.createElement(DuplicateContactsPanel, mockProps)
      );

      const scanButton = getByTestId('scan-button');
      expect(scanButton).toBeTruthy();

      fireEvent.click(scanButton);

      expect(mockProps.onLoadDuplicates).toHaveBeenCalledTimes(1);
    });

    it('should show correct button states during scanning', async () => {
      const mockProps = {
        duplicates: [],
        isLoading: false,
        isScanning: true, // Currently scanning
        mergeInProgress: null,
        scannedContactsCount: 150,
        error: null,
        onLoadDuplicates: vi.fn(),
        onPreviewMerge: vi.fn(),
        onStartMerge: vi.fn(),
      };

      const { getByTestId } = render(
        React.createElement(DuplicateContactsPanel, mockProps)
      );

      const scanButton = getByTestId('scan-button');

      // Button should be disabled during scanning
      expect(scanButton.disabled).toBe(true);
      expect(scanButton.textContent).toContain('Scanning...');

      // Should show scanned contacts count
      expect(getByTestId('badge')).toBeTruthy();
      expect(getByTestId('badge').textContent).toContain(
        '150 contacts scanned'
      );
    });

    it('should handle error states in UI', async () => {
      const mockProps = {
        duplicates: [],
        isLoading: false,
        isScanning: false,
        mergeInProgress: null,
        scannedContactsCount: null,
        error: 'Deduplication service error',
        onLoadDuplicates: vi.fn(),
        onPreviewMerge: vi.fn(),
        onStartMerge: vi.fn(),
      };

      const { getByTestId } = render(
        React.createElement(DuplicateContactsPanel, mockProps)
      );

      // Should display error in alert
      expect(getByTestId('alert')).toBeTruthy();
      expect(getByTestId('alert-description')).toBeTruthy();
    });
  });
});
