import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGraphNavigation } from '../../../../src/renderer/src/hooks/domain/useGraphNavigation';
import type { Node } from '@xyflow/react';

// Mock useNavigate from react-router-dom
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

describe('useGraphNavigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('navigateToEntity', () => {
    it('should navigate to contact detail page', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('contact-123', 'Contact');
      });

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-123');
    });

    it('should navigate to company detail page', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('company-456', 'Company');
      });

      expect(mockNavigate).toHaveBeenCalledWith('/companies/company-456');
    });

    it('should navigate to meeting detail page', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('meeting-789', 'Meeting');
      });

      expect(mockNavigate).toHaveBeenCalledWith('/meetings/meeting-789');
    });

    it('should navigate to fallback route for Setting entity (no specific route)', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('setting-123', 'Setting');
      });

      // Setting entity falls back to generic entity route since no specific route exists
      expect(mockNavigate).toHaveBeenCalledWith('/entities/setting-123');
    });

    it('should navigate to generic entity route for unknown entity types', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('unknown-123', 'UnknownType');
      });

      // FIX: Implementation has fallback to /entities/:id for unknown types
      expect(mockNavigate).toHaveBeenCalledWith('/entities/unknown-123');
    });

    it('should navigate to parent contact for Email entity', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('email-123', 'Email');
      });

      // FIX: Email entities navigate to parent contact
      expect(mockNavigate).toHaveBeenCalledWith('/contacts/email-123');
    });

    it('should navigate to parent contact for Phone entity', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('phone-123', 'Phone');
      });

      // FIX: Phone entities navigate to parent contact
      expect(mockNavigate).toHaveBeenCalledWith('/contacts/phone-123');
    });

    it('should navigate to tag detail page for Tag entity', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('tag-123', 'Tag');
      });

      // FIX: Tag entities now have their own route
      expect(mockNavigate).toHaveBeenCalledWith('/tags/tag-123');
    });
  });

  describe('handleNodeDoubleClick', () => {
    const createMockEvent = () =>
      ({
        stopPropagation: vi.fn(),
      }) as unknown as React.MouseEvent;

    it('should navigate to entity on double click', () => {
      const { result } = renderHook(() => useGraphNavigation());

      const mockEvent = createMockEvent();
      const mockNode: Node = {
        id: 'contact-123',
        type: 'entity',
        position: { x: 0, y: 0 },
        data: {
          label: 'John Doe',
          entityType: 'Contact',
          entityId: 'contact-123',
        },
      };

      act(() => {
        result.current.handleNodeDoubleClick(mockEvent, mockNode);
      });

      expect(mockEvent.stopPropagation).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-123');
    });

    it('should use node id if entityId is not provided', () => {
      const { result } = renderHook(() => useGraphNavigation());

      const mockEvent = createMockEvent();
      const mockNode: Node = {
        id: 'company-456',
        type: 'entity',
        position: { x: 0, y: 0 },
        data: {
          label: 'Acme Corp',
          entityType: 'Company',
        },
      };

      act(() => {
        result.current.handleNodeDoubleClick(mockEvent, mockNode);
      });

      expect(mockNavigate).toHaveBeenCalledWith('/companies/company-456');
    });

    it('should handle nodes without entity type', () => {
      const { result } = renderHook(() => useGraphNavigation());

      const mockEvent = createMockEvent();
      const mockNode: Node = {
        id: 'node-123',
        type: 'entity',
        position: { x: 0, y: 0 },
        data: {
          label: 'Unknown Node',
        },
      };

      act(() => {
        result.current.handleNodeDoubleClick(mockEvent, mockNode);
      });

      // entityType is undefined, so it falls back to /entities/:id
      expect(mockNavigate).toHaveBeenCalledWith('/entities/node-123');
    });
  });

  describe('Memoization', () => {
    it('should memoize navigation functions', () => {
      const { result, rerender } = renderHook(() => useGraphNavigation());

      const firstNavigate = result.current.navigateToEntity;
      const firstHandleDoubleClick = result.current.handleNodeDoubleClick;

      rerender();

      expect(result.current.navigateToEntity).toBe(firstNavigate);
      expect(result.current.handleNodeDoubleClick).toBe(firstHandleDoubleClick);
    });
  });
});
