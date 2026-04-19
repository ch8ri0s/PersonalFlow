// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Globe, Award } from 'lucide-react';
import { Button, Badge } from '../../../ui';
import type { WikipediaData } from '../types';
import { useTranslation } from '../../../hooks';

interface WikipediaProfileSectionProps {
  data: WikipediaData;
}

const WikipediaProfileSection: React.FC<WikipediaProfileSectionProps> = ({
  data,
}) => {
  const { tIntelligence } = useTranslation();

  return (
    <div className="space-y-4" data-testid="profile-wikipedia-section">
      {/* Profile Header */}
      <div
        className="flex items-start justify-between"
        data-testid="profile-wikipedia-header"
      >
        <div>
          <h3
            className="text-lg font-semibold"
            data-testid="profile-wikipedia-name"
          >
            {data.name}
          </h3>
          {data.occupation && (
            <p
              className="text-sm text-muted-foreground"
              data-testid="profile-wikipedia-occupation"
            >
              {data.occupation}
            </p>
          )}
        </div>
        {data.url && (
          <Button
            size="sm"
            variant="outline"
            data-testid="profile-wikipedia-view-button"
          >
            <a href={data.url} target="_blank" rel="noopener noreferrer">
              <Globe className="h-3 w-3 mr-1" />
              {tIntelligence('wikipedia')}
            </a>
          </Button>
        )}
      </div>

      {/* Personal Information */}
      <div
        className="grid grid-cols-2 gap-4 text-sm"
        data-testid="profile-wikipedia-personal-info"
      >
        {data.birthDate && (
          <div data-testid="profile-wikipedia-birthdate-field">
            <span
              className="font-medium"
              data-testid="profile-wikipedia-birthdate-label"
            >
              {tIntelligence('born')}
            </span>
            <p
              className="text-muted-foreground"
              data-testid="profile-wikipedia-birthdate-value"
            >
              {data.birthDate}
            </p>
          </div>
        )}
        {data.nationality && (
          <div data-testid="profile-wikipedia-nationality-field">
            <span
              className="font-medium"
              data-testid="profile-wikipedia-nationality-label"
            >
              {tIntelligence('nationality')}
            </span>
            <p
              className="text-muted-foreground"
              data-testid="profile-wikipedia-nationality-value"
            >
              {data.nationality}
            </p>
          </div>
        )}
      </div>

      {/* Summary */}
      {data.summary && (
        <div data-testid="profile-wikipedia-summary-section">
          <h4
            className="text-sm font-medium mb-2"
            data-testid="profile-wikipedia-summary-heading"
          >
            {tIntelligence('summary')}
          </h4>
          <p
            className="text-sm text-muted-foreground"
            data-testid="profile-wikipedia-summary-text"
          >
            {data.summary}
          </p>
        </div>
      )}

      {/* Known For */}
      {data.knownFor && data.knownFor.length > 0 && (
        <div data-testid="profile-wikipedia-knownfor-section">
          <h4
            className="text-sm font-medium mb-2 flex items-center"
            data-testid="profile-wikipedia-knownfor-heading"
          >
            <Award className="h-4 w-4 mr-1" />
            {tIntelligence('knownFor')}
          </h4>
          <div
            className="flex flex-wrap gap-1"
            data-testid="profile-wikipedia-knownfor-list"
          >
            {data.knownFor.map((item) => (
              <Badge
                key={item}
                variant="outline"
                className="text-xs"
                data-testid={`profile-wikipedia-knownfor-badge-${item}`}
              >
                {item}
              </Badge>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default WikipediaProfileSection;
