// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment happy-dom
/**
 * The "Import a file" row and its dialog (Story 93.5): the I/O matrix rows
 * (open, never stacked, closed before import, CSV quartiles, vCard, Esc
 * during import, report → Close, failed → Close → Try again). The shared
 * import flow is replaced by a fake that emits its phases.
 */
import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContactImportPhase } from '../../../../components/BulkImport/ContactImportFlow';

vi.mock('../../../../components/BulkImport/ContactImportFlow', () => ({
  ContactImportFlow: ({
    onPhaseChange,
    onClose,
    csvPercentage,
    exportHintsHeadingLevel,
  }: {
    onPhaseChange: (phase: ContactImportPhase) => void;
    onClose: () => void;
    csvPercentage?: number | null;
    exportHintsHeadingLevel?: number;
  }) => {
    const emit = (phase: ContactImportPhase) => () => onPhaseChange(phase);
    return (
      <div
        data-testid="fake-flow"
        data-percent={String(csvPercentage)}
        data-heading-level={exportHintsHeadingLevel}
      >
        <button
          onClick={emit({ kind: 'importing', format: 'csv', totalRows: 400 })}
        >
          start csv
        </button>
        <button
          onClick={emit({ kind: 'importing', format: 'vcard', fileCount: 2 })}
        >
          start vcard
        </button>
        <button onClick={emit({ kind: 'done', format: 'csv', added: 312 })}>
          done 312
        </button>
        <button onClick={emit({ kind: 'done', format: 'vcard', added: 0 })}>
          done 0
        </button>
        <button
          onClick={emit({ kind: 'failed', format: 'csv', reason: 'boom' })}
        >
          fail
        </button>
        <button onClick={onClose}>report close</button>
      </div>
    );
  },
}));

import { ChoiceRow } from '../../../../components/setup/ChoiceRow';
import { useUIStore } from '../../../../stores/uiStore';
import { getWayInState, resetWaysInSession } from '../waysInSession';
import { useImportFileRow } from '../useImportFileRow';

const KEY = 'onboarding.contacts.importFile';
const announce = vi.fn();

const Harness = ({ storedCount = 0 }: { storedCount?: number | null }) => {
  const { importDialog, ...row } = useImportFileRow({ storedCount, announce });
  return (
    <>
      <ul>
        <ChoiceRow
          id="way-in-importFile"
          title="Import a file"
          detail="A CSV or vCard file."
          {...row}
        />
      </ul>
      {importDialog}
    </>
  );
};

// `hidden`: while the dialog is open Radix hides the rest of the page.
const row = () => screen.getByRole('listitem', { hidden: true });
const primary = () =>
  screen.getByRole('button', { name: 'Import a file', hidden: true });
/** Radix returns focus (`onCloseAutoFocus`) on the next tick. */
const afterCloseFocus = () => waitFor(() => expect(primary()).toHaveFocus());
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const region = () => screen.getByTestId('import-file-dialog-status');
const pressEscape = () =>
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

