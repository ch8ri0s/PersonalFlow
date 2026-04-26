import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import UserProfilePanel from '../../../../../src/renderer/src/components/settings/panels/UserProfilePanel';
import type { UserEmail } from '../../../../../src/renderer/src/hooks/app/useUserProfile';

function makeProfile(
  overrides: {
    name?: string;
    email?: string;
    avatarPath?: string;
    emails?: UserEmail[];
    region?: string;
  } = {}
) {
  return {
    name: 'Olivier Dupont',
    email: 'olivier@example.com',
    avatarPath: '',
    emails: [
      {
        id: 'e1',
        address: 'olivier@example.com',
        type: 'work',
        isPrimary: true,
      } satisfies UserEmail,
    ],
    region: '',
    ...overrides,
  };
}

type PanelHandlers = {
  onProfileChange: ReturnType<typeof vi.fn>;
  onAvatarUpload: ReturnType<typeof vi.fn>;
  onRegionChange: ReturnType<typeof vi.fn>;
  onAddEmail: ReturnType<typeof vi.fn>;
  onUpdateEmail: ReturnType<typeof vi.fn>;
  onRemoveEmail: ReturnType<typeof vi.fn>;
};

function makeHandlers(): PanelHandlers {
  return {
    onProfileChange: vi.fn(),
    onAvatarUpload: vi.fn(),
    onRegionChange: vi.fn(),
    onAddEmail: vi.fn().mockResolvedValue(undefined),
    onUpdateEmail: vi.fn().mockResolvedValue(undefined),
    onRemoveEmail: vi.fn().mockResolvedValue(undefined),
  };
}

