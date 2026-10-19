// SPDX-License-Identifier: EUPL-1.2
/**
 * Slice 1b — create-attribute modal (S21-like): types text / number / select /
 * date, options only for select, DialogDescription present (a11y no-go), the
 * renderer sends camelCase through `attributeClient.create`.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const createMock = vi.hoisted(() => vi.fn());
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  attributeClient: { create: createMock },
}));

import { CreateAttributeModal } from '../../../../src/renderer/src/components/records/CreateAttributeModal';
import {
  installRecordsLocale,
  enText,
  EN_RECORDS,
  loadLocale,
  lookup,
  TIER,
} from './recordsTestKit';

const FR_RECORDS = loadLocale('fr').records as Record<string, unknown>;

function leafKeys(node: unknown, prefix = ''): string[] {
  if (typeof node !== 'object' || node === null) return [prefix];
  return Object.entries(node as Record<string, unknown>).flatMap(([k, v]) =>
    leafKeys(v, prefix ? `${prefix}.${k}` : k)
  );
}

describe('CreateAttributeModal', () => {
  const onOpenChange = vi.fn();
  const onCreated = vi.fn();

  beforeEach(() => {
    installRecordsLocale();
    createMock.mockReset().mockResolvedValue({ success: true, data: TIER });
    onOpenChange.mockReset();
    onCreated.mockReset();
  });

  const renderModal = () =>
    render(
      <CreateAttributeModal
        open
        onOpenChange={onOpenChange}
        onCreated={onCreated}
      />
    );

  it('every records key exists in en.json and fr.json', () => {
    for (const key of leafKeys(EN_RECORDS)) {
      expect(typeof lookup(FR_RECORDS, key), `fr records.${key}`).toBe(
        'string'
      );
    }
  });

  it('has an accessible title and description', () => {
    renderModal();
    expect(
      screen.getByRole('dialog', { name: enText('records.createTitle') })
    ).toBeInTheDocument();
    expect(
      screen.getByText(enText('records.createDescription'))
    ).toBeInTheDocument();
  });

  it('creates a select field with one option per line, then reports it', async () => {
    renderModal();
    fireEvent.change(screen.getByLabelText(enText('records.fieldTitle')), {
      target: { value: 'Tier' },
    });
    fireEvent.change(screen.getByLabelText(enText('records.fieldType')), {
      target: { value: 'select' },
    });
    fireEvent.change(screen.getByLabelText(enText('records.options')), {
      target: { value: 'A\n\n B \n' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: enText('records.create') })
    );

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(TIER));
    expect(createMock).toHaveBeenCalledWith({
      target: { entityType: 'Contact' },
      title: 'Tier',
      fieldType: 'select',
      options: [{ title: 'A' }, { title: 'B' }],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('hides options for non-select types and sends none', async () => {
    renderModal();
    expect(
      screen.queryByLabelText(enText('records.options'))
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(enText('records.fieldTitle')), {
      target: { value: 'Score' },
    });
    fireEvent.change(screen.getByLabelText(enText('records.fieldType')), {
      target: { value: 'number' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: enText('records.create') })
    );
    await waitFor(() => expect(createMock).toHaveBeenCalled());
    expect(createMock.mock.calls[0][0]).toEqual({
      target: { entityType: 'Contact' },
      title: 'Score',
      fieldType: 'number',
    });
  });

  it('keeps the button disabled until a name is typed', () => {
    renderModal();
    expect(
      screen.getByRole('button', { name: enText('records.create') })
    ).toBeDisabled();
  });

  it('shows the backend error and stays open', async () => {
    createMock.mockResolvedValue({
      success: false,
      error: 'Option titles must be unique',
    });
    renderModal();
    fireEvent.change(screen.getByLabelText(enText('records.fieldTitle')), {
      target: { value: 'Tier' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: enText('records.create') })
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Option titles must be unique'
    );
    expect(onCreated).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