describe('useImportFileRow + ImportFileDialog (Story 93.5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWaysInSession();
    useUIStore.setState({ modalCount: 0 });
  });
  afterEach(() => {
    useUIStore.setState({ modalCount: 0 });
  });

  it('opens the dialog in its choose state: title, description, export hints at level 3', () => {
    render(<Harness />);
    click('Import a file');

    const dialog = screen.getByRole('dialog', { name: 'Import a file' });
    expect(dialog).toHaveAccessibleDescription(
      'Choose one CSV file or one or more vCard files.'
    );
    expect(screen.getByTestId('fake-flow')).toHaveAttribute(
      'data-heading-level',
      '3'
    );
    expect(screen.getByTestId('import-file-dialog-body')).toHaveAttribute(
      'tabindex',
      '0'
    );
    expect(screen.getByTestId('dialog-close-button')).toBeInTheDocument();
  });

  it('never stacks: does not open while another modal is open', () => {
    useUIStore.setState({ modalCount: 1 });
    render(<Harness />);
    click('Import a file');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closed before importing: row unchanged, focus on the row, no announcement', async () => {
    render(<Harness />);
    click('Import a file');
    pressEscape();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(row()).toHaveAttribute('data-state', 'idle');
    await afterCloseFocus();
    expect(announce).not.toHaveBeenCalled();
  });

  it('CSV import: In progress, close locked, 25/50/75% announced once each', () => {
    const view = render(<Harness storedCount={100} />);
    click('Import a file');
    click('start csv');

    expect(row()).toHaveAttribute('data-state', 'inProgress');
    expect(getWayInState('importFile').status?.words).toBe(
      'In progress: importing your file'
    );
    expect(screen.queryByTestId('dialog-close-button')).not.toBeInTheDocument();
    expect(
      screen.getByTestId('import-file-dialog-lock-notice')
    ).toHaveTextContent(
      'The import is running. You can close this dialog when it finishes.'
    );

    const seen: string[] = [];
    for (const stored of [150, 200, 210, 300, 400, 420]) {
      view.rerender(<Harness storedCount={stored} />);
      const text = region().textContent ?? '';
      if (text && seen[seen.length - 1] !== text) seen.push(text);
    }
    expect(seen).toEqual([
      '25% of the rows imported',
      '50% of the rows imported',
      '75% of the rows imported',
    ]);
    expect(screen.getByTestId('fake-flow')).toHaveAttribute(
      'data-percent',
      '80'
    );
  });

  it('CSV import started while the count is pending: the first count becomes the baseline', () => {
    const view = render(<Harness storedCount={null} />);
    click('Import a file');
    click('start csv');
    expect(screen.getByTestId('fake-flow')).toHaveAttribute(
      'data-percent',
      'null'
    );

    view.rerender(<Harness storedCount={100} />);
    expect(screen.getByTestId('fake-flow')).toHaveAttribute(
      'data-percent',
      '0'
    );
    view.rerender(<Harness storedCount={200} />);
    expect(screen.getByTestId('fake-flow')).toHaveAttribute(
      'data-percent',
      '25'
    );
    expect(region()).toHaveTextContent('25% of the rows imported');
  });

  it('Esc during an import: the dialog stays and the region says why, every time', () => {
    render(<Harness />);
    click('Import a file');
    click('start csv');

    pressEscape();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const first = region().firstElementChild;
    expect(region()).toHaveTextContent(
      'The import is running. You can close this dialog when it finishes.'
    );

    pressEscape();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // A new node, so a screen reader speaks the same line again.
    expect(region().firstElementChild).not.toBe(first);
  });

  it('vCard import: one "importing" announcement', () => {
    render(<Harness />);
    click('Import a file');
    click('start vcard');
    expect(region()).toHaveTextContent('Importing 2 files');
  });

  it('report → Close: row Done with the count, focus on the row, one announcement with Continue', async () => {
    render(<Harness />);
    click('Import a file');
    click('start csv');
    click('done 312');

    expect(row()).toHaveAttribute('data-state', 'done');
    click('report close');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(row()).toHaveTextContent('Done: 312 contacts added');
    await afterCloseFocus();
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith(`${KEY}.announce.addedContinue`, {
      count: 312,
    });
  });

  it('zero added: Done "no new contacts", announced as none added', async () => {
    render(<Harness />);
    click('Import a file');
    click('start vcard');
    click('done 0');
    click('report close');

    expect(row()).toHaveTextContent('Done: no new contacts');
    await afterCloseFocus();
    expect(announce).toHaveBeenCalledWith(
      `${KEY}.announce.noneAdded`,
      undefined
    );
  });

  it('failed → Close: row Failed with "Try again", which reopens a fresh dialog', async () => {
    render(<Harness />);
    click('Import a file');
    click('start csv');
    click('fail');
    // Not importing any more: the close button is back.
    fireEvent.click(screen.getByTestId('dialog-close-button'));

    expect(row()).toHaveAttribute('data-state', 'failed');
    expect(row()).toHaveTextContent(
      'Failed: the import did not finish. Contacts already added are kept.'
    );
    await afterCloseFocus();
    expect(announce).toHaveBeenCalledWith(`${KEY}.announce.failed`, undefined);

    click('Try again');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      screen.queryByTestId('import-file-dialog-lock-notice')
    ).not.toBeInTheDocument();
  });

  it('re-activating a Done row opens a fresh dialog; closing it keeps Done', async () => {
    render(<Harness />);
    click('Import a file');
    click('start csv');
    click('done 312');
    click('report close');
    await afterCloseFocus();

    click('Import a file');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByTestId('dialog-close-button')).toBeInTheDocument();
    act(() => {
      pressEscape();
    });
    expect(row()).toHaveTextContent('Done: 312 contacts added');
    await afterCloseFocus();
    expect(announce).toHaveBeenCalledTimes(1);
  });
});
