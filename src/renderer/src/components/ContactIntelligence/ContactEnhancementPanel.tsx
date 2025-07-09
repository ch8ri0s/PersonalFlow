import React, { useState, useEffect } from 'react';
import { 
  Search, 
  Globe,
  Building,
  ExternalLink, 
  CheckCircle, 
  AlertCircle, 
  Loader, 
  RefreshCw,
  User,
  Mail,
  Phone,
  MapPin
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Separator } from '../ui/separator';
import { Alert, AlertDescription } from '../ui/alert';

interface LinkedInProfileData {
  name?: string;
  headline?: string;
  company?: string;
  location?: string;
  profileUrl?: string;
  imageUrl?: string;
  summary?: string;
  experience?: Array<{
    title: string;
    company: string;
    duration?: string;
  }>;
  education?: Array<{
    school: string;
    degree?: string;
    field?: string;
  }>;
}

interface WikipediaData {
  name?: string;
  summary?: string;
  occupation?: string;
  birthDate?: string;
  nationality?: string;
  knownFor?: string[];
  url?: string;
}

interface PublicProfileData {
  linkedin?: LinkedInProfileData;
  wikipedia?: WikipediaData;
  confidence: number;
  sources: string[];
}

interface ContactEnhancementPanelProps {
  selectedContactId?: string;
}

