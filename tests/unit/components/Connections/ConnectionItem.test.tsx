/**
 * ConnectionItem Component Tests
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 *
 * Tests for:
 * - Task 6.2: "Via" path display
 * - Entity click navigation
 * - Accessibility
 */

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConnectionItem } from '../../../../src/renderer/src/components/Connections/ConnectionItem';
import type { DegreeConnection } from '../../../../src/renderer/src/hooks/domain/useConnectionDegrees';

describe('ConnectionItem', () => {
  const mockSecondDegreeConnection: DegreeConnection = {
    entity: {
      id: 'contact-2',
      entityType: 'Contact',
      displayName: 'Jane Smith',
    },
    degree: 2,
    viaEntities: [
      {
        id: 'company-1',
        entityType: 'Company',
        displayName: 'Acme Corp',
      },
    ],
    viaRelations: ['works_at'],
  };

  const mockThirdDegreeConnection: DegreeConnection = {
    entity: {
      id: 'contact-3',
      entityType: 'Contact',
      displayName: 'Bob Johnson',
    },
    degree: 3,
    viaEntities: [
      {
        id: 'company-1',
        entityType: 'Company',
        displayName: 'Acme Corp',
      },
      {
        id: 'contact-2',
        entityType: 'Contact',
        displayName: 'Jane Smith',
      },
    ],
    viaRelations: ['works_at', 'knows'],
  };

  describe('Entity Display', () => {
    it('should display entity name', () => {
      render(<ConnectionItem connection={mockSecondDegreeConnection} />);

      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should display entity type', () => {
      render(<ConnectionItem connection={mockSecondDegreeConnection} />);

      // Entity type shown below name
      expect(screen.getByText('Contact')).toBeInTheDocument();
    });

    it('should display avatar with initials', () => {
      render(<ConnectionItem connection={mockSecondDegreeConnection} />);

      // Jane Smith -> JS
      expect(screen.getByText('JS')).toBeInTheDocument();
    });

    it('should handle single-word names for initials', () => {
      const singleNameConnection: DegreeConnection = {
        ...mockSecondDegreeConnection,
        entity: {
          id: 'company-1',
          entityType: 'Company',
          displayName: 'Microsoft',
        },
      };

      render(<ConnectionItem connection={singleNameConnection} />);

      // Microsoft -> M
      expect(screen.getByText('M')).toBeInTheDocument();
    });
  });

  describe('Via Path Display - 2nd Degree', () => {
    it('should show "via" label', () => {
      render(<ConnectionItem connection={mockSecondDegreeConnection} />);

      expect(screen.getByText('via')).toBeInTheDocument();
    });

    it('should display single via entity for 2nd degree', () => {
      render(<ConnectionItem connection={mockSecondDegreeConnection} />);

      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    });

    it('should show company icon for via company', () => {
      const { container } = render(
        <ConnectionItem connection={mockSecondDegreeConnection} />
      );

      // Building2 icon should be in the via chip
      const viaChip = screen.getByText('Acme Corp').closest('[role="button"]');
      const icon = viaChip?.querySelector('svg');
      expect(icon).toBeInTheDocument();
    });
  });

  describe('Via Path Display - 3rd Degree (Full Path)', () => {
    it('should display multiple via entities for 3rd degree', () => {
      render(<ConnectionItem connection={mockThirdDegreeConnection} />);

      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should show arrow between via entities', () => {
      const { container } = render(
        <ConnectionItem connection={mockThirdDegreeConnection} />
      );

      // ArrowRight icon between via entities (h-3 w-3)
      const arrows = container.querySelectorAll('svg.h-3.w-3');
      expect(arrows.length).toBeGreaterThan(0);
    });

    it('should show both company and contact icons in path', () => {
      render(<ConnectionItem connection={mockThirdDegreeConnection} />);

      // Both via entities should have icons
      const acmeChip = screen.getByText('Acme Corp').closest('[role="button"]');
      const janeChip = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');

      expect(acmeChip?.querySelector('svg')).toBeInTheDocument();
      expect(janeChip?.querySelector('svg')).toBeInTheDocument();
    });
  });

  describe('Entity Click Navigation', () => {
    it('should call onEntityClick when main entity is clicked', () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onEntityClick={handleEntityClick}
        />
      );

      // Click on the entity name
      const entityArea = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');
      fireEvent.click(entityArea!);

      expect(handleEntityClick).toHaveBeenCalledWith('contact-2', 'Contact');
    });

    it('should call onViaEntityClick when via entity is clicked', () => {
      const handleViaEntityClick = vi.fn();

      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onViaEntityClick={handleViaEntityClick}
        />
      );

      // Click on the via entity chip
      const viaChip = screen.getByText('Acme Corp').closest('[role="button"]');
      fireEvent.click(viaChip!);

      expect(handleViaEntityClick).toHaveBeenCalledWith('company-1', 'Company');
    });

    it('should call onViaEntityClick for each via entity in 3rd degree', () => {
      const handleViaEntityClick = vi.fn();

      render(
        <ConnectionItem
          connection={mockThirdDegreeConnection}
          onViaEntityClick={handleViaEntityClick}
        />
      );

      // Click on first via entity
      const acmeChip = screen.getByText('Acme Corp').closest('[role="button"]');
      fireEvent.click(acmeChip!);
      expect(handleViaEntityClick).toHaveBeenCalledWith('company-1', 'Company');

      // Click on second via entity
      const janeChip = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');
      fireEvent.click(janeChip!);
      expect(handleViaEntityClick).toHaveBeenCalledWith('contact-2', 'Contact');
    });
  });

  describe('Keyboard Navigation', () => {
    it('should handle Enter key on main entity', () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onEntityClick={handleEntityClick}
        />
      );

      // Press Enter on main entity
      const entityArea = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');
      fireEvent.keyDown(entityArea!, { key: 'Enter' });

      expect(handleEntityClick).toHaveBeenCalledWith('contact-2', 'Contact');
    });

    it('should handle Space key on main entity', () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onEntityClick={handleEntityClick}
        />
      );

      const entityArea = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');
      fireEvent.keyDown(entityArea!, { key: ' ' });

      expect(handleEntityClick).toHaveBeenCalledWith('contact-2', 'Contact');
    });

    it('should handle Enter key on via entity chip', () => {
      const handleViaEntityClick = vi.fn();

      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onViaEntityClick={handleViaEntityClick}
        />
      );

      const viaChip = screen.getByText('Acme Corp').closest('[role="button"]');
      fireEvent.keyDown(viaChip!, { key: 'Enter' });

      expect(handleViaEntityClick).toHaveBeenCalledWith('company-1', 'Company');
    });

    it('should handle Space key on via entity chip', () => {
      const handleViaEntityClick = vi.fn();

      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onViaEntityClick={handleViaEntityClick}
        />
      );

      const viaChip = screen.getByText('Acme Corp').closest('[role="button"]');
      fireEvent.keyDown(viaChip!, { key: ' ' });

      expect(handleViaEntityClick).toHaveBeenCalledWith('company-1', 'Company');
    });
  });

  describe('Accessibility', () => {
    it('should have aria-label on main entity button', () => {
      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onEntityClick={vi.fn()}
        />
      );

      const entityArea = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');
      expect(entityArea).toHaveAttribute('aria-label', 'View Jane Smith');
    });

    it('should have aria-label on via entity chips', () => {
      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onViaEntityClick={vi.fn()}
        />
      );

      const viaChip = screen.getByText('Acme Corp').closest('[role="button"]');
      expect(viaChip).toHaveAttribute('aria-label', 'View Acme Corp');
    });

    it('should have proper tabIndex on interactive elements', () => {
      render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          onEntityClick={vi.fn()}
          onViaEntityClick={vi.fn()}
        />
      );

      const entityArea = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');
      const viaChip = screen.getByText('Acme Corp').closest('[role="button"]');

      expect(entityArea).toHaveAttribute('tabIndex', '0');
      expect(viaChip).toHaveAttribute('tabIndex', '0');
    });
  });

  describe('Long Names Handling', () => {
    it('should truncate long via entity names', () => {
      const longNameConnection: DegreeConnection = {
        ...mockSecondDegreeConnection,
        viaEntities: [
          {
            id: 'company-1',
            entityType: 'Company',
            displayName: 'Very Long Company Name That Should Be Truncated',
          },
        ],
      };

      const { container } = render(
        <ConnectionItem connection={longNameConnection} />
      );

      // Via chip should have truncate class
      const viaChip = screen
        .getByText('Very Long Company Name That Should Be Truncated')
        .closest('span');
      expect(viaChip).toHaveClass('truncate');
    });
  });

  describe('Custom className', () => {
    it('should apply custom className', () => {
      const { container } = render(
        <ConnectionItem
          connection={mockSecondDegreeConnection}
          className="custom-class"
        />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });
  });

  describe('Edge Cases', () => {
    it('renders without error when viaEntities is empty (no via path segments)', () => {
      const emptyVia: DegreeConnection = {
        ...mockSecondDegreeConnection,
        viaEntities: [],
      };
      render(<ConnectionItem connection={emptyVia} />);
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      // No via chips should render when the list is empty.
      expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
    });

    it('renders empty initials when displayName is missing', () => {
      const missingName: DegreeConnection = {
        ...mockSecondDegreeConnection,
        entity: {
          id: 'contact-x',
          entityType: 'Contact',
          displayName: '',
        },
      };
      const { container } = render(<ConnectionItem connection={missingName} />);
      // Avatar fallback must not throw when getInitials('') runs.
      expect(container.querySelector('[class*="Avatar"]')).toBeDefined();
    });

    it('does not invoke onEntityClick when callback is not provided', () => {
      render(<ConnectionItem connection={mockSecondDegreeConnection} />);
      const entityArea = screen
        .getByText('Jane Smith')
        .closest('[role="button"]');
      // Should not throw when the optional callback is undefined.
      expect(() => fireEvent.click(entityArea!)).not.toThrow();
    });
  });
});
