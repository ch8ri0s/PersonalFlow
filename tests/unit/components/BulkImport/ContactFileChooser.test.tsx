/**
 * @vitest-environment happy-dom
 *
 * Story 90.1 — contact file chooser: a real button, one CSV or many vCards,
 * and an announced inline message for anything else (nothing is sent).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ContactFileChooser } from '../../../../src/renderer/src/components/BulkImport/ContactFileChooser';
import {
  classifyChosenFiles,
  VCARD_MAX_TOTAL_BYTES,
} from '../../../../src/renderer/src/components/BulkImport/hooks/useContactFileChooser';

const file = (name: string, content = 'x') => new File([content], name);

function choose(files: File[]) {
  fireEvent.change(screen.getByTestId('csv-upload-zone-input'), {
    target: { files },
  });
}

describe('classifyChosenFiles', () => {
  it('routes one CSV and one-or-more vCards', () => {
    const csv = file('people.csv');
    expect(classifyChosenFiles([csv])).toEqual({ kind: 'csv', file: csv });
    const vcfs = [file('a.vcf'), file('b.VCF'), file('c.vcard')];
    expect(classifyChosenFiles(vcfs)).toEqual({ kind: 'vcard', files: vcfs });
    expect(classifyChosenFiles([])).toBeNull();
  });

  it('refuses mixed, wrong-type, several CSVs, too many and too large files', () => {
    expect(classifyChosenFiles([file('a.csv'), file('b.vcf')])).toEqual({
      kind: 'error',
      error: { reason: 'mixed' },
    });
    expect(classifyChosenFiles([file('notes.txt')])).toEqual({
      kind: 'error',
      error: { reason: 'wrongType', fileName: 'notes.txt' },
    });
    expect(classifyChosenFiles([file('a.csv'), file('b.csv')])).toEqual({
      kind: 'error',
      error: { reason: 'multipleCsv' },
    });
    const many = Array.from({ length: 51 }, (_, i) => file(`${i}.vcf`));
    expect(classifyChosenFiles(many)).toEqual({
      kind: 'error',
      error: { reason: 'tooManyFiles' },
    });
    const half = () => {
      const f = file('half.vcf');
      Object.defineProperty(f, 'size', { value: VCARD_MAX_TOTAL_BYTES / 2 });
      return f;
    };
    expect(classifyChosenFiles([half(), half()])).toMatchObject({
      kind: 'vcard',
    });
    expect(classifyChosenFiles([half(), half(), file('one-more.vcf')])).toEqual(
      { kind: 'error', error: { reason: 'vcardTotalTooLarge' } }
    );
    expect(classifyChosenFiles([file('empty.csv', '')])).toEqual({
      kind: 'error',
      error: { reason: 'emptyCsv', fileName: 'empty.csv' },
    });
  });
});

describe('ContactFileChooser', () => {
  const onCsvSelected = vi.fn();
  const onVCardsSelected = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    render(
      <ContactFileChooser
        onCsvSelected={onCsvSelected}
        onVCardsSelected={onVCardsSelected}
      />
    );
  });

  it('offers a real "Choose files" button that opens the multi-file input', () => {
    const input = screen.getByTestId('csv-upload-zone-input');
    expect(input).toHaveAttribute('multiple');
    expect(input).toHaveAttribute('accept', expect.stringContaining('.vcf'));
    const click = vi.spyOn(input, 'click');
    fireEvent.click(screen.getByRole('button', { name: 'Choose files' }));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('sends one CSV to the CSV flow', () => {
    const csv = file('people.csv');
    choose([csv]);
    expect(onCsvSelected).toHaveBeenCalledWith(csv);
    expect(onVCardsSelected).not.toHaveBeenCalled();
  });

  it('sends vCards to the vCard flow, also when dropped', () => {
    const vcfs = [file('a.vcf'), file('b.vcf')];
    fireEvent.drop(screen.getByTestId('csv-upload-zone-dropzone'), {
      dataTransfer: { files: vcfs },
    });
    expect(onVCardsSelected).toHaveBeenCalledWith(vcfs);
  });

  it('announces a wrong type inline and sends nothing', () => {
    choose([file('notes.txt')]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'notes.txt is not a CSV or vCard file. Choose a .csv or .vcf file.'
    );
    expect(onCsvSelected).not.toHaveBeenCalled();
    expect(onVCardsSelected).not.toHaveBeenCalled();
  });

  it('announces a CSV + vCard mix and two CSVs', () => {
    choose([file('a.csv'), file('b.vcf')]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose either one CSV file or vCard files, not both at once.'
    );
    choose([file('a.csv'), file('b.csv')]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Choose one CSV file at a time.'
    );
    expect(onCsvSelected).not.toHaveBeenCalled();
  });

  it('clears the message after a valid choice', () => {
    choose([file('notes.txt')]);
    choose([file('a.vcf')]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ContactFileChooser while a CSV uploads', () => {
  it('ignores dropped files', () => {
    const onCsvSelected = vi.fn();
    const onVCardsSelected = vi.fn();
    render(
      <ContactFileChooser
        onCsvSelected={onCsvSelected}
        onVCardsSelected={onVCardsSelected}
        isUploading
      />
    );
    fireEvent.drop(screen.getByTestId('csv-upload-zone-dropzone'), {
      dataTransfer: { files: [file('a.vcf')] },
    });
    expect(onVCardsSelected).not.toHaveBeenCalled();
    expect(onCsvSelected).not.toHaveBeenCalled();
  });
});

describe('ContactFileChooser upload state', () => {
  it('shows the CSV upload error as an alert and disables the button while parsing', () => {
    render(
      <ContactFileChooser
        onCsvSelected={vi.fn()}
        onVCardsSelected={vi.fn()}
        isUploading
        uploadError="File too large"
      />
    );
    expect(screen.getByTestId('csv-upload-zone-error')).toHaveAttribute(
      'role',
      'alert'
    );
    expect(screen.getByTestId('csv-upload-zone-error')).toHaveTextContent(
      'File too large'
    );
    expect(screen.getByRole('button', { name: 'Choose files' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Reading the CSV file…'
    );
  });
});

describe('ContactFileChooser — errors describe "Choose files" (Story 93.5)', () => {
  const describedBy = () =>
    (
      screen
        .getByTestId('contact-file-chooser-button')
        .getAttribute('aria-describedby') ?? ''
    ).split(' ');

  it('a wrong type adds the inline alert to the button description; the chooser stays', () => {
    render(
      <ContactFileChooser onCsvSelected={vi.fn()} onVCardsSelected={vi.fn()} />
    );
    expect(describedBy()).toEqual([
      'contact-file-chooser-formats',
      'contact-file-chooser-limits',
    ]);

    choose([file('notes.txt')]);
    const alert = screen.getByTestId('contact-file-chooser-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(describedBy()).toContain(alert.id);
    expect(screen.getByTestId('contact-file-chooser-button')).toBeEnabled();
  });

  it('a failed CSV upload is described too', () => {
    render(
      <ContactFileChooser
        onCsvSelected={vi.fn()}
        onVCardsSelected={vi.fn()}
        uploadError="Failed to parse CSV file"
      />
    );
    expect(describedBy()).toContain(
      screen.getByTestId('csv-upload-zone-error').id
    );
  });
});
