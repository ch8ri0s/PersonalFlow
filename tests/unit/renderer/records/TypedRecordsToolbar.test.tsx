// SPDX-License-Identifier: EUPL-1.2
/**
 * Slice 1b — the contacts-page toolbar: minimal filter builder (AND/OR rows)
 * and the save-view bar, driven through `useTypedRecords` over mocked typed
 * clients. Walks the build-order "Done when" in the UI: Tier = A, save the
 * view, reselect it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  attributeList: vi.fn(),
  attributeCreate: vi.fn(),
  recordsQuery: vi.fn(),
  viewList: vi.fn(),
  viewCreate: vi.fn(),
  viewUpdate: vi.fn(),
  getBatch: vi.fn(),
}));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  attributeClient: { list: mocks.attributeList, create: mocks.attributeCreate },
  recordsClient: { query: mocks.recordsQuery },
  viewClient: {
    list: mocks.viewList,
    create: mocks.viewCreate,
    update: mocks.viewUpdate,
  },
  kgEntityClient: { getBatch: mocks.getBatch },
  attributeValueClient: { set: vi.fn() },
  historyClient: { field: vi.fn() },
}));

import { TypedRecordsToolbar } from '../../../../src/renderer/src/components/records/TypedRecordsToolbar';
import { useTypedRecords } from '../../../../src/renderer/src/components/records/useTypedRecords';
import { installRecordsLocale, enText, TIER, SCORE } from './recordsTestKit';

const ok = (data: unknown) => ({ success: true, data });
const tierIsA = {
  op: 'and',
  children: [
    {
      field: { kind: 'attr', attributeId: 'tier' },
      operator: 'eq',
      value: 'optA',
    },
  ],
};

function Harness() {
  const records = useTypedRecords();
  return (
    <>
      <TypedRecordsToolbar records={records} />
      <output data-testid="active">{String(records.filterActive)}</output>
      <output data-testid="rows">
        {records.filtered.contacts.map((c) => c.id).join(',')}
      </output>
    </>
  );
}

const toggle = () => screen.getByTestId('typed-records-toolbar-toggle');
/** The builder sits behind a disclosure; most tests work with it open. */
const renderOpen = () => {
  render(<Harness />);
  fireEvent.click(toggle());
};

const field = () => screen.getByLabelText(enText('records.filter.field'));
const operator = () => screen.getByLabelText(enText('records.filter.operator'));
const value = () => screen.getByLabelText(enText('records.filter.value'));
const button = (key: string) =>
  screen.getByRole('button', { name: enText(key) });

/** The message is announced: it sits inside a live status region. */
const inStatusRegion = (text: string) =>
  screen
    .getAllByRole('status')
    .some((region) => region.textContent?.includes(text));

