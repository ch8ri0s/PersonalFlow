// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Building,
  ExternalLink,
  MapPin,
  BookOpen,
  Briefcase,
} from 'lucide-react';
import {
  Button,
  Badge,
  Avatar,
  AvatarImage,
  AvatarFallback,
} from '../../../ui';
import type { LinkedInProfileData } from '../types';
import { useTranslation } from '../../../hooks';

interface LinkedInProfileSectionProps {
  data: LinkedInProfileData;
}

const LinkedInProfileSection: React.FC<LinkedInProfileSectionProps> = ({
  data,
}) => {
  const { tIntelligence } = useTranslation();

  return (
    <div className="space-y-4" data-testid="profile-linkedin-section">
      {/* Profile Header */}
      <div
        className="flex items-start space-x-4"
        data-testid="profile-linkedin-header"
      >
        <Avatar className="h-16 w-16" data-testid="profile-linkedin-avatar">
          <AvatarImage src={data.imageUrl} />
          <AvatarFallback>
            {data.name
              ?.split(' ')
              .map((n) => n[0])
              .join('')
              .toUpperCase() || 'LI'}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1">
          <h3
            className="text-lg font-semibold"
            data-testid="profile-linkedin-name"
          >
            {data.name}
          </h3>
          {data.headline && (
            <p
              className="text-sm text-muted-foreground mb-2"
              data-testid="profile-linkedin-headline"
            >
              {data.headline}
            </p>
          )}
          <div
            className="flex flex-wrap gap-2 text-xs"
            data-testid="profile-linkedin-badges"
          >
            {data.company && (
              <Badge
                variant="outline"
                className="flex items-center"
                data-testid="profile-linkedin-company-badge"
              >
                <Building className="h-3 w-3 mr-1" />
                {data.company}
              </Badge>
            )}
            {data.location && (
              <Badge
                variant="outline"
                className="flex items-center"
                data-testid="profile-linkedin-location-badge"
              >
                <MapPin className="h-3 w-3 mr-1" />
                {data.location}
              </Badge>
            )}
          </div>
        </div>
        {data.profileUrl && (
          <Button
            size="sm"
            variant="outline"
            data-testid="profile-linkedin-view-button"
          >
            <a href={data.profileUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-3 w-3 mr-1" />
              {tIntelligence('viewProfile')}
            </a>
          </Button>
        )}
      </div>

      {/* Summary */}
      {data.summary && (
        <div data-testid="profile-linkedin-summary-section">
          <h4
            className="text-sm font-medium mb-2"
            data-testid="profile-linkedin-summary-heading"
          >
            {tIntelligence('summary')}
          </h4>
          <p
            className="text-sm text-muted-foreground"
            data-testid="profile-linkedin-summary-text"
          >
            {data.summary}
          </p>
        </div>
      )}

      {/* Experience */}
      {data.experience && data.experience.length > 0 && (
        <div data-testid="profile-linkedin-experience-section">
          <h4
            className="text-sm font-medium mb-2 flex items-center"
            data-testid="profile-linkedin-experience-heading"
          >
            <Briefcase className="h-4 w-4 mr-1" />
            {tIntelligence('experience')}
          </h4>
          <div
            className="space-y-2"
            data-testid="profile-linkedin-experience-list"
          >
            {data.experience.slice(0, 3).map((exp) => (
              <div
                key={`${exp.title}-${exp.company}`}
                className="border-l-2 border-[var(--color-brand-200)] pl-3"
                data-testid={`profile-linkedin-experience-item-${exp.title}`}
              >
                <h5
                  className="text-sm font-medium"
                  data-testid={`profile-linkedin-experience-${exp.title}-title`}
                >
                  {exp.title}
                </h5>
                <p
                  className="text-xs text-muted-foreground"
                  data-testid={`profile-linkedin-experience-${exp.title}-company`}
                >
                  {exp.company}
                </p>
                {exp.duration && (
                  <p
                    className="text-xs text-muted-foreground"
                    data-testid={`profile-linkedin-experience-${exp.title}-duration`}
                  >
                    {exp.duration}
                  </p>
                )}
              </div>
            ))}
            {data.experience.length > 3 && (
              <p
                className="text-xs text-muted-foreground"
                data-testid="profile-linkedin-experience-more"
              >
                {tIntelligence('morePositions', {
                  count: data.experience.length - 3,
                })}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Education */}
      {data.education && data.education.length > 0 && (
        <div data-testid="profile-linkedin-education-section">
          <h4
            className="text-sm font-medium mb-2 flex items-center"
            data-testid="profile-linkedin-education-heading"
          >
            <BookOpen className="h-4 w-4 mr-1" />
            {tIntelligence('education')}
          </h4>
          <div
            className="space-y-2"
            data-testid="profile-linkedin-education-list"
          >
            {data.education.slice(0, 2).map((edu) => (
              <div
                key={`${edu.school}-${edu.degree}`}
                className="border-l-2 border-[var(--color-success-100)] pl-3"
                data-testid={`profile-linkedin-education-item-${edu.school}`}
              >
                <h5
                  className="text-sm font-medium"
                  data-testid={`profile-linkedin-education-${edu.school}-school`}
                >
                  {edu.school}
                </h5>
                {edu.degree && (
                  <p
                    className="text-xs text-muted-foreground"
                    data-testid={`profile-linkedin-education-${edu.school}-degree`}
                  >
                    {edu.degree}
                  </p>
                )}
                {edu.field && (
                  <p
                    className="text-xs text-muted-foreground"
                    data-testid={`profile-linkedin-education-${edu.school}-field`}
                  >
                    {edu.field}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default LinkedInProfileSection;
