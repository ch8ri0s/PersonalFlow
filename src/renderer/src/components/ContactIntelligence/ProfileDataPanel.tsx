import React from 'react';
import {
  Globe,
  Building,
  ExternalLink,
  User,
  MapPin,
  Calendar,
  Award,
  BookOpen,
  Briefcase,
  Loader2,
  AlertTriangle,
  CheckCircle,
} from 'lucide-react';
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
import { useTranslation } from '../../hooks/useTranslation';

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
    if (confidence >= 80) return 'bg-[var(--color-success-50)] text-[var(--color-success-700)]';
    if (confidence >= 60) return 'bg-[var(--color-warning-50)] text-[var(--color-warning-700)]';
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
    <div className="space-y-4">
      {/* Profile Header */}
      <div className="flex items-start space-x-4">
        <Avatar className="h-16 w-16">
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
          <h3 className="text-lg font-semibold">{data.name}</h3>
          {data.headline && (
            <p className="text-sm text-muted-foreground mb-2">
              {data.headline}
            </p>
          )}
          <div className="flex flex-wrap gap-2 text-xs">
            {data.company && (
              <Badge variant="outline" className="flex items-center">
                <Building className="h-3 w-3 mr-1" />
                {data.company}
              </Badge>
            )}
            {data.location && (
              <Badge variant="outline" className="flex items-center">
                <MapPin className="h-3 w-3 mr-1" />
                {data.location}
              </Badge>
            )}
          </div>
        </div>
        {data.profileUrl && (
          <Button size="sm" variant="outline">
            <a href={data.profileUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-3 w-3 mr-1" />
              {tIntelligence('viewProfile')}
            </a>
          </Button>
        )}
      </div>

      {/* Summary */}
      {data.summary && (
        <div>
          <h4 className="text-sm font-medium mb-2">{tIntelligence('summary')}</h4>
          <p className="text-sm text-muted-foreground">{data.summary}</p>
        </div>
      )}

      {/* Experience */}
      {data.experience && data.experience.length > 0 && (
        <div>
          <h4 className="text-sm font-medium mb-2 flex items-center">
            <Briefcase className="h-4 w-4 mr-1" />
            {tIntelligence('experience')}
          </h4>
          <div className="space-y-2">
            {data.experience.slice(0, 3).map((exp, index) => (
              <div
                key={index}
                className="border-l-2 border-[var(--color-brand-200)] pl-3"
              >
                <h5 className="text-sm font-medium">{exp.title}</h5>
                <p className="text-xs text-muted-foreground">{exp.company}</p>
                {exp.duration && (
                  <p className="text-xs text-muted-foreground">
                    {exp.duration}
                  </p>
                )}
              </div>
            ))}
            {data.experience.length > 3 && (
              <p className="text-xs text-muted-foreground">
                {tIntelligence('morePositions', { count: data.experience.length - 3 })}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Education */}
      {data.education && data.education.length > 0 && (
        <div>
          <h4 className="text-sm font-medium mb-2 flex items-center">
            <BookOpen className="h-4 w-4 mr-1" />
            {tIntelligence('education')}
          </h4>
          <div className="space-y-2">
            {data.education.slice(0, 2).map((edu, index) => (
              <div
                key={index}
                className="border-l-2 border-[var(--color-success-100)] pl-3"
              >
                <h5 className="text-sm font-medium">{edu.school}</h5>
                {edu.degree && (
                  <p className="text-xs text-muted-foreground">{edu.degree}</p>
                )}
                {edu.field && (
                  <p className="text-xs text-muted-foreground">{edu.field}</p>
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
    <div className="space-y-4">
      {/* Profile Header */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-semibold">{data.name}</h3>
          {data.occupation && (
            <p className="text-sm text-muted-foreground">{data.occupation}</p>
          )}
        </div>
        {data.url && (
          <Button size="sm" variant="outline">
            <a href={data.url} target="_blank" rel="noopener noreferrer">
              <Globe className="h-3 w-3 mr-1" />
              {tIntelligence('wikipedia')}
            </a>
          </Button>
        )}
      </div>

      {/* Personal Information */}
      <div className="grid grid-cols-2 gap-4 text-sm">
        {data.birthDate && (
          <div>
            <span className="font-medium">{tIntelligence('born')}</span>
            <p className="text-muted-foreground">{data.birthDate}</p>
          </div>
        )}
        {data.nationality && (
          <div>
            <span className="font-medium">{tIntelligence('nationality')}</span>
            <p className="text-muted-foreground">{data.nationality}</p>
          </div>
        )}
      </div>

      {/* Summary */}
      {data.summary && (
        <div>
          <h4 className="text-sm font-medium mb-2">{tIntelligence('summary')}</h4>
          <p className="text-sm text-muted-foreground">{data.summary}</p>
        </div>
      )}

      {/* Known For */}
      {data.knownFor && data.knownFor.length > 0 && (
        <div>
          <h4 className="text-sm font-medium mb-2 flex items-center">
            <Award className="h-4 w-4 mr-1" />
            {tIntelligence('knownFor')}
          </h4>
          <div className="flex flex-wrap gap-1">
            {data.knownFor.map((item, index) => (
              <Badge key={index} variant="outline" className="text-xs">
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
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center">
            <Globe className="h-4 w-4 mr-2" />
            {tIntelligence('publicProfileData')}
          </CardTitle>
        </CardHeader>
        <CardContent>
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
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium flex items-center">
          <Globe className="h-4 w-4 mr-2" />
          {tIntelligence('publicProfileData')}
          {profileData && (
            <Badge
              className={`ml-2 text-xs ${getConfidenceColor(profileData.confidence)}`}
            >
              {tIntelligence('confidencePercent', { confidence: profileData.confidence })}
            </Badge>
          )}
        </CardTitle>
        <Button
          onClick={onLoadProfile}
          disabled={loadingProfile}
          size="sm"
          variant="outline"
        >
          {loadingProfile ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Globe className="h-4 w-4" />
          )}
          {tCommon('search')}
        </Button>
      </CardHeader>

      <CardContent>
        {profileError && (
          <Alert className="mb-4">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{profileError}</AlertDescription>
          </Alert>
        )}

        {loadingProfile && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
            <span className="text-muted-foreground">
              {tIntelligence('searchPublicProfiles')}
            </span>
          </div>
        )}

        {!loadingProfile && !profileData && !profileError && (
          <div className="text-center py-8">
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
          <div className="space-y-4">
            {/* Data Sources */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {tIntelligence('sources', { sources: formatSources(profileData.sources) })}
              </span>
              <Badge variant="outline">{tIntelligence('confidenceMatch', { confidence: profileData.confidence })}</Badge>
            </div>

            <Separator />

            {/* Profile Tabs */}
            <Tabs defaultValue="linkedin" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger
                  value="linkedin"
                  disabled={!profileData.linkedin}
                  className="flex items-center"
                >
                  <Building className="h-4 w-4 mr-1" />
                  LinkedIn
                  {profileData.linkedin && (
                    <CheckCircle className="h-3 w-3 ml-1 text-[var(--color-success-600)]" />
                  )}
                </TabsTrigger>
                <TabsTrigger
                  value="wikipedia"
                  disabled={!profileData.wikipedia}
                  className="flex items-center"
                >
                  <Globe className="h-4 w-4 mr-1" />
                  {tIntelligence('wikipedia')}
                  {profileData.wikipedia && (
                    <CheckCircle className="h-3 w-3 ml-1 text-[var(--color-success-600)]" />
                  )}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="linkedin" className="mt-4">
                {profileData.linkedin ? (
                  <LinkedInProfileSection data={profileData.linkedin} />
                ) : (
                  <div className="text-center py-8">
                    <Building className="h-8 w-8 text-[var(--color-gray-400)] mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">
                      {tIntelligence('noLinkedInProfile')}
                    </p>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="wikipedia" className="mt-4">
                {profileData.wikipedia ? (
                  <WikipediaProfileSection data={profileData.wikipedia} />
                ) : (
                  <div className="text-center py-8">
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