describe('UserProfilePanel', () => {
  let handlers: PanelHandlers;

  beforeEach(() => {
    handlers = makeHandlers();
  });

  // Identity header
  it('renders name and primary email in the header', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    expect(screen.getByText('Olivier Dupont')).toBeInTheDocument();
    expect(
      screen.getAllByText('olivier@example.com').length
    ).toBeGreaterThanOrEqual(1);
  });

  it('renders avatar fallback initials from the display name', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    expect(screen.getByText('OD')).toBeInTheDocument();
  });

  it('shows default name and "no email" when profile is empty', () => {
    render(
      <UserProfilePanel
        profile={makeProfile({ name: '', email: '', emails: [] })}
        {...handlers}
      />
    );
    expect(screen.getByText('User')).toBeInTheDocument();
    expect(screen.getByText('No email set')).toBeInTheDocument();
  });

  // Name editing
  it('calls onProfileChange when the display name is edited and blurred', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    const nameInput = screen.getByTestId('user-profile-panel-name-input');
    fireEvent.change(nameInput, { target: { value: 'New Name' } });
    fireEvent.blur(nameInput);
    expect(handlers.onProfileChange).toHaveBeenCalledWith({ name: 'New Name' });
  });

  it('does not call onProfileChange when the display name is unchanged', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    fireEvent.blur(screen.getByTestId('user-profile-panel-name-input'));
    expect(handlers.onProfileChange).not.toHaveBeenCalled();
  });

  // Avatar upload
  it('renders and fires the avatar upload callback', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    fireEvent.click(
      screen.getByTestId('user-profile-panel-avatar-upload-button')
    );
    expect(handlers.onAvatarUpload).toHaveBeenCalledTimes(1);
  });

  it('omits the avatar upload button when the handler is not provided', () => {
    const { onAvatarUpload: _ignored, ...rest } = handlers;
    render(<UserProfilePanel profile={makeProfile()} {...rest} />);
    expect(
      screen.queryByTestId('user-profile-panel-avatar-upload-button')
    ).not.toBeInTheDocument();
  });

  // Emails section
  it('renders one row per email with the primary one marked', () => {
    const profile = makeProfile({
      emails: [
        {
          id: 'a',
          address: 'a@example.com',
          type: 'work',
          isPrimary: true,
        },
        {
          id: 'b',
          address: 'b@example.com',
          type: 'personal',
          isPrimary: false,
        },
      ],
    });
    render(<UserProfilePanel profile={profile} {...handlers} />);
    expect(
      screen.getByTestId('user-profile-panel-emails-row-a')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('user-profile-panel-emails-row-b')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('user-profile-panel-emails-primary-a')
    ).toBeDisabled();
    expect(
      screen.getByTestId('user-profile-panel-emails-primary-b')
    ).not.toBeDisabled();
  });

  it('shows the empty-state message when the user has no emails yet', () => {
    render(
      <UserProfilePanel profile={makeProfile({ emails: [] })} {...handlers} />
    );
    expect(
      screen.getByTestId('user-profile-panel-emails-empty')
    ).toBeInTheDocument();
  });

  it('calls onAddEmail with the typed address when the add button is clicked', async () => {
    render(
      <UserProfilePanel profile={makeProfile({ emails: [] })} {...handlers} />
    );
    const input = screen.getByTestId('user-profile-panel-emails-add-input');
    fireEvent.change(input, { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByTestId('user-profile-panel-emails-add-button'));
    await waitFor(() => {
      expect(handlers.onAddEmail).toHaveBeenCalledWith({
        address: 'new@example.com',
        isPrimary: true, // first email auto-promoted
      });
    });
  });

  it('shows an inline error and skips onAddEmail for an invalid address', async () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    const input = screen.getByTestId('user-profile-panel-emails-add-input');
    fireEvent.change(input, { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByTestId('user-profile-panel-emails-add-button'));
    expect(
      screen.getByTestId('user-profile-panel-emails-add-error')
    ).toBeInTheDocument();
    expect(handlers.onAddEmail).not.toHaveBeenCalled();
  });

  it('calls onUpdateEmail when an address is edited and blurred', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    const input = screen.getByTestId('user-profile-panel-emails-input-e1');
    fireEvent.change(input, { target: { value: 'renamed@example.com' } });
    fireEvent.blur(input);
    expect(handlers.onUpdateEmail).toHaveBeenCalledWith({
      id: 'e1',
      address: 'renamed@example.com',
    });
  });

  it('calls onUpdateEmail({isPrimary: true}) when a non-primary row is promoted', () => {
    const profile = makeProfile({
      emails: [
        { id: 'a', address: 'a@example.com', type: 'work', isPrimary: true },
        {
          id: 'b',
          address: 'b@example.com',
          type: 'personal',
          isPrimary: false,
        },
      ],
    });
    render(<UserProfilePanel profile={profile} {...handlers} />);
    fireEvent.click(screen.getByTestId('user-profile-panel-emails-primary-b'));
    expect(handlers.onUpdateEmail).toHaveBeenCalledWith({
      id: 'b',
      isPrimary: true,
    });
  });

  it('calls onRemoveEmail when the trash button is clicked', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    fireEvent.click(screen.getByTestId('user-profile-panel-emails-remove-e1'));
    expect(handlers.onRemoveEmail).toHaveBeenCalledWith('e1');
  });

  // Region section
  it('renders the region selector with the current preference', () => {
    render(
      <UserProfilePanel profile={makeProfile({ region: 'CH' })} {...handlers} />
    );
    const select = screen.getByTestId(
      'user-profile-panel-region-select'
    ) as HTMLSelectElement;
    expect(select.value).toBe('CH');
  });

  it('calls onRegionChange when the user picks a country', () => {
    render(<UserProfilePanel profile={makeProfile()} {...handlers} />);
    const select = screen.getByTestId(
      'user-profile-panel-region-select'
    ) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'FR' } });
    expect(handlers.onRegionChange).toHaveBeenCalledWith('FR');
  });

  // Saving indicator
  it('disables the name input and shows the saving indicator when saving', () => {
    render(<UserProfilePanel profile={makeProfile()} saving {...handlers} />);
    expect(screen.getByTestId('user-profile-panel-name-input')).toBeDisabled();
    expect(screen.getByText('Saving...')).toBeInTheDocument();
  });

  // Data-testid propagation
  it('uses a custom data-testid prefix', () => {
    render(
      <UserProfilePanel
        profile={makeProfile()}
        {...handlers}
        data-testid="custom-profile"
      />
    );
    expect(screen.getByTestId('custom-profile')).toBeInTheDocument();
    expect(screen.getByTestId('custom-profile-header')).toBeInTheDocument();
    expect(screen.getByTestId('custom-profile-name-input')).toBeInTheDocument();
    expect(
      screen.getByTestId('custom-profile-emails-section')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('custom-profile-region-section')
    ).toBeInTheDocument();
  });
});
