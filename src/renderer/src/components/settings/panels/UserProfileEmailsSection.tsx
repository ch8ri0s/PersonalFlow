// SPDX-License-Identifier: EUPL-1.2
/**
 * UserProfileEmailsSection — manages the list of email addresses
 * owned by the current user.
 *
 * Emails are stored as Email entities linked to the User entity via
 * has_email relations (same model as Contact emails). Feeding the list
 * of "me" addresses is the groundwork for a later feature: when
 * calendar connectors land, they will use this list to identify which
 * meeting attendees are "me" vs. "a contact", which in turn lets us
 * infer colleague relationships from shared meeting attendance.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Star, Trash2 } from 'lucide-react';
import { Button, Input, Label } from '../../../ui';
import type { UserEmail } from '../../../hooks/app/useUserProfile';
import { validateEmail } from '../../../../../shared/validation/contactFields';

export interface UserProfileEmailsSectionProps {
  emails: UserEmail[];
  saving?: boolean;
  onAdd: (params: {
    address: string;
    type?: UserEmail['type'];
    isPrimary?: boolean;
  }) => Promise<void>;
  onUpdate: (params: {
    id: string;
    address?: string;
    type?: UserEmail['type'];
    isPrimary?: boolean;
  }) => Promise<void>;
  onRemove: (emailId: string) => Promise<void>;
  testIdBase?: string;
}

const UserProfileEmailsSection: React.FC<UserProfileEmailsSectionProps> = ({
  emails,
  saving = false,
  onAdd,
  onUpdate,
  onRemove,
  testIdBase = 'user-profile-panel',
}) => {
  const { t } = useTranslation();
  const [newEmail, setNewEmail] = useState('');
  const [newEmailError, setNewEmailError] = useState<string | null>(null);

  const testId = (suffix: string) => `${testIdBase}-emails-${suffix}`;

  const handleAdd = async () => {
    const trimmed = newEmail.trim();
    if (!trimmed) return;
    if (!validateEmail(trimmed).valid) {
      setNewEmailError(t('settings.profile.emailPlaceholder'));
      return;
    }
    setNewEmailError(null);
    await onAdd({
      address: trimmed,
      isPrimary: emails.length === 0, // first email auto-primary
    });
    setNewEmail('');
  };

  const handleAddKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleAdd();
    }
  };

  return (
    <div className="space-y-3" data-testid={testId('section')}>
      <div className="flex items-center justify-between">
        <Label className="text-foreground font-medium">
          {t('settings.profile.emailsHeading')}
        </Label>
      </div>

      {emails.length === 0 && (
        <p
          className="text-xs text-muted-foreground italic"
          data-testid={testId('empty')}
        >
          {t('settings.profile.noEmails')}
        </p>
      )}

      {emails.map((email) => (
        <EmailRow
          key={email.id}
          email={email}
          saving={saving}
          onUpdate={onUpdate}
          onRemove={onRemove}
          testId={testId}
        />
      ))}

      {/* Add row */}
      <div className="flex gap-2 items-start" data-testid={testId('add-row')}>
        <div className="flex-1">
          <Input
            type="email"
            value={newEmail}
            onChange={(e) => {
              setNewEmail(e.target.value);
              if (newEmailError) setNewEmailError(null);
            }}
            onKeyDown={handleAddKeyDown}
            placeholder={t('settings.profile.emailPlaceholder')}
            disabled={saving}
            data-testid={testId('add-input')}
            className={newEmailError ? 'border-destructive' : ''}
          />
          {newEmailError && (
            <p
              className="text-destructive text-xs mt-1"
              data-testid={testId('add-error')}
            >
              {newEmailError}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleAdd}
          disabled={saving || !newEmail.trim()}
          aria-label={t('settings.profile.addEmail')}
          data-testid={testId('add-button')}
        >
          <Plus className="h-4 w-4 mr-1" aria-hidden="true" />
          {t('settings.profile.addEmail')}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {t('settings.profile.emailNote')}
      </p>
    </div>
  );
};

interface EmailRowProps {
  email: UserEmail;
  saving: boolean;
  onUpdate: UserProfileEmailsSectionProps['onUpdate'];
  onRemove: UserProfileEmailsSectionProps['onRemove'];
  testId: (suffix: string) => string;
}

const EmailRow: React.FC<EmailRowProps> = ({
  email,
  saving,
  onUpdate,
  onRemove,
  testId,
}) => {
  const { t } = useTranslation();
  const [address, setAddress] = useState(email.address);

  // Keep local state in sync when the hook pushes a new list (e.g. after
  // another field triggered a refreshEmails).
  React.useEffect(() => {
    setAddress(email.address);
  }, [email.address]);

  const handleAddressBlur = () => {
    const trimmed = address.trim();
    if (!trimmed || trimmed === email.address) return;
    if (!validateEmail(trimmed).valid) return;
    void onUpdate({ id: email.id, address: trimmed });
  };

  const handleSetPrimary = () => {
    if (email.isPrimary) return;
    void onUpdate({ id: email.id, isPrimary: true });
  };

  return (
    <div
      className="flex gap-2 items-center"
      data-testid={testId(`row-${email.id}`)}
    >
      <Input
        type="email"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        onBlur={handleAddressBlur}
        disabled={saving}
        data-testid={testId(`input-${email.id}`)}
      />
      <Button
        type="button"
        variant={email.isPrimary ? 'secondary' : 'ghost'}
        size="sm"
        onClick={handleSetPrimary}
        disabled={saving || email.isPrimary}
        aria-label={
          email.isPrimary
            ? t('settings.profile.primary')
            : t('settings.profile.setPrimary')
        }
        title={
          email.isPrimary
            ? t('settings.profile.primary')
            : t('settings.profile.setPrimary')
        }
        data-testid={testId(`primary-${email.id}`)}
      >
        <Star
          className={`h-4 w-4 ${email.isPrimary ? 'fill-current' : ''}`}
          aria-hidden="true"
        />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => void onRemove(email.id)}
        disabled={saving}
        aria-label={t('settings.profile.removeEmail')}
        data-testid={testId(`remove-${email.id}`)}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
};

export default UserProfileEmailsSection;
