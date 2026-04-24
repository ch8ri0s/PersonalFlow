// SPDX-License-Identifier: EUPL-1.2
/**
 * UserProfileRegionSection — country selector backed by the user's
 * `region` preference.
 *
 * Default value is the system locale country (resolved once at app
 * start). The user can change it; the selected value is then used as
 * the fallback region for phone-number parsing when the user types a
 * number without an international prefix.
 *
 * Empty string stored in the preference means "inherit system default";
 * displayed as the first option "Use system default (XX)".
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '../../../ui';
import {
  getCountryOptions,
  getRendererDefaultCountry,
  countryName,
  countryFlag,
} from '../../../utils/phoneFormatter';

export interface UserProfileRegionSectionProps {
  region: string;
  saving?: boolean;
  onRegionChange: (region: string) => void;
  testIdBase?: string;
}

const UserProfileRegionSection: React.FC<UserProfileRegionSectionProps> = ({
  region,
  saving = false,
  onRegionChange,
  testIdBase = 'user-profile-panel',
}) => {
  const { t } = useTranslation();
  const systemCountry = getRendererDefaultCountry();
  const countries = getCountryOptions();
  const testId = (suffix: string) => `${testIdBase}-region-${suffix}`;

  return (
    <div className="space-y-2" data-testid={testId('section')}>
      <Label htmlFor="profile-region" className="text-foreground font-medium">
        {t('settings.profile.region')}
      </Label>
      {/* Using a native <select> rather than the shadcn Select because
          the list is ~250 countries — the native element handles
          type-ahead search for free, which matters at this size. */}
      <select
        id="profile-region"
        value={region}
        onChange={(e) => onRegionChange(e.target.value)}
        disabled={saving}
        data-testid={testId('select')}
        className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <option value="">
          {t('settings.profile.regionSystemLabel', {
            country: countryName(systemCountry) || systemCountry,
          })}
        </option>
        {countries.map((c) => (
          <option key={c.code} value={c.code}>
            {c.flag} {c.name} ({c.callingCode})
          </option>
        ))}
      </select>
      <p className="text-xs text-muted-foreground">
        {t('settings.profile.regionNote')}
      </p>
      {!region && systemCountry && (
        <p
          className="text-xs text-muted-foreground flex items-center gap-1"
          data-testid={testId('effective')}
        >
          <span aria-hidden="true">{countryFlag(systemCountry)}</span>
          {countryName(systemCountry)}
        </p>
      )}
    </div>
  );
};

export default UserProfileRegionSection;
