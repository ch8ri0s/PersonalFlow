// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { User, CheckCircle } from 'lucide-react';
import type { ProfileCandidate } from '../hooks/useLinkedInSearch';

interface ProfileCandidatesListProps {
  candidates: ProfileCandidate[];
  onSelect: (candidate: ProfileCandidate) => void;
  'data-testid'?: string;
}

export const ProfileCandidatesList: React.FC<ProfileCandidatesListProps> = ({
  candidates,
  onSelect,
  'data-testid': dataTestId,
}) => {
  return (
    <div data-testid={dataTestId} className="candidates-section">
      <h4 className="font-medium mb-3 flex items-center gap-2">
        <User className="w-4 h-4" />
        Select the Correct Profile:
      </h4>
      <div className="space-y-3 max-h-96 overflow-y-auto">
        {candidates.map((candidate) => (
          <div
            key={candidate.profileUrl}
            data-testid={
              dataTestId
                ? `${dataTestId}-candidate-${candidate.profileUrl}`
                : undefined
            }
            className="candidate-card p-3 border border-border rounded-lg hover:border-info-200 cursor-pointer transition-colors group"
            onClick={() => onSelect(candidate)}
          >
            <div className="flex items-start gap-3">
              {candidate.profileImageUrl && (
                <img
                  src={candidate.profileImageUrl}
                  alt={candidate.name}
                  className="w-12 h-12 rounded-full object-cover"
                />
              )}
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h5 className="font-medium text-foreground">
                    {candidate.name}
                  </h5>
                  <span className="text-xs bg-info-100 text-info-600 px-2 py-1 rounded">
                    {Math.round(candidate.confidenceScore * 100)}% match
                  </span>
                </div>
                {candidate.headline && (
                  <p className="text-sm text-muted-foreground mt-1">
                    {candidate.headline}
                  </p>
                )}
                {candidate.company && (
                  <p className="text-sm text-muted-foreground">
                    {candidate.company}
                  </p>
                )}
                {candidate.location && (
                  <p className="text-xs text-muted-foreground">
                    {candidate.location}
                  </p>
                )}
                <p className="text-xs text-info-600 mt-1">
                  {candidate.matchReason}
                </p>
              </div>
              <CheckCircle className="w-5 h-5 text-success-600 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 p-2 bg-warning-50 dark:bg-warning-800/30 border border-warning-200 dark:border-warning-800 rounded">
        <p className="text-sm text-warning-800 dark:text-warning-400">
          💡 Click on the profile that matches your contact to start scraping
          their data.
        </p>
      </div>
    </div>
  );
};
