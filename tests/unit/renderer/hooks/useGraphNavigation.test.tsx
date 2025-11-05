import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useGraphNavigation } from '../../../../src/renderer/src/hooks/useGraphNavigation';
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

    it('should navigate to settings for Setting entity', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('setting-123', 'Setting');
      });

      expect(mockNavigate).toHaveBeenCalledWith('/settings');
    });

    it('should not navigate for unknown entity types', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('unknown-123', 'UnknownType');
      });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should not navigate for Email entity', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('email-123', 'Email');
      });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should not navigate for Phone entity', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('phone-123', 'Phone');
      });

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('should not navigate for Tag entity', () => {
      const { result } = renderHook(() => useGraphNavigation());

      act(() => {
        result.current.navigateToEntity('tag-123', 'Tag');
      });

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('handleNodeDoubleClick', () => {
    it('should navigate to entity on double click', () => {
      const { result } = renderHook(() => useGraphNavigation());

      const mockEvent = {} as React.MouseEvent;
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

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-123');
    });

    it('should use node id if entityId is not provided', () => {
      const { result } = renderHook(() => useGraphNavigation());

      const mockEvent = {} as React.MouseEvent;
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

      const mockEvent = {} as React.MouseEvent;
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

      expect(mockNavigate).not.toHaveBeenCalled();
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
