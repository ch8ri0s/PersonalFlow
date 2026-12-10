// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 89.2 (AD-31): the contact form's LinkedIn URL field stays editable
 * (FR-L10); only the LinkedIn search button goes while LinkedIn is hidden.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { UseStreamlinedContactFormReturn } from '../../../../src/renderer/src/hooks/domain/useStreamlinedContactForm';

const { mockSearch } = vi.hoisted(() => ({ mockSearch: vi.fn() }));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  linkedinClient: {
    searchWithManualSelection: (...args: unknown[]) => mockSearch(...args),
  },
}));
vi.mock('../../../../src/renderer/src/hooks', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useContactTags: () => ({ availableTags: [], isLoadingTags: false }),
}));

import { StreamlinedContactAdvanced } from '../../../../src/renderer/src/components/contact/StreamlinedContactAdvanced';
import {
  resetHiddenSourcesForTests,
  setHiddenSourcesForTests,
} from '../../../../src/renderer/src/hooks/app/useHiddenSources';

const updateFormField = vi.fn();
const formHook = {
  formData: {
    firstName: 'Ada',
    lastName: 'Lovelace',
    companyName: '',
    linkedinUrl: 'https://www.linkedin.com/in/ada',
    tags: [],
  },
  workflowOptions: { skipDuplicateCheck: false },
  updateFormField,
  updateWorkflowOption: vi.fn(),
} as unknown as UseStreamlinedContactFormReturn;

describe('StreamlinedContactAdvanced — hidden sources (Story 89.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    resetHiddenSourcesForTests();
  });

  it('keeps the LinkedIn URL editable but offers no search while LinkedIn is hidden', () => {
    setHiddenSourcesForTests(['gmail', 'linkedin', 'calendar', 'outlook']);
    render(<StreamlinedContactAdvanced formHook={formHook} />);

    const field = screen.getByLabelText('LinkedIn URL');
    expect(field).not.toBeDisabled();
    fireEvent.change(field, {
      target: { value: 'https://www.linkedin.com/in/ada-l' },
    });
    expect(updateFormField).toHaveBeenCalledWith(
      'linkedinUrl',
      'https://www.linkedin.com/in/ada-l'
    );
    expect(screen.queryByTestId('linkedin-search-button')).toBeNull();
  });

  it('offers the search while the list is inactive', () => {
    setHiddenSourcesForTests([]);
    render(<StreamlinedContactAdvanced formHook={formHook} />);

    fireEvent.click(screen.getByTestId('linkedin-search-button'));
    expect(mockSearch).toHaveBeenCalledWith({ query: 'Ada Lovelace' });
  });
});
