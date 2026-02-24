import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import UserProfilePanel from '../../../../../src/renderer/src/components/settings/panels/UserProfilePanel';

const mockProfile = {
  name: 'Olivier Dupont',
  email: 'olivier@example.com',
  avatarPath: '',
};

const emptyProfile = {
  name: '',
  email: '',
  avatarPath: '',
};

describe('UserProfilePanel', () => {
  let mockOnProfileChange: ReturnType<typeof vi.fn>;
  let mockOnAvatarUpload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockOnProfileChange = vi.fn();
    mockOnAvatarUpload = vi.fn();
  });

  // AC1: View Profile Information
  it('renders profile with name and avatar placeholder', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    expect(screen.getByText('User Profile')).toBeInTheDocument();
    expect(screen.getByText('Manage your profile information')).toBeInTheDocument();
    expect(screen.getByText('Olivier Dupont')).toBeInTheDocument();
    expect(screen.getByText('olivier@example.com')).toBeInTheDocument();
  });

  it('renders avatar with correct initials', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    // Avatar fallback should show "OD" for "Olivier Dupont"
    expect(screen.getByText('OD')).toBeInTheDocument();
  });

  it('renders single initial for single name', () => {
    render(
      <UserProfilePanel
        profile={{ ...mockProfile, name: 'Olivier' }}
        onProfileChange={mockOnProfileChange}
      />
    );

    expect(screen.getByText('O')).toBeInTheDocument();
  });

  // AC2: Edit Profile Name
  it('renders name input with current value', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    const nameInput = screen.getByTestId('user-profile-panel-name-input');
    expect(nameInput).toHaveValue('Olivier Dupont');
  });

  it('calls onProfileChange when name is edited and blurred', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    const nameInput = screen.getByTestId('user-profile-panel-name-input');
    fireEvent.change(nameInput, { target: { value: 'New Name' } });
    fireEvent.blur(nameInput);

    expect(mockOnProfileChange).toHaveBeenCalledWith({ name: 'New Name' });
  });

  it('calls onProfileChange when name is edited and Enter is pressed', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    const nameInput = screen.getByTestId('user-profile-panel-name-input');
    fireEvent.change(nameInput, { target: { value: 'Enter Name' } });
    fireEvent.keyDown(nameInput, { key: 'Enter' });

    expect(mockOnProfileChange).toHaveBeenCalledWith({ name: 'Enter Name' });
  });

  it('does not call onProfileChange if name unchanged on blur', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    const nameInput = screen.getByTestId('user-profile-panel-name-input');
    fireEvent.blur(nameInput);

    expect(mockOnProfileChange).not.toHaveBeenCalled();
  });

  // AC3: Avatar upload trigger
  it('renders avatar upload button when onAvatarUpload provided', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
        onAvatarUpload={mockOnAvatarUpload}
      />
    );

    const uploadButton = screen.getByTestId('user-profile-panel-avatar-upload-button');
    expect(uploadButton).toBeInTheDocument();
  });

  it('does not render avatar upload button when onAvatarUpload not provided', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    expect(screen.queryByTestId('user-profile-panel-avatar-upload-button')).not.toBeInTheDocument();
  });

  it('calls onAvatarUpload when avatar button clicked', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
        onAvatarUpload={mockOnAvatarUpload}
      />
    );

    const uploadButton = screen.getByTestId('user-profile-panel-avatar-upload-button');
    fireEvent.click(uploadButton);

    expect(mockOnAvatarUpload).toHaveBeenCalledTimes(1);
  });

  // AC4: Empty profile uses defaults
  it('shows default name when profile name is empty', () => {
    render(
      <UserProfilePanel
        profile={emptyProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    expect(screen.getByText('User')).toBeInTheDocument();
    expect(screen.getByText('No email set')).toBeInTheDocument();
  });

  it('shows U initial when name is empty', () => {
    render(
      <UserProfilePanel
        profile={emptyProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    expect(screen.getByText('U')).toBeInTheDocument();
  });

  // Email editing
  it('calls onProfileChange when email is edited and blurred', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    const emailInput = screen.getByTestId('user-profile-panel-email-input');
    fireEvent.change(emailInput, { target: { value: 'new@email.com' } });
    fireEvent.blur(emailInput);

    expect(mockOnProfileChange).toHaveBeenCalledWith({ email: 'new@email.com' });
  });

  // Email validation
  it('does not persist invalid email on blur', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    const emailInput = screen.getByTestId('user-profile-panel-email-input');
    fireEvent.change(emailInput, { target: { value: 'not-an-email' } });
    fireEvent.blur(emailInput);

    expect(mockOnProfileChange).not.toHaveBeenCalled();
  });

  it('allows clearing email to empty', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
      />
    );

    const emailInput = screen.getByTestId('user-profile-panel-email-input');
    fireEvent.change(emailInput, { target: { value: '' } });
    fireEvent.blur(emailInput);

    expect(mockOnProfileChange).toHaveBeenCalledWith({ email: '' });
  });

  // Saving state
  it('disables inputs when saving', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        saving={true}
        onProfileChange={mockOnProfileChange}
      />
    );

    expect(screen.getByTestId('user-profile-panel-name-input')).toBeDisabled();
    expect(screen.getByTestId('user-profile-panel-email-input')).toBeDisabled();
    expect(screen.getByText('Saving...')).toBeInTheDocument();
  });

  // Data-testid propagation
  it('renders with custom data-testid', () => {
    render(
      <UserProfilePanel
        profile={mockProfile}
        onProfileChange={mockOnProfileChange}
        data-testid="custom-profile"
      />
    );

    expect(screen.getByTestId('custom-profile')).toBeInTheDocument();
    expect(screen.getByTestId('custom-profile-header')).toBeInTheDocument();
    expect(screen.getByTestId('custom-profile-content')).toBeInTheDocument();
  });
});
