/**
 * ConnectionPath Component Tests
 *
 * Story 3.5: Traverse Knowledge Graph for Connections
 *
 * Tests path visualization:
 * - Loading state
 * - Error state
 * - No path found state
 * - Path rendering with entities and relations
 * - Entity click navigation
 * - Accessibility
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  ConnectionPath,
  PathEntity,
  PathRelation,
} from '../../../../src/renderer/src/components/shared/ConnectionPath';

// Mock i18n
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (
      key: string,
      options?: { count?: number; name?: string; type?: string }
    ) => {
      const translations: Record<string, string> = {
        'connectionPath.searching': 'Finding connection path...',
        'connectionPath.noConnection': 'No direct connection found',
        'connectionPath.noConnectionHint':
          'These entities may not be connected within 3 degrees of separation',
        'connectionPath.degreeOfSeparation': `${options?.count} degree${options?.count !== 1 ? 's' : ''} of separation`,
        'connectionPath.entityLabel': `${options?.name} (${options?.type})`,
      };
      return translations[key] || key;
    },
  }),
}));

describe('ConnectionPath', () => {
  const mockEntities: PathEntity[] = [
    { id: 'contact-1', type: 'Contact', name: 'John Doe' },
    { id: 'company-1', type: 'Company', name: 'Acme Corp' },
    { id: 'contact-2', type: 'Contact', name: 'Jane Smith' },
  ];

  const mockRelations: PathRelation[] = [
    {
      id: 'rel-1',
      fromEntityId: 'contact-1',
      toEntityId: 'company-1',
      relationType: 'works_at',
    },
    {
      id: 'rel-2',
      fromEntityId: 'contact-2',
      toEntityId: 'company-1',
      relationType: 'works_at',
    },
  ];

  describe('Loading State', () => {
    it('should display loading indicator when isLoading is true', () => {
      render(
        <ConnectionPath
          entities={[]}
          relations={[]}
          found={false}
          isLoading={true}
        />
      );

      expect(
        screen.getByText('Finding connection path...')
      ).toBeInTheDocument();
    });

    it('should show spinner animation during loading', () => {
      render(
        <ConnectionPath
          entities={[]}
          relations={[]}
          found={false}
          isLoading={true}
        />
      );

      const spinner = document.querySelector('.animate-spin');
      expect(spinner).toBeInTheDocument();
      // Story 95.4: the spinner is decorative.
      expect(spinner).toHaveAttribute('aria-hidden', 'true');
    });
  });

  describe('Error State', () => {
    it('should display error message when error prop is provided', () => {
      render(
        <ConnectionPath
          entities={[]}
          relations={[]}
          found={false}
          error="Database connection failed"
        />
      );

      expect(
        screen.getByText('Database connection failed')
      ).toBeInTheDocument();
    });

    it('should show error icon', () => {
      const { container } = render(
        <ConnectionPath
          entities={[]}
          relations={[]}
          found={false}
          error="Error occurred"
        />
      );

      // AlertCircle icon should be present (SVG element)
      const errorIcon = container.querySelector('.text-destructive');
      expect(errorIcon).toBeInTheDocument();
    });
  });

  describe('No Path Found State', () => {
    it('should display no connection message when found is false', () => {
      render(<ConnectionPath entities={[]} relations={[]} found={false} />);

      expect(
        screen.getByText('No direct connection found')
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          'These entities may not be connected within 3 degrees of separation'
        )
      ).toBeInTheDocument();
    });

    it('should show disconnected icon', () => {
      const { container } = render(
        <ConnectionPath entities={[]} relations={[]} found={false} />
      );

      // Link2Off icon should be present (h-8 w-8 class)
      const icon = container.querySelector('svg.h-8');
      expect(icon).toBeInTheDocument();
    });
  });

  describe('Path Visualization', () => {
    it('should render all entities in the path', () => {
      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
        />
      );

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should display entity types', () => {
      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
        />
      );

      // Two contacts and one company
      expect(screen.getAllByText('Contact')).toHaveLength(2);
      expect(screen.getByText('Company')).toBeInTheDocument();
    });

    it('should render relation arrows with formatted labels', () => {
      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
        />
      );

      // "works_at" should be formatted to "Works At"
      expect(screen.getAllByText('Works At')).toHaveLength(2);
    });

    it('should show degree of separation', () => {
      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
        />
      );

      expect(screen.getByText('2 degrees of separation')).toBeInTheDocument();
    });

    it('should handle singular degree of separation', () => {
      const singleHopEntities: PathEntity[] = [
        { id: 'contact-1', type: 'Contact', name: 'John Doe' },
        { id: 'company-1', type: 'Company', name: 'Acme Corp' },
      ];
      const singleRelation: PathRelation[] = [
        {
          id: 'rel-1',
          fromEntityId: 'contact-1',
          toEntityId: 'company-1',
          relationType: 'works_at',
        },
      ];

      render(
        <ConnectionPath
          entities={singleHopEntities}
          relations={singleRelation}
          found={true}
          degreeOfSeparation={1}
        />
      );

      expect(screen.getByText('1 degree of separation')).toBeInTheDocument();
    });

    it('should not show degree of separation when 0', () => {
      render(
        <ConnectionPath
          entities={[mockEntities[0]]}
          relations={[]}
          found={true}
          degreeOfSeparation={0}
        />
      );

      expect(screen.queryByText(/degree/i)).not.toBeInTheDocument();
    });

    it('should highlight source entity differently', () => {
      const { container } = render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
        />
      );

      // Source entity should have primary border color
      const sourceCard = container.querySelector('.border-primary');
      expect(sourceCard).toBeInTheDocument();
    });

    it('should highlight target entity differently', () => {
      const { container } = render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
        />
      );

      // Target entity should have green border color
      const targetCard = container.querySelector('.border-success-600');
      expect(targetCard).toBeInTheDocument();
    });
  });

  describe('Entity Click Navigation', () => {
    it('should call onEntityClick when entity is clicked', () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
          onEntityClick={handleEntityClick}
        />
      );

      fireEvent.click(screen.getByText('John Doe'));

      expect(handleEntityClick).toHaveBeenCalledWith(mockEntities[0]);
    });

    it('should make entities focusable when onEntityClick is provided', () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
          onEntityClick={handleEntityClick}
        />
      );

      // Entities should have button role
      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBe(3); // All 3 entities
    });

    it('should handle keyboard navigation (Enter key)', async () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
          onEntityClick={handleEntityClick}
        />
      );

      const firstEntity = screen.getByText('John Doe').closest('button');
      (firstEntity as HTMLButtonElement).focus();
      await userEvent.keyboard('{Enter}');

      expect(handleEntityClick).toHaveBeenCalledWith(mockEntities[0]);
    });

    it('should handle keyboard navigation (Space key)', async () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
          onEntityClick={handleEntityClick}
        />
      );

      const firstEntity = screen.getByText('John Doe').closest('button');
      (firstEntity as HTMLButtonElement).focus();
      await userEvent.keyboard(' ');

      expect(handleEntityClick).toHaveBeenCalledWith(mockEntities[0]);
    });

    it('should not make entities clickable when onEntityClick is not provided', () => {
      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
        />
      );

      // Should not have button role
      const buttons = screen.queryAllByRole('button');
      expect(buttons.length).toBe(0);
    });
  });

  describe('Relation Type Formatting', () => {
    it('should format snake_case relation types', () => {
      const relations: PathRelation[] = [
        {
          id: 'rel-1',
          fromEntityId: 'contact-1',
          toEntityId: 'company-1',
          relationType: 'works_at',
        },
      ];

      render(
        <ConnectionPath
          entities={mockEntities.slice(0, 2)}
          relations={relations}
          found={true}
          degreeOfSeparation={1}
        />
      );

      expect(screen.getByText('Works At')).toBeInTheDocument();
    });

    it('should handle multi-word relation types', () => {
      const relations: PathRelation[] = [
        {
          id: 'rel-1',
          fromEntityId: 'contact-1',
          toEntityId: 'company-1',
          relationType: 'is_primary_contact_for',
        },
      ];

      render(
        <ConnectionPath
          entities={mockEntities.slice(0, 2)}
          relations={relations}
          found={true}
          degreeOfSeparation={1}
        />
      );

      expect(screen.getByText('Is Primary Contact For')).toBeInTheDocument();
    });
  });

  describe('Entity Type Icons', () => {
    it('should render contact icon for Contact type', () => {
      const contactEntities: PathEntity[] = [
        { id: 'contact-1', type: 'Contact', name: 'John Doe' },
      ];

      const { container } = render(
        <ConnectionPath
          entities={contactEntities}
          relations={[]}
          found={true}
          degreeOfSeparation={0}
        />
      );

      // UserCircle icon should be present
      const icon = container.querySelector('svg');
      expect(icon).toBeInTheDocument();
    });

    it('should render company icon for Company type', () => {
      const companyEntities: PathEntity[] = [
        { id: 'company-1', type: 'Company', name: 'Acme Corp' },
      ];

      const { container } = render(
        <ConnectionPath
          entities={companyEntities}
          relations={[]}
          found={true}
          degreeOfSeparation={0}
        />
      );

      // Building2 icon should be present
      const icon = container.querySelector('svg');
      expect(icon).toBeInTheDocument();
    });
  });

  describe('Accessibility', () => {
    it('should have aria-label on clickable entities', () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
          onEntityClick={handleEntityClick}
        />
      );

      const firstEntity = screen.getByText('John Doe').closest('button');
      expect(firstEntity).toHaveAttribute('aria-label', 'John Doe (Contact)');
    });

    it('should have proper tabIndex on clickable entities', () => {
      const handleEntityClick = vi.fn();

      render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
          onEntityClick={handleEntityClick}
        />
      );

      const firstEntity = screen.getByText('John Doe').closest('button');
      // A native button is in the tab order without a tabindex attribute.
      expect(firstEntity).toBeInstanceOf(HTMLButtonElement);
      expect((firstEntity as HTMLButtonElement).tabIndex).toBe(0);
    });
  });

  describe('Custom className', () => {
    it('should apply custom className', () => {
      const { container } = render(
        <ConnectionPath
          entities={mockEntities}
          relations={mockRelations}
          found={true}
          degreeOfSeparation={2}
          className="custom-class"
        />
      );

      expect(container.firstChild).toHaveClass('custom-class');
    });
  });
  describe('Linked steps (Story 95.4)', () => {
    it('renders each step as a link with the given names and relation wording', () => {
      render(
        <MemoryRouter>
          <ConnectionPath
            entities={mockEntities}
            relations={mockRelations}
            found={true}
            entityHref={(entity) => `/x/${entity.id}`}
            entityLabel={(entity, index) => `${index}:${entity.name}`}
            relationLabel={(relation, fromId) =>
              `${relation.relationType}@${fromId}`
            }
          />
        </MemoryRouter>
      );

      const links = screen.getAllByRole('link');
      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        '/x/contact-1',
        '/x/company-1',
        '/x/contact-2',
      ]);
      expect(
        screen.getByRole('link', { name: '0:John Doe' })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: '1:Acme Corp' })
      ).toBeInTheDocument();
      expect(screen.getByText('works_at@contact-1')).toBeInTheDocument();
      expect(screen.getByText('works_at@company-1')).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });
});
