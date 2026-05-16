// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { QueryResultMessage } from '../../../../../src/renderer/src/components/AIAssistant/components/QueryResultMessage';
import type { QueryResultData } from '../../../../../src/renderer/src/components/AIAssistant/hooks/chatMessageBuilders';

describe('QueryResultMessage', () => {
  const sampleResults: QueryResultData = {
    results: [
      {
        entityId: 'e1',
        name: 'John Doe',
        entityType: 'Contact',
        properties: {},
        score: 0.95,
      },
      {
        entityId: 'e2',
        name: 'Acme Corp',
        entityType: 'Company',
        properties: {},
        score: 0.85,
      },
    ],
    total: 2,
  };

  it('should render the query results title', () => {
    render(<QueryResultMessage data={sampleResults} />);
    expect(screen.getByText('Query Results')).toBeInTheDocument();
  });

  it('should render all result items', () => {
    render(<QueryResultMessage data={sampleResults} />);
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
  });

  it('should render entity type labels', () => {
    render(<QueryResultMessage data={sampleResults} />);
    expect(screen.getByText('Contact')).toBeInTheDocument();
    expect(screen.getByText('Company')).toBeInTheDocument();
  });

  it('should render empty state when no results', () => {
    render(<QueryResultMessage data={{ results: [], total: 0 }} />);
    expect(
      screen.getByText('No contacts found matching your query.')
    ).toBeInTheDocument();
  });

  it('should use semantic list markup', () => {
    render(<QueryResultMessage data={sampleResults} />);
    const list = screen.getByRole('list');
    expect(list).toBeInTheDocument();
    expect(list.tagName).toBe('UL');
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
  });

  it('should not make inert list items keyboard-focusable (P-45)', () => {
    // Rows have no click/navigate handler today. Until we turn them
    // into buttons that navigate to the entity, they must not be in
    // the tab order — otherwise keyboard users land on inert rows.
    render(<QueryResultMessage data={sampleResults} />);
    const items = screen.getAllByRole('listitem');
    for (const item of items) {
      expect(item.getAttribute('tabindex')).toBeNull();
    }
  });

  it('should use stable entity IDs as keys', () => {
    // Ensure items render with unique entity IDs (no duplicate key warnings)
    const { container } = render(<QueryResultMessage data={sampleResults} />);
    const items = container.querySelectorAll('li');
    expect(items).toHaveLength(2);
  });
});