describe('TypedRecordsToolbar', () => {
  beforeEach(() => {
    installRecordsLocale();
    for (const fn of Object.values(mocks)) fn.mockReset();
    mocks.attributeList.mockResolvedValue(ok([TIER, SCORE]));
    mocks.viewList.mockResolvedValue(ok([]));
    mocks.recordsQuery.mockResolvedValue(
      ok({ rows: [{ id: 'c1', values: { tier: 'optA' } }], total: 1 })
    );
    mocks.getBatch.mockResolvedValue(ok([{ id: 'c1', firstName: 'Ada' }]));
  });

  it('starts collapsed on an unfiltered list and opens on demand', () => {
    render(<Harness />);
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('group', { name: enText('records.filter.label') })
    ).not.toBeInTheDocument();

    fireEvent.click(toggle());

    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByRole('group', { name: enText('records.filter.label') })
    ).toBeInTheDocument();
  });

  it('has a labelled filter region', async () => {
    renderOpen();
    expect(
      screen.getByRole('group', { name: enText('records.filter.label') })
    ).toBeInTheDocument();
  });

  it('filters on Tier = A, shows the match count, and clears', async () => {
    renderOpen();
    await waitFor(() => expect(mocks.attributeList).toHaveBeenCalled());
    fireEvent.click(button('records.filter.addCondition'));
    fireEvent.change(field(), { target: { value: 'tier' } });
    fireEvent.change(operator(), { target: { value: 'eq' } });
    fireEvent.change(value(), { target: { value: 'optA' } });
    fireEvent.click(button('records.filter.apply'));

    await waitFor(() =>
      expect(screen.getByTestId('rows')).toHaveTextContent('c1')
    );
    expect(mocks.recordsQuery).toHaveBeenCalledWith({
      entityType: 'Contact',
      viewConfig: { filter: tierIsA },
      limit: 200,
    });
    expect(
      screen.getByText(enText('records.filter.matching', { count: 1 }))
    ).toBeInTheDocument();
    expect(
      inStatusRegion(enText('records.filter.matching', { count: 1 }))
    ).toBe(true);
    expect(screen.getByTestId('active')).toHaveTextContent('true');

    fireEvent.click(button('records.filter.clear'));
    expect(screen.getByTestId('active')).toHaveTextContent('false');
    expect(
      screen.queryByLabelText(enText('records.filter.field'))
    ).not.toBeInTheDocument();
  });

  it('offers only the operators of the chosen field, and hides the value for is_empty', async () => {
    renderOpen();
    await waitFor(() => expect(mocks.attributeList).toHaveBeenCalled());
    fireEvent.click(button('records.filter.addCondition'));
    fireEvent.change(field(), { target: { value: 'tier' } });
    const tierOps = Array.from((operator() as HTMLSelectElement).options).map(
      (o) => o.value
    );
    expect(tierOps).toEqual(['eq', 'neq', 'is_empty', 'not_empty']);
    fireEvent.change(field(), { target: { value: 'score' } });
    expect(
      Array.from((operator() as HTMLSelectElement).options).map((o) => o.value)
    ).toContain('gt');
    fireEvent.change(operator(), { target: { value: 'is_empty' } });
    expect(
      screen.queryByLabelText(enText('records.filter.value'))
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', {
        name: enText('records.filter.removeCondition'),
      })
    );
    expect(
      screen.queryByLabelText(enText('records.filter.field'))
    ).not.toBeInTheDocument();
  });

  it('saves the filter as a named view, then saves changes into it', async () => {
    const view = { id: 'v1', name: 'Tier A', config: { filter: tierIsA } };
    mocks.viewCreate.mockResolvedValue(ok(view));
    mocks.viewUpdate.mockResolvedValue(ok(view));
    renderOpen();
    await waitFor(() => expect(mocks.attributeList).toHaveBeenCalled());
    fireEvent.click(button('records.filter.addCondition'));
    fireEvent.change(field(), { target: { value: 'tier' } });
    fireEvent.change(value(), { target: { value: 'optA' } });
    fireEvent.change(screen.getByLabelText(enText('records.views.name')), {
      target: { value: 'Tier A' },
    });
    mocks.viewList.mockResolvedValue(ok([view]));
    fireEvent.click(button('records.views.saveAs'));

    await waitFor(() =>
      expect(mocks.viewCreate).toHaveBeenCalledWith({
        entityType: 'Contact',
        name: 'Tier A',
        config: { filter: tierIsA },
      })
    );
    expect(
      await screen.findByText(enText('records.views.saved'))
    ).toBeInTheDocument();
    expect(inStatusRegion(enText('records.views.saved'))).toBe(true);
    fireEvent.click(button('records.views.save'));
    await waitFor(() =>
      expect(mocks.viewUpdate).toHaveBeenCalledWith({
        id: 'v1',
        patch: { config: { filter: tierIsA } },
      })
    );
  });

  it('applies a saved view when it is selected', async () => {
    mocks.viewList.mockResolvedValue(
      ok([{ id: 'v1', name: 'Tier A', config: { filter: tierIsA } }])
    );
    renderOpen();
    const picker = await screen.findByLabelText(enText('records.views.label'));
    await waitFor(() => expect(picker).toHaveTextContent('Tier A'));
    fireEvent.change(picker, { target: { value: 'v1' } });
    await waitFor(() =>
      expect(screen.getByTestId('rows')).toHaveTextContent('c1')
    );
    expect((field() as HTMLSelectElement).value).toBe('tier');
    fireEvent.change(picker, { target: { value: '' } });
    expect(screen.getByTestId('active')).toHaveTextContent('false');
  });

  it('shows a save failure and a filter failure', async () => {
    mocks.viewCreate.mockResolvedValue({
      success: false,
      error: 'View name must be 1-80 characters',
    });
    mocks.recordsQuery.mockResolvedValue({
      success: false,
      error: 'Invalid filter: archived attribute',
    });
    renderOpen();
    await waitFor(() => expect(mocks.attributeList).toHaveBeenCalled());
    fireEvent.click(button('records.filter.addCondition'));
    fireEvent.change(value(), { target: { value: 'optA' } });
    fireEvent.click(button('records.filter.apply'));
    expect(await screen.findByText(/archived attribute/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(enText('records.views.name')), {
      target: { value: 'X' },
    });
    fireEvent.click(button('records.views.saveAs'));
    expect(
      await screen.findByText(/View name must be 1-80 characters/)
    ).toBeInTheDocument();
  });

  it('opens the create-field modal and reloads attributes after a create', async () => {
    mocks.attributeCreate.mockResolvedValue(ok(TIER));
    renderOpen();
    await waitFor(() => expect(mocks.attributeList).toHaveBeenCalledTimes(1));
    fireEvent.click(button('records.newField'));
    fireEvent.change(screen.getByLabelText(enText('records.fieldTitle')), {
      target: { value: 'Tier' },
    });
    fireEvent.click(button('records.create'));
    await waitFor(() => expect(mocks.attributeList).toHaveBeenCalledTimes(2));
  });
});
