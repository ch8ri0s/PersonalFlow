// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect } from 'react';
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

export interface UserProfilePanelProps {
  profile: {
    name: string;
    email: string;
    avatarPath: string;
  };
  saving?: boolean;
  onProfileChange: (updates: { name?: string; email?: string }) => void;
  onAvatarUpload?: () => void;
  'data-testid'?: string;
}

const UserProfilePanel: React.FC<UserProfilePanelProps> = ({
  profile,
  saving = false,
  onProfileChange,
  onAvatarUpload,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState(profile.email);

  useEffect(() => {
    setName(profile.name);
    setEmail(profile.email);
  }, [profile.name, profile.email]);

  const testId = (suffix: string) =>
    dataTestId ? `${dataTestId}-${suffix}` : `user-profile-panel-${suffix}`;

  const handleNameBlur = () => {
    if (name !== profile.name) {
      onProfileChange({ name });
    }
  };

  const isValidEmail = (value: string): boolean => {
    if (!value) return true; // empty is valid (optional field)
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  };

  const handleEmailBlur = () => {
    if (email !== profile.email && isValidEmail(email)) {
      onProfileChange({ email });
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleNameBlur();
    }
  };

  const handleEmailKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleEmailBlur();
    }
  };

  return (
    <Card data-testid={dataTestId || 'user-profile-panel'}>
      <CardHeader data-testid={testId('header')}>
        <CardTitle className="text-sm font-medium text-foreground">
          {t('settings.profile.title')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('settings.profile.description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6" data-testid={testId('content')}>
        {/* Avatar Section */}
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
              {email || t('settings.profile.noEmail')}
            </p>
          </div>
        </div>

        <Separator />

        {/* Name Field */}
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

        {/* Email Field */}
        <div className="space-y-2" data-testid={testId('email-field')}>
          <Label
            htmlFor="profile-email"
            className="text-foreground font-medium"
          >
            {t('settings.profile.email')}
          </Label>
          <Input
            id="profile-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={handleEmailBlur}
            onKeyDown={handleEmailKeyDown}
            placeholder={t('settings.profile.emailPlaceholder')}
            disabled={saving}
            data-testid={testId('email-input')}
          />
          <p className="text-xs text-muted-foreground">
            {t('settings.profile.emailNote')}
          </p>
        </div>

        {/* Saving indicator */}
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
