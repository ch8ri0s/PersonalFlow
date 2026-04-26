// SPDX-License-Identifier: EUPL-1.2
/**
 * UserProfilePanel — Profile settings tab.
 *
 * Orchestrates three focused sub-panels:
 *   - Identity: avatar, display name, primary-email summary.
 *   - Emails: all addresses the user owns (has_email relations).
 *   - Region: country preference used as phone-parsing fallback.
 *
 * The panel is intentionally thin — all business logic (IPC, diffing)
 * lives in useUserProfile; the sub-panels render their section and
 * call back into the props this component receives.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Input,
  Label,
  Separator,
} from '../../../ui';
import { getInitials } from '../../../utils/getInitials';
import type { UserEmail } from '../../../hooks/app/useUserProfile';
import UserProfileEmailsSection from './UserProfileEmailsSection';
import UserProfileRegionSection from './UserProfileRegionSection';

export interface UserProfilePanelProps {
  profile: {
    name: string;
    email: string;
    avatarPath: string;
    emails: UserEmail[];
    region: string;
  };
  saving?: boolean;
  onProfileChange: (updates: { name?: string }) => void;
  onAvatarUpload?: () => void;
  onRegionChange: (region: string) => void;
  onAddEmail: (params: {
    address: string;
    type?: UserEmail['type'];
    isPrimary?: boolean;
  }) => Promise<void>;
  onUpdateEmail: (params: {
    id: string;
    address?: string;
    type?: UserEmail['type'];
    isPrimary?: boolean;
  }) => Promise<void>;
  onRemoveEmail: (emailId: string) => Promise<void>;
  'data-testid'?: string;
}

const UserProfilePanel: React.FC<UserProfilePanelProps> = ({
  profile,
  saving = false,
  onProfileChange,
  onAvatarUpload,
  onRegionChange,
  onAddEmail,
  onUpdateEmail,
  onRemoveEmail,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const testIdBase = dataTestId || 'user-profile-panel';
  const testId = (suffix: string) => `${testIdBase}-${suffix}`;

  const [name, setName] = useState(profile.name);
  useEffect(() => {
    setName(profile.name);
  }, [profile.name]);

  const handleNameBlur = () => {
    if (name !== profile.name) onProfileChange({ name });
  };
  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleNameBlur();
  };

  const primaryEmail = profile.email;

  return (
    <Card data-testid={testIdBase}>
      <CardHeader data-testid={testId('header')}>
        <CardTitle className="text-sm font-medium text-foreground">
          {t('settings.profile.title')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('settings.profile.description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6" data-testid={testId('content')}>
        {/* Avatar + summary */}
        <div
          className="flex items-center gap-4"
          data-testid={testId('avatar-section')}
        >
          <div className="relative group">
            <Avatar className="h-16 w-16" data-testid={testId('avatar')}>
              {profile.avatarPath ? (
                <AvatarImage
                  src={profile.avatarPath}
                  alt={name || t('settings.profile.defaultName')}
                />
              ) : null}
              <AvatarFallback className="bg-action-accent text-action-primary text-lg">
                {getInitials(name)}
              </AvatarFallback>
            </Avatar>
            {onAvatarUpload && (
              <button
                onClick={onAvatarUpload}
                className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                aria-label={t('settings.profile.changeAvatar')}
                data-testid={testId('avatar-upload-button')}
              >
                <Camera className="h-5 w-5 text-white" />
              </button>
            )}
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              {name || t('settings.profile.defaultName')}
            </p>
            <p className="text-xs text-muted-foreground">
              {primaryEmail || t('settings.profile.noEmail')}
            </p>
          </div>
        </div>

        <Separator />

        {/* Name */}
        <div className="space-y-2" data-testid={testId('name-field')}>
          <Label htmlFor="profile-name" className="text-foreground font-medium">
            {t('settings.profile.name')}
          </Label>
          <Input
            id="profile-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={handleNameBlur}
            onKeyDown={handleNameKeyDown}
            placeholder={t('settings.profile.namePlaceholder')}
            disabled={saving}
            data-testid={testId('name-input')}
          />
        </div>

        <Separator />

        {/* Emails */}
        <UserProfileEmailsSection
          emails={profile.emails}
          saving={saving}
          onAdd={onAddEmail}
          onUpdate={onUpdateEmail}
          onRemove={onRemoveEmail}
          testIdBase={testIdBase}
        />

        <Separator />

        {/* Region */}
        <UserProfileRegionSection
          region={profile.region}
          saving={saving}
          onRegionChange={onRegionChange}
          testIdBase={testIdBase}
        />

        {saving && (
          <p
            className="text-xs text-muted-foreground"
            data-testid={testId('saving-indicator')}
          >
            {t('settings.profile.saving')}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default UserProfilePanel;