const ContactEnhancementPanel: React.FC<ContactEnhancementPanelProps> = ({
  selectedContactId
}) => {
  const [contact, setContact] = useState<any>(null);
  const [profileData, setProfileData] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastEnhanced, setLastEnhanced] = useState<Date | null>(null);

  // Load contact data when selectedContactId changes
  useEffect(() => {
    if (selectedContactId) {
      loadContact();
    } else {
      setContact(null);
      setProfileData(null);
    }
  }, [selectedContactId]);

  const loadContact = async () => {
    if (!selectedContactId) return;

    try {
      const result = await window.api.getContact(selectedContactId);
      if (result.success) {
        setContact(result.data);
      }
    } catch (err) {
      console.error('Failed to load contact:', err);
    }
  };

  const enhanceContact = async () => {
    if (!contact) return;

    setLoading(true);
    setError(null);

    try {
      console.log('Starting enhancement for:', contact.first_name, contact.last_name);
      console.log('Contact data:', JSON.stringify(contact, null, 2));
      console.log('Email:', contact.email);
      console.log('Calling api.publicLinkedIn.enhanceContact...');
      
      const result = await window.api.publicLinkedIn.enhanceContact(contact);
      
      console.log('Enhancement result:', result);
      
      if (result && result.success) {
        setProfileData(result.data);
        setLastEnhanced(new Date());
        console.log('✓ Enhancement successful');
      } else {
        const errorMessage = result?.message || 'Failed to enhance contact';
        setError(errorMessage);
        console.log('✗ Enhancement failed:', errorMessage);
        console.log('Full result object:', JSON.stringify(result, null, 2));
      }
    } catch (err) {
      console.error('Enhancement error:', err);
      setError(err instanceof Error ? err.message : 'Failed to enhance contact');
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    enhanceContact();
  };

  if (!selectedContactId) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center">
        <User className="w-12 h-12 text-gray-400 mb-4" />
        <h3 className="text-lg font-medium text-gray-900 mb-2">No Contact Selected</h3>
        <p className="text-gray-500">
          Select a contact from the detail page to see AI enhancement options.
        </p>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader className="w-6 h-6 animate-spin text-blue-600" />
        <span className="ml-2 text-gray-600">Loading contact...</span>
      </div>
    );
  }

  const contactFullName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unnamed Contact';

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex-shrink-0 p-4 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">{contactFullName}</h2>
            <p className="text-sm text-gray-500">AI Profile Enhancement</p>
          </div>
          <Button
            onClick={enhanceContact}
            disabled={loading}
            size="sm"
            className="flex items-center gap-2"
          >
            {loading ? (
              <Loader className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            {loading ? 'Searching...' : 'Enhance'}
          </Button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        <div className="p-4 space-y-6">
          {/* Contact Basic Info */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Contact Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {contact.email && (
                <div className="flex items-center gap-2 text-sm">
                  <Mail className="w-4 h-4 text-gray-400" />
                  <span>{contact.email}</span>
                </div>
              )}
              {contact.phone && (
                <div className="flex items-center gap-2 text-sm">
                  <Phone className="w-4 h-4 text-gray-400" />
                  <span>{contact.phone}</span>
                </div>
              )}
              {contact.company && (
                <div className="flex items-center gap-2 text-sm">
                  <Building className="w-4 h-4 text-gray-400" />
                  <span>{contact.company}</span>
                </div>
              )}
              {contact.job_title && (
                <div className="flex items-center gap-2 text-sm">
                  <User className="w-4 h-4 text-gray-400" />
                  <span>{contact.job_title}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Enhancement Results */}
          {loading && (
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center gap-3 text-blue-600">
                  <Loader className="w-5 h-5 animate-spin" />
                  <span>Searching public profiles...</span>
                </div>
              </CardContent>
            </Card>
          )}

          {error && (
            <Alert className="border-red-200 bg-red-50">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <AlertDescription className="text-red-700">
                {error}
                <Button
                  onClick={handleRetry}
                  variant="link"
                  size="sm"
                  className="ml-2 h-auto p-0 text-red-700 underline"
                >
                  Try again
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {profileData && !loading && (
            <div className="space-y-4">
              {/* Confidence Score */}
              <Alert className="border-green-200 bg-green-50">
                <CheckCircle className="w-4 h-4 text-green-600" />
                <AlertDescription className="text-green-700">
                  <strong>{Math.round(profileData.confidence * 100)}% confidence</strong>
                  {profileData.sources.length > 0 && (
                    <span className="text-sm opacity-80 ml-2">
                      ({profileData.sources.join(', ')})
                    </span>
                  )}
                  {lastEnhanced && (
                    <div className="text-xs mt-1 opacity-70">
                      Enhanced {lastEnhanced.toLocaleTimeString()}
                    </div>
                  )}
                </AlertDescription>
              </Alert>

              <Tabs defaultValue="linkedin" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="linkedin" disabled={!profileData.linkedin}>
                    <Building className="w-4 h-4 mr-2" />
                    LinkedIn
                  </TabsTrigger>
                  <TabsTrigger value="wikipedia" disabled={!profileData.wikipedia}>
                    <Globe className="w-4 h-4 mr-2" />
                    Wikipedia
                  </TabsTrigger>
                </TabsList>

                {/* LinkedIn Tab */}
                <TabsContent value="linkedin" className="mt-4">
                  {profileData.linkedin ? (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-sm">LinkedIn Profile</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {profileData.linkedin.headline && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Headline</span>
                            <p className="text-sm mt-1">{profileData.linkedin.headline}</p>
                          </div>
                        )}
                        
                        {profileData.linkedin.company && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Company</span>
                            <p className="text-sm mt-1">{profileData.linkedin.company}</p>
                          </div>
                        )}
                        
                        {profileData.linkedin.location && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Location</span>
                            <p className="text-sm mt-1">{profileData.linkedin.location}</p>
                          </div>
                        )}
                        
                        {profileData.linkedin.summary && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Summary</span>
                            <p className="text-sm mt-1 leading-relaxed">{profileData.linkedin.summary}</p>
                          </div>
                        )}
                        
                        {profileData.linkedin.profileUrl && (
                          <div className="pt-2">
                            <a
                              href={profileData.linkedin.profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 text-sm"
                            >
                              <ExternalLink className="w-4 h-4" />
                              View LinkedIn Profile
                            </a>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ) : (
                    <Card>
                      <CardContent className="p-6 text-center text-gray-500">
                        <Building className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <p>No LinkedIn profile found</p>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>

                {/* Wikipedia Tab */}
                <TabsContent value="wikipedia" className="mt-4">
                  {profileData.wikipedia ? (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-sm">Wikipedia Information</CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {profileData.wikipedia.occupation && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Occupation</span>
                            <p className="text-sm mt-1">{profileData.wikipedia.occupation}</p>
                          </div>
                        )}
                        
                        {profileData.wikipedia.nationality && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Nationality</span>
                            <p className="text-sm mt-1">{profileData.wikipedia.nationality}</p>
                          </div>
                        )}
                        
                        {profileData.wikipedia.knownFor && profileData.wikipedia.knownFor.length > 0 && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Known For</span>
                            <p className="text-sm mt-1">{profileData.wikipedia.knownFor.join(', ')}</p>
                          </div>
                        )}
                        
                        {profileData.wikipedia.summary && (
                          <div>
                            <span className="text-xs font-medium text-gray-500">Summary</span>
                            <p className="text-sm mt-1 leading-relaxed">{profileData.wikipedia.summary}</p>
                          </div>
                        )}
                        
                        {profileData.wikipedia.url && (
                          <div className="pt-2">
                            <a
                              href={profileData.wikipedia.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 text-sm"
                            >
                              <ExternalLink className="w-4 h-4" />
                              View Wikipedia Page
                            </a>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ) : (
                    <Card>
                      <CardContent className="p-6 text-center text-gray-500">
                        <Globe className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <p>No Wikipedia information found</p>
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>
              </Tabs>

              {/* No Data Found */}
              {!profileData.linkedin && !profileData.wikipedia && (
                <Card>
                  <CardContent className="p-6 text-center text-gray-500">
                    <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p>No public profile data found</p>
                    <p className="text-xs mt-1">Try enhancing again or check the contact information</p>
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {/* Placeholder when no enhancement has been run */}
          {!profileData && !loading && !error && (
            <Card>
              <CardContent className="p-6 text-center text-gray-500">
                <Search className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>Click "Enhance" to search for public profile data</p>
                <p className="text-xs mt-1">Searches LinkedIn and Wikipedia for additional information</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

export default ContactEnhancementPanel;