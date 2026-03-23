// SPDX-License-Identifier: EUPL-1.2

import React from 'react';
import { XCircle } from 'lucide-react';
import { Button } from '../../../ui';
import { EnhancementProgress } from '../EnhancementProgress';
import { BrowserStatusBanner } from './BrowserStatusBanner';
import { LinkedInSearchInput } from './LinkedInSearchInput';
import { ProgressLog } from './ProgressLog';
import { ProfileCandidatesList } from './ProfileCandidatesList';
import { SelectedProfileView } from './SelectedProfileView';

interface LinkedInSearchTabProps {
  confirmationStep: string;
  steps: any[];
  searchInProgress: boolean;
  enhancementInProgress: boolean;
  scrapingProgress: any[];
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  onSearch: () => void;
  profileCandidates: any[];
  onSelectProfile: (profile: any) => void;
  selectedProfile: any;
  onManualReset: () => void;
  dataTestId?: string;
}

export const LinkedInSearchTab: React.FC<LinkedInSearchTabProps> = ({
  confirmationStep,
  steps,
  searchInProgress,
  enhancementInProgress,
  scrapingProgress,
  searchQuery,
  onSearchQueryChange,
  onSearch,
  profileCandidates,
  onSelectProfile,
  selectedProfile,
  onManualReset,
  dataTestId,
}) => {
  const hasProgress =
    searchInProgress || enhancementInProgress || scrapingProgress.length > 0;

  return (
    <div
      data-testid={
        dataTestId
          ? `${dataTestId}-search-panel`
          : 'enhanced-enhancement-sidebar-search-panel'
      }
      className="linkedin-search-panel"
    >
      <BrowserStatusBanner
        data-testid={
          dataTestId
            ? `${dataTestId}-search-status-banner`
            : 'enhanced-enhancement-sidebar-search-status-banner'
        }
      />

      <EnhancementProgress
        steps={steps}
        currentStep={confirmationStep}
        progress={searchInProgress || enhancementInProgress ? 50 : 0}
        data-testid={
          dataTestId
            ? `${dataTestId}-search-progress`
            : 'enhanced-enhancement-sidebar-search-progress'
        }
      />

      {confirmationStep === 'search' && (
        <LinkedInSearchInput
          searchQuery={searchQuery}
          onSearchQueryChange={onSearchQueryChange}
          onSearch={onSearch}
          searchInProgress={searchInProgress}
          data-testid={
            dataTestId
              ? `${dataTestId}-search-section`
              : 'enhanced-enhancement-sidebar-search-section'
          }
        />
      )}

      {hasProgress && (
        <ProgressLog
          scrapingProgress={scrapingProgress}
          data-testid={
            dataTestId
              ? `${dataTestId}-search-progress-section`
              : 'enhanced-enhancement-sidebar-search-progress-section'
          }
        />
      )}

      {confirmationStep === 'confirm' && profileCandidates.length > 0 && (
        <ProfileCandidatesList
          candidates={profileCandidates}
          onSelect={onSelectProfile}
          data-testid={
            dataTestId
              ? `${dataTestId}-search-candidates`
              : 'enhanced-enhancement-sidebar-search-candidates'
          }
        />
      )}

      {confirmationStep === 'scraping' && selectedProfile && (
        <SelectedProfileView
          profile={selectedProfile}
          data-testid={
            dataTestId
              ? `${dataTestId}-search-selected-profile`
              : 'enhanced-enhancement-sidebar-search-selected-profile'
          }
        />
      )}

      {(searchInProgress || enhancementInProgress) && (
        <div
          data-testid={
            dataTestId
              ? `${dataTestId}-search-reset-section`
              : 'enhanced-enhancement-sidebar-search-reset-section'
          }
          className="mt-4"
        >
          <Button
            data-testid={
              dataTestId
                ? `${dataTestId}-search-reset-button`
                : 'enhanced-enhancement-sidebar-search-reset-button'
            }
            onClick={onManualReset}
            variant="outline"
            size="sm"
            className="w-full text-error-600 border-error-300 hover:bg-error-50"
          >
            <XCircle className="mr-2 h-4 w-4" />
            Reset Search (If Stuck)
          </Button>
        </div>
      )}
    </div>
  );
};
