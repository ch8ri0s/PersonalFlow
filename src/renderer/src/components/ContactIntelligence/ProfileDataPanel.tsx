// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Globe,
  Building,
  ExternalLink,
  User,
  MapPin,
  Award,
  BookOpen,
  Briefcase,
  Loader2,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react';
import { LoadingSpinner } from '../LoadingSpinner';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Avatar,
  AvatarImage,
  AvatarFallback,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Separator,
  Alert,
  AlertDescription,
} from '../../ui';
import type {
  PublicProfileData,
  LinkedInProfileData,
  WikipediaData,
} from './types';
import { useTranslation } from '../../hooks';

interface ProfileDataPanelProps {
  profileData: PublicProfileData | null;
  loadingProfile: boolean;
  profileError: string | null;
  contact: any | null;
  onLoadProfile: () => Promise<void>;
}

const ProfileDataPanel: React.FC<ProfileDataPanelProps> = ({
  profileData,
  loadingProfile,
  profileError,
  contact,
  onLoadProfile,
}) => {
  const { tIntelligence, tCommon } = useTranslation();

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 80)
      return 'bg-[var(--color-success-50)] text-[var(--color-success-700)]';
    if (confidence >= 60)
      return 'bg-[var(--color-warning-50)] text-[var(--color-warning-700)]';
    return 'bg-[var(--color-error-50)] text-[var(--color-error-700)]';
  };

  const formatSources = (sources: string[]) => {
    return sources
      .map((source) => source.charAt(0).toUpperCase() + source.slice(1))
      .join(', ');
  };

  const LinkedInProfileSection: React.FC<{ data: LinkedInProfileData }> = ({
    data,
  }) => (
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

  const WikipediaProfileSection: React.FC<{ data: WikipediaData }> = ({
    data,
  }) => (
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

  if (!contact) {
    return (
      <Card data-testid="profile-data-empty-card">
        <CardHeader data-testid="profile-data-empty-header">
          <CardTitle className="text-sm font-medium flex items-center">
            <Globe className="h-4 w-4 mr-2" />
            {tIntelligence('publicProfileData')}
          </CardTitle>
        </CardHeader>
        <CardContent data-testid="profile-data-empty-content">
          <div className="text-center py-8">
            <User className="h-8 w-8 text-[var(--color-gray-400)] mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {tIntelligence('selectContactToViewProfile')}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="profile-data-card">
      <CardHeader
        className="flex flex-row items-center justify-between space-y-0 pb-2"
        data-testid="profile-data-header"
      >
        <CardTitle className="text-sm font-medium flex items-center">
          <Globe className="h-4 w-4 mr-2" />
          {tIntelligence('publicProfileData')}
          {profileData && (
            <Badge
              className={`ml-2 text-xs ${getConfidenceColor(profileData.confidence)}`}
              data-testid="profile-data-confidence-badge"
            >
              {tIntelligence('confidencePercent', {
                confidence: profileData.confidence,
              })}
            </Badge>
          )}
        </CardTitle>
        <Button
          onClick={onLoadProfile}
          disabled={loadingProfile}
          size="sm"
          variant="outline"
          data-testid="profile-data-search-button"
        >
          {loadingProfile ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Globe className="h-4 w-4" />
          )}
          {tCommon('search')}
        </Button>
      </CardHeader>

      <CardContent data-testid="profile-data-content">
        {profileError && (
          <Alert className="mb-4" data-testid="profile-data-error-alert">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{profileError}</AlertDescription>
          </Alert>
        )}

        {loadingProfile && (
          <div
            className="flex items-center justify-center py-8"
            data-testid="profile-data-loading"
          >
            <LoadingSpinner size="sm" centered={false} />
            <span className="text-muted-foreground ml-2">
              {tIntelligence('searchPublicProfiles')}
            </span>
          </div>
        )}

        {!loadingProfile && !profileData && !profileError && (
          <div className="text-center py-8" data-testid="profile-data-no-data">
            <Globe className="h-8 w-8 text-[var(--color-gray-400)] mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {tIntelligence('noProfileDataLoaded')}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {tIntelligence('clickSearchToFind')}
            </p>
          </div>
        )}

        {!loadingProfile && profileData && (
          <div className="space-y-4" data-testid="profile-data-loaded">
            {/* Data Sources */}
            <div
              className="flex items-center justify-between text-xs"
              data-testid="profile-data-sources"
            >
              <span
                className="text-muted-foreground"
                data-testid="profile-data-sources-text"
              >
                {tIntelligence('sources', {
                  sources: formatSources(profileData.sources),
                })}
              </span>
              <Badge
                variant="outline"
                data-testid="profile-data-confidence-match-badge"
              >
                {tIntelligence('confidenceMatch', {
                  confidence: profileData.confidence,
                })}
              </Badge>
            </div>

            <Separator data-testid="profile-data-separator" />

            {/* Profile Tabs */}
            <Tabs
              defaultValue="linkedin"
              className="w-full"
              data-testid="profile-data-tabs"
            >
              <TabsList
                className="grid w-full grid-cols-2"
                data-testid="profile-data-tabs-list"
              >
                <TabsTrigger
                  value="linkedin"
                  disabled={!profileData.linkedin}
                  className="flex items-center"
                  data-testid="profile-data-tab-linkedin"
                >
                  <Building className="h-4 w-4 mr-1" />
                  LinkedIn
                  {profileData.linkedin && (
                    <CheckCircle
                      className="h-3 w-3 ml-1 text-[var(--color-success-600)]"
                      data-testid="profile-data-tab-linkedin-check"
                    />
                  )}
                </TabsTrigger>
                <TabsTrigger
                  value="wikipedia"
                  disabled={!profileData.wikipedia}
                  className="flex items-center"
                  data-testid="profile-data-tab-wikipedia"
                >
                  <Globe className="h-4 w-4 mr-1" />
                  {tIntelligence('wikipedia')}
                  {profileData.wikipedia && (
                    <CheckCircle
                      className="h-3 w-3 ml-1 text-[var(--color-success-600)]"
                      data-testid="profile-data-tab-wikipedia-check"
                    />
                  )}
                </TabsTrigger>
              </TabsList>

              <TabsContent
                value="linkedin"
                className="mt-4"
                data-testid="profile-data-tab-content-linkedin"
              >
                {profileData.linkedin ? (
                  <LinkedInProfileSection data={profileData.linkedin} />
                ) : (
                  <div
                    className="text-center py-8"
                    data-testid="profile-data-linkedin-empty"
                  >
                    <Building className="h-8 w-8 text-[var(--color-gray-400)] mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">
                      {tIntelligence('noLinkedInProfile')}
                    </p>
                  </div>
                )}
              </TabsContent>

              <TabsContent
                value="wikipedia"
                className="mt-4"
                data-testid="profile-data-tab-content-wikipedia"
              >
                {profileData.wikipedia ? (
                  <WikipediaProfileSection data={profileData.wikipedia} />
                ) : (
                  <div
                    className="text-center py-8"
                    data-testid="profile-data-wikipedia-empty"
                  >
                    <Globe className="h-8 w-8 text-[var(--color-gray-400)] mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">
                      {tIntelligence('noWikipediaProfile')}
                    </p>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ProfileDataPanel;
