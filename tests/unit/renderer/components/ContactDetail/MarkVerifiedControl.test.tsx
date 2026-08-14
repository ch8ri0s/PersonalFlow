// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 55.1 AC5 — the explicit "Mark verified" UI affordance.
 *
 * Covers both halves of the control:
 *   1. `EntityMetadataCard` renders the Last verified block + an accessible
 *      "Mark verified" button (aria-label, i18n key with default) that invokes
 *      `onMarkVerified` and disables while a request is in flight.
 *   2. `ContactInfoTab.handleMarkVerified` calls the real IPC client
 *      (`contactEntityClient.markVerified({ id })`) and folds the returned
 *      `lastVerifiedAt` back into the contact state.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EntityMetadataCard } from '../../../../../src/renderer/src/components/shared/EntityMetadataCard';

// ── ContactInfoTab collaborator mocks (only the verified path is under test) ──
const markVerifiedMock = vi.hoisted(() => vi.fn());
const toastSuccessMock = vi.hoisted(() => vi.fn());
const toastErrorMock = vi.hoisted(() => vi.fn());

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  contactEntityClient: { markVerified: markVerifiedMock },
}));
vi.mock('../../../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => ({ success: toastSuccessMock, error: toastErrorMock }),
}));
vi.mock(
  '../../../../../src/renderer/src/hooks/contacts/useContactInlineEdit',
  () => ({ useContactInlineEdit: () => ({ updateField: vi.fn() }) })
);
vi.mock(
  '../../../../../src/renderer/src/components/ContactMethods',
  () => ({ ContactMethodsList: () => <div data-testid="contact-methods" /> })
);
vi.mock(
  '../../../../../src/renderer/src/components/ContactDetail/components/TagsDisplay',
  () => ({ TagsDisplay: () => <div data-testid="tags-display" /> })
);
vi.mock('../../../../../src/renderer/src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { ContactInfoTab } from '../../../../../src/renderer/src/components/ContactDetail/tabs/ContactInfoTab';

describe('EntityMetadataCard — Mark verified affordance (Story 55.1 AC5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the Last verified block with "Never verified" for a null timestamp', () => {
    render(
      <EntityMetadataCard
        createdAt="2026-01-01T00:00:00Z"
        updatedAt="2026-06-01T00:00:00Z"
        lastVerifiedAt={null}
        onMarkVerified={vi.fn()}
        data-testid="metadata-card"
      />
    );
    expect(screen.getByTestId('metadata-card-verified')).toBeInTheDocument();
    expect(screen.getByText('Never verified')).toBeInTheDocument();
  });

  it('renders an accessible Mark verified button (visible text + aria-label) that fires onMarkVerified', () => {
    const onMarkVerified = vi.fn();
    render(
      <EntityMetadataCard
        lastVerifiedAt={null}
        onMarkVerified={onMarkVerified}
        data-testid="metadata-card"
      />
    );

    const button = screen.getByRole('button', { name: 'Mark verified' });
    expect(button).toHaveAttribute('aria-label', 'Mark verified');
    expect(button).toBe(screen.getByTestId('metadata-card-mark-verified'));

    fireEvent.click(button);
    expect(onMarkVerified).toHaveBeenCalledTimes(1);
  });

  it('disables the button while isVerifying and never fires the callback', () => {
    const onMarkVerified = vi.fn();
    render(
      <EntityMetadataCard
        lastVerifiedAt={null}
        onMarkVerified={onMarkVerified}
        isVerifying={true}
        data-testid="metadata-card"
      />
    );
    const button = screen.getByRole('button', { name: 'Mark verified' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onMarkVerified).not.toHaveBeenCalled();
  });

  it('does not render the verified block at all when onMarkVerified is absent', () => {
    render(
      <EntityMetadataCard lastVerifiedAt={null} data-testid="metadata-card" />
    );
    expect(
      screen.queryByTestId('metadata-card-verified')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Mark verified' })
    ).not.toBeInTheDocument();
  });
});

describe('ContactInfoTab — Mark verified wiring (Story 55.1 AC5)', () => {
  const contact = {
    id: 'contact-123',
    firstName: 'Jane',
    lastName: 'Doe',
    emails: [],
    phones: [],
    meetingIds: [],
    tags: [],
    lastVerifiedAt: null,
  } as any;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls contactEntityClient.markVerified({ id }) and folds lastVerifiedAt into contact state', async () => {
    markVerifiedMock.mockResolvedValue({
      success: true,
      data: { lastVerifiedAt: '2026-07-12T00:00:00.000Z' },
    });
    const setContact = vi.fn();

    render(
      <ContactInfoTab
        contact={contact}
        setContact={setContact}
        contactId="contact-123"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mark verified' }));

    await waitFor(() =>
      expect(markVerifiedMock).toHaveBeenCalledWith({ id: 'contact-123' })
    );
    await waitFor(() => expect(toastSuccessMock).toHaveBeenCalled());

    // The state updater stamps the RETURNED lastVerifiedAt (not a local clock).
    const updater = setContact.mock.calls.at(-1)![0];
    expect(updater(contact)).toEqual({
      ...contact,
      lastVerifiedAt: '2026-07-12T00:00:00.000Z',
    });
    expect(toastErrorMock).not.toHaveBeenCalled();
  });

  it('surfaces an error toast (and no state update) when the IPC call fails', async () => {
    markVerifiedMock.mockResolvedValue({ success: false, error: 'nope' });
    const setContact = vi.fn();

    render(
      <ContactInfoTab
        contact={contact}
        setContact={setContact}
        contactId="contact-123"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mark verified' }));

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalled());
    expect(setContact).not.toHaveBeenCalled();
    expect(toastSuccessMock).not.toHaveBeenCalled();
  });
});
