/**
 * @vitest-environment happy-dom
 *
 * Story 90.1 — vCard branch: file list → duplicate options → importing →
 * report, and the failure reason with "Try again".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VCardImportFlow } from '../../../../src/renderer/src/components/BulkImport/VCardImportFlow';
import { fileToBase64 } from '../../../../src/renderer/src/components/BulkImport/hooks/useVCardImport';

const invoke = () => window.kg.invoke as ReturnType<typeof vi.fn>;

const vcf = (name: string, text = 'BEGIN:VCARD\r\nEND:VCARD\r\n') =>
  new File([text], name);

function renderFlow(files: File[], overrides: Record<string, unknown> = {}) {
  const props = {
    files,
    onFilesChange: vi.fn(),
    onExit: vi.fn(),
    onViewContacts: vi.fn(),
    ...overrides,
  };
  render(<VCardImportFlow {...props} />);
  return props;
}

const report = {
  added: 2,
  merged: 1,
  skipped: 0,
  files: [
    { index: 0, name: 'a.vcf', status: 'read', contact_count: 3 },
    { index: 1, name: 'empty.vcf', status: 'no_contacts', contact_count: 0 },
    { index: 2, name: 'a.vcf', status: 'duplicate', contact_count: 0 },
    { index: 3, name: 'big.vcf', status: 'rejected', contact_count: 0 },
  ],
  not_imported: [
    {
      file_index: 0,
      file: 'a.vcf',
      position: 4,
      name: 'Book club',
      reason: 'group',
    },
    {
      file_index: 0,
      file: 'a.vcf',
      position: 5,
      name: null,
      reason: 'no_name',
    },
  ],
};

describe('VCardImportFlow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('focuses the heading of each view as it appears', async () => {
    let resolve!: (value: unknown) => void;
    invoke().mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderFlow([vcf('a.vcf')]);
    expect(
      screen.getByRole('heading', { name: 'Import vCard Files' })
    ).toHaveFocus();

    fireEvent.click(screen.getByTestId('vcard-import-start'));
    const importing = await screen.findByRole('heading', {
      name: 'Importing contacts from 1 file…',
    });
    // Focus moves in an effect after the view renders: wait for it.
    await waitFor(() => expect(importing).toHaveFocus());

    resolve({ success: false, error: 'nope' });
    const failed = await screen.findByRole('heading', {
      name: 'The import did not finish',
    });
    await waitFor(() => expect(failed).toHaveFocus());
  });

  it('keys same-named chosen files apart', () => {
    const files = [vcf('same.vcf'), vcf('same.vcf')];
    const props = renderFlow(files);
    const buttons = screen.getAllByRole('button', { name: 'Remove same.vcf' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]!);
    expect(props.onFilesChange).toHaveBeenCalledWith([files[0]]);
  });

  it('lists the chosen files with a named remove button each', () => {
    const files = [vcf('a.vcf'), vcf('b.vcf')];
    const props = renderFlow(files);

    expect(screen.getByText('2 files chosen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove b.vcf' }));
    expect(props.onFilesChange).toHaveBeenCalledWith([files[0]]);
    expect(props.onExit).not.toHaveBeenCalled();
  });

  it('exits to the chooser when the last file is removed', () => {
    const props = renderFlow([vcf('a.vcf')]);
    fireEvent.click(screen.getByRole('button', { name: 'Remove a.vcf' }));
    expect(props.onFilesChange).not.toHaveBeenCalled();
    expect(props.onExit).toHaveBeenCalledTimes(1);
  });

  it('offers the three duplicate options with format-neutral copy', () => {
    renderFlow([vcf('a.vcf')]);
    expect(
      screen.getByTestId('import-options-panel-duplicate-skip')
    ).toBeChecked();
    expect(
      screen.getByRole('group', { name: 'Duplicate Handling' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Existing contacts are updated with the data from the file. Fields the file leaves empty are kept.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/CSV/)).not.toBeInTheDocument();
  });

  it('sends base64 files with the chosen mode and shows the report', async () => {
    let resolve!: (value: unknown) => void;
    invoke().mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderFlow([vcf('a.vcf', 'BEGIN:VCARD\r\nFN:Zoë\r\nEND:VCARD\r\n')]);

    fireEvent.click(
      screen.getByTestId('import-options-panel-duplicate-update')
    );
    fireEvent.click(screen.getByTestId('vcard-import-start'));

    const busy = await screen.findByTestId('vcard-importing');
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toHaveTextContent('Importing contacts from 1 file…');

    expect(invoke()).toHaveBeenCalledWith('bulk-import:import-vcard', {
      files: [
        {
          name: 'a.vcf',
          content_base64: Buffer.from(
            'BEGIN:VCARD\r\nFN:Zoë\r\nEND:VCARD\r\n',
            'utf8'
          ).toString('base64'),
        },
      ],
      duplicate_handling: 'update',
    });

    resolve({ success: true, data: report });

    const counts = await screen.findByTestId('vcard-report-counts');
    expect(counts).toHaveTextContent('2 contacts added');
    expect(counts).toHaveTextContent('1 contact merged');
    expect(counts).toHaveTextContent(
      '0 contacts skipped because they already exist'
    );
    expect(screen.getByTestId('vcard-report-files')).toHaveTextContent(
      'empty.vcf: no contacts found'
    );
    expect(screen.getByTestId('vcard-report-files')).toHaveTextContent(
      'a.vcf: same file chosen twice, imported once'
    );
    expect(screen.getByTestId('vcard-report-files')).toHaveTextContent(
      'big.vcf: the file could not be read'
    );
    // The report is a labelled section, not a live region read out whole.
    const reportRegion = screen.getByTestId('vcard-report');
    expect(reportRegion.tagName).toBe('SECTION');
    expect(reportRegion).toHaveAccessibleName('Import finished');
    expect(
      screen.getByRole('heading', { name: 'Import finished', level: 2 })
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Import finished' })
      ).toHaveFocus()
    );
    const list = screen.getByTestId('vcard-report-not-imported');
    expect(list.tagName).toBe('UL');
    expect(list.querySelectorAll('li')).toHaveLength(2);
    expect(list).toHaveTextContent(
      'Book club in a.vcf: groups are not imported'
    );
    expect(list).toHaveTextContent(
      'Entry 5 in a.vcf: no name, email or phone number'
    );
    expect(screen.getByText('2 entries were not imported')).toBeInTheDocument();
    expect(
      screen.getByText('Photos and groups are not imported.')
    ).toBeInTheDocument();
  });

  it('shows the failure reason as an alert and retries with the same files', async () => {
    invoke()
      .mockResolvedValueOnce({ success: false, error: 'database is locked' })
      .mockResolvedValueOnce({
        success: true,
        data: { ...report, not_imported: [] },
      });
    renderFlow([vcf('a.vcf')]);

    fireEvent.click(screen.getByTestId('vcard-import-start'));
    // Only the reason is the live alert; the focused heading sits outside it,
    // so the title is not announced twice.
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('database is locked');
    expect(alert).not.toHaveTextContent('The import did not finish');
    await waitFor(() =>
      expect(
        screen.getByRole('heading', {
          name: 'The import did not finish',
          level: 2,
        })
      ).toHaveFocus()
    );

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('vcard-report');
    expect(invoke()).toHaveBeenCalledTimes(2);
  });

  it('leaves the report through "View contacts" and "Import more files"', async () => {
    invoke().mockResolvedValueOnce({ success: true, data: report });
    const props = renderFlow([vcf('a.vcf')]);
    fireEvent.click(screen.getByTestId('vcard-import-start'));
    await screen.findByTestId('vcard-report');

    fireEvent.click(screen.getByRole('button', { name: 'View contacts' }));
    expect(props.onViewContacts).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Import more files' }));
    expect(props.onExit).toHaveBeenCalledTimes(1);
  });

  it('goes back from the file list', () => {
    const props = renderFlow([vcf('a.vcf')]);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(props.onExit).toHaveBeenCalledTimes(1);
  });
});

describe('fileToBase64', () => {
  it('encodes bytes beyond one chunk without overflowing', async () => {
    const bytes = new Uint8Array(100_000).map((_, i) => i % 256);
    const encoded = await fileToBase64(new File([bytes], 'big.vcf'));
    expect(Buffer.from(encoded, 'base64').equals(Buffer.from(bytes))).toBe(
      true
    );
  });

  it('Story 93.5: reports each status and, with onClose, offers Close only', async () => {
    invoke().mockResolvedValueOnce({ success: true, data: report });
    const onStatusChange = vi.fn();
    const onClose = vi.fn();
    renderFlow([vcf('a.vcf'), vcf('b.vcf')], {
      onViewContacts: undefined,
      onClose,
      onStatusChange,
    });

    fireEvent.click(screen.getByTestId('vcard-import-start'));
    const close = await screen.findByTestId('vcard-import-close');
    expect(onStatusChange.mock.calls.map(([s]) => s.status)).toEqual([
      'importing',
      'done',
    ]);
    expect(onStatusChange.mock.calls[1][0].report.added).toBe(2);
    expect(
      screen.queryByRole('button', { name: 'View contacts' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Import more files' })
    ).not.toBeInTheDocument();
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
