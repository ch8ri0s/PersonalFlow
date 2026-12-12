import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MappingTableRow } from '../../../../src/renderer/src/components/BulkImport/components/MappingTableRow';

vi.mock('react-i18next', async () =>
  (await import('../../../helpers/realI18nMock')).realEnI18nModule()
);

/**
 * MappingTableRow (Story 93.10): the icon-only edit button and the editing
 * select are named after the CSV column they act on.
 */
const mapping = {
  csvColumnName: 'First Name',
  mappedToField: 'firstName',
  confidence: 0.95,
  sampleValues: ['Ada'],
};
const fields = [{ value: 'firstName', label: 'First name', required: true }];

function renderRow(isEditing: boolean) {
  const onEdit = vi.fn();
  render(
    <table>
      <tbody>
        <MappingTableRow
          mapping={mapping}
          isEditing={isEditing}
          fields={fields}
          onEdit={onEdit}
          onChange={vi.fn()}
          getConfidenceBadge={() => null}
        />
      </tbody>
    </table>
  );
  return { onEdit };
}

describe('MappingTableRow', () => {
  it('names the edit button after its column', () => {
    const { onEdit } = renderRow(false);
    const button = screen.getByRole('button', {
      name: 'Edit the mapping for First Name',
    });
    expect(button).toHaveAttribute('type', 'button');
    fireEvent.click(button);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('while editing: the done label and a named select', () => {
    renderRow(true);
    expect(
      screen.getByRole('button', { name: 'Done editing First Name' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Field for First Name' })
    ).toHaveValue('firstName');
  });
});
