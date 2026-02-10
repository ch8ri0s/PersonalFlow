/**
 * BrokenPathIndicator Component Tests
 *
 * Story 3.9: Save Relationship Paths - Task 7
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Use vi.hoisted to define mocks before hoisting
const { mockT } = vi.hoisted(() => ({
  mockT: (key: string, params?: Record<string, unknown>) => {
    if (params) {
      let result = key;
      Object.entries(params).forEach(([k, v]) => {
        result = result.replace(`{{${k}}}`, String(v));
      });
      return result;
    }
    return key;
  },
}));

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: mockT,
  }),
}));

import { BrokenPathIndicator } from '../../../../src/renderer/src/components/Bookmarks/BrokenPathIndicator';

describe('BrokenPathIndicator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should not render when no broken entities', () => {
      const { container } = render(<BrokenPathIndicator brokenEntityIds={[]} />);

      expect(container.firstChild).toBeNull();
    });

    it('should render when there are broken entities', () => {
      render(<BrokenPathIndicator brokenEntityIds={['id1', 'id2']} />);

      expect(screen.getByText('savedPaths.brokenEntities')).toBeInTheDocument();
    });
  });

  describe('Badge Variant', () => {
    it('should render badge variant by default', () => {
      render(<BrokenPathIndicator brokenEntityIds={['id1']} />);

      const badge = screen.getByText('savedPaths.brokenEntities').parentElement;
      expect(badge).toHaveClass('rounded-full');
    });

    it('should show remove button when onRemove provided', () => {
      render(
        <BrokenPathIndicator brokenEntityIds={['id1']} onRemove={vi.fn()} />
      );

      expect(
        screen.getByRole('button', { name: 'savedPaths.removeBrokenPath' })
      ).toBeInTheDocument();
    });

    it('should call onRemove when button clicked', async () => {
      const onRemove = vi.fn();
      const user = userEvent.setup();

      render(
        <BrokenPathIndicator brokenEntityIds={['id1']} onRemove={onRemove} />
      );

      const button = screen.getByRole('button', {
        name: 'savedPaths.removeBrokenPath',
      });
      await user.click(button);

      expect(onRemove).toHaveBeenCalled();
    });
  });

  describe('Inline Variant', () => {
    it('should render inline variant', () => {
      render(
        <BrokenPathIndicator
          brokenEntityIds={['id1', 'id2']}
          totalEntities={5}
          variant="inline"
        />
      );

      expect(
        screen.getByText('savedPaths.brokenPathInline')
      ).toBeInTheDocument();
    });
  });

  describe('Card Variant', () => {
    it('should render card variant', () => {
      render(
        <BrokenPathIndicator
          brokenEntityIds={['id1', 'id2']}
          totalEntities={5}
          variant="card"
        />
      );

      expect(screen.getByText('savedPaths.brokenPathTitle')).toBeInTheDocument();
      expect(
        screen.getByText('savedPaths.brokenPathDescription')
      ).toBeInTheDocument();
    });

    it('should show remove button in card variant', () => {
      render(
        <BrokenPathIndicator
          brokenEntityIds={['id1']}
          totalEntities={3}
          variant="card"
          onRemove={vi.fn()}
        />
      );

      expect(
        screen.getByRole('button', { name: /savedPaths.removeBrokenPath/i })
      ).toBeInTheDocument();
    });

    it('should show help tooltip button', () => {
      render(
        <BrokenPathIndicator
          brokenEntityIds={['id1']}
          totalEntities={3}
          variant="card"
        />
      );

      // Info button should be present
      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBeGreaterThan(0);
    });
  });

  describe('Loading State', () => {
    it('should disable button when isRemoving in badge variant', () => {
      render(
        <BrokenPathIndicator
          brokenEntityIds={['id1']}
          onRemove={vi.fn()}
          isRemoving={true}
        />
      );

      const button = screen.getByRole('button', {
        name: 'savedPaths.removeBrokenPath',
      });
      expect(button).toBeDisabled();
    });

    it('should disable button when isRemoving in card variant', () => {
      render(
        <BrokenPathIndicator
          brokenEntityIds={['id1']}
          totalEntities={3}
          variant="card"
          onRemove={vi.fn()}
          isRemoving={true}
        />
      );

      const button = screen.getByRole('button', {
        name: /savedPaths.removeBrokenPath/i,
      });
      expect(button).toBeDisabled();
    });
  });

  describe('Custom Styling', () => {
    it('should apply custom className', () => {
      render(
        <BrokenPathIndicator
          brokenEntityIds={['id1']}
          className="custom-class"
        />
      );

      const indicator = screen.getByText('savedPaths.brokenEntities').parentElement;
      expect(indicator).toHaveClass('custom-class');
    });
  });
});
