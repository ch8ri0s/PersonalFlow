// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Loader2, Globe } from 'lucide-react';
import type { ProfileCandidate } from '../hooks/useLinkedInSearch';

interface SelectedProfileViewProps {
  profile: ProfileCandidate;
  'data-testid'?: string;
}

export const SelectedProfileView: React.FC<SelectedProfileViewProps> = ({
  profile,
  'data-testid': dataTestId,
}) => {
  return (
    <div data-testid={dataTestId} className="selected-profile-section">
      <h4
        data-testid={dataTestId ? `${dataTestId}-title` : undefined}
        className="font-medium mb-3 flex items-center gap-2"
      >
        <Loader2 className="w-4 h-4 animate-spin" />
        Scraping Profile Data...
      </h4>
      <div
        data-testid={dataTestId ? `${dataTestId}-card` : undefined}
        className="selected-profile p-3 bg-blue-50 border border-blue-200 rounded-lg"
      >
        <div className="flex items-center gap-3">
          {profile.profileImageUrl && (
            <img
              data-testid={dataTestId ? `${dataTestId}-image` : undefined}
              src={profile.profileImageUrl}
              alt={profile.name}
              className="w-10 h-10 rounded-full object-cover"
            />
          )}
          <div>
            <h5
              data-testid={dataTestId ? `${dataTestId}-name` : undefined}
              className="font-medium text-blue-900"
            >
              {profile.name}
            </h5>
            {profile.headline && (
              <p
                data-testid={dataTestId ? `${dataTestId}-headline` : undefined}
                className="text-sm text-blue-700"
              >
                {profile.headline}
              </p>
            )}
          </div>
        </div>
      </div>

      <div
        data-testid={dataTestId ? `${dataTestId}-activity` : undefined}
        className="mt-3 p-2 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded"
      >
        <p className="text-sm text-green-800 dark:text-green-200 flex items-center gap-2">
          <Globe className="w-4 h-4" />
          Watch the browser window to see the profile being scraped in
          real-time.
        </p>
      </div>
    </div>
  );
};
