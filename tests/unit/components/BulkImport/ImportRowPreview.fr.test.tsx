/**
 * @vitest-environment happy-dom
 *
 * DW-1132 review: in the French UI the preview's row problems and its notes
 * read in French, not in main's English validation messages.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { ImportRowPreview } from '../../../../src/renderer/src/components/BulkImport/components/ImportRowPreview';
import type { PreviewRow } from '../../../../src/renderer/src/components/BulkImport/importPreview';

vi.mock('react-i18next', async () =>
  (await import('../../../helpers/realI18nMock')).realI18nModule('fr')
);

const invalidEmailRow: PreviewRow = {
  rowNumber: 3,
  name: 'Ada Lovelace',
  email: 'not-an-email',
  action: 'error',
  match: null,
  sameAsRow: null,
  errors: [
    {
      rowNumber: 3,
      fieldName: 'email',
      errorType: 'invalid_format',
      errorMessage: 'Email must contain an @ symbol',
    },
  ],
  warnings: [],
  repeatedInFile: false,
};

describe('ImportRowPreview in French (DW-1132 review)', () => {
  it('shows a known row problem and the in-file note in French', () => {
    render(<ImportRowPreview rows={[invalidEmailRow]} />);
    const outcome = screen.getByTestId('import-preview-outcome-3');
    expect(outcome).toHaveTextContent('l’adresse e-mail n’est pas valide');
    expect(outcome).not.toHaveTextContent('Email must contain');
    expect(screen.getByTestId('import-preview-in-file-note')).toHaveTextContent(
      'quasi-doublons'
    );
  });
});
