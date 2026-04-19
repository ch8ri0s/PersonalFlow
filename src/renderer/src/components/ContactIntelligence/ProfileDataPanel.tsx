// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Globe,
  Building,
  User,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Separator,
  Alert,
  AlertDescription,
} from '../../ui';
import type { PublicProfileData } from './types';
import { useTranslation } from '../../hooks';
import LinkedInProfileSection from './components/LinkedInProfileSection';
import WikipediaProfileSection from './components/WikipediaProfileSection';
import {
  formatProfileSources,
  getProfileConfidenceColor,
} from './components/ProfileDataHelpers';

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
              className={`ml-2 text-xs ${getProfileConfidenceColor(profileData.confidence)}`}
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
                  sources: formatProfileSources(profileData.sources),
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
