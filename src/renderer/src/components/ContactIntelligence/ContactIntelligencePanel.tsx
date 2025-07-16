import React, { useState, useEffect } from 'react';
import { 
  Users, 
  Mail, 
  Merge, 
  Search, 
  CheckCircle, 
  XCircle, 
  AlertTriangle,
  Loader2,
  UserPlus,
  Eye,
  MoreHorizontal,
  RefreshCw,
  Globe,
  Building,
  ExternalLink,
  User,
  Phone,
  MapPin,
  TrendingUp
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '../ui/avatar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Separator } from '../ui/separator';
import { Alert, AlertDescription } from '../ui/alert';
import DuplicateMergeModal from './DuplicateMergeModal';
import GmailContactModal from './GmailContactModal';
import { EnrichmentHistoryPanel } from '../ContactEnrichment/EnrichmentHistoryPanel';
import { 
  sanitizeContactForLog, 
  sanitizeContactName, 
  sanitizeSearchQueryForLog 
} from '../../../../utils/piiSanitizer';

interface DuplicateContact {
  id: string;
  name: string;
  email: string;
  company?: string;
  confidence: number;
  conflictFields: string[];
  mergePreview: {
    primaryContact: any;
    duplicateContact: any;
    suggestedMerge: any;
  };
}

interface GmailContactSuggestion {
  id: string;
  name: string;
  email: string;
  frequency: number;
  lastContact: Date;
  source: 'gmail' | 'calendar';
  additionalData?: {
    company?: string;
    title?: string;
    phone?: string;
    suggestedFirstName?: string;
    suggestedLastName?: string;
  };
  // Enhanced LLM-powered fields
  relevanceScore?: number;
  relationshipType?: string;
  suggestedAction?: string;
  analysisMetadata?: {
    businessRelevance: number;
    engagementQuality: number;
    keyIndicators: string[];
    confidence: number;
  };
}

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

interface ContactIntelligencePanelProps {
  selectedContactId?: string;
}

const ContactIntelligencePanel: React.FC<ContactIntelligencePanelProps> = ({
  selectedContactId
}) => {
  const [duplicates, setDuplicates] = useState<DuplicateContact[]>([]);
  const [gmailSuggestions, setGmailSuggestions] = useState<GmailContactSuggestion[]>([]);
  const [isLoadingDuplicates, setIsLoadingDuplicates] = useState(true);
  const [isLoadingGmail, setIsLoadingGmail] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [mergeInProgress, setMergeInProgress] = useState<string | null>(null);
  const [scannedContactsCount, setScannedContactsCount] = useState<number | null>(null);
  
  // Contact enhancement states
  const [contact, setContact] = useState<any>(null);
  const [profileData, setProfileData] = useState<PublicProfileData | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [lastEnhanced, setLastEnhanced] = useState<Date | null>(null);
  const [debugInfo, setDebugInfo] = useState<string[]>([]);
  
  // Modal states
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [selectedMergeData, setSelectedMergeData] = useState<any>(null);
  const [gmailModalOpen, setGmailModalOpen] = useState(false);
  const [selectedGmailContactId, setSelectedGmailContactId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedContactId) {
      // Load contact data for enhancement
      loadContact();
    } else {
      // Load duplicates and Gmail suggestions for general contact intelligence
      loadDuplicates();
      loadGmailSuggestions();
    }
  }, [selectedContactId]);

  const loadContact = async () => {
    if (!selectedContactId) return;

    try {
      const result = await window.api.getContactById(selectedContactId);
      if (result.success) {
        setContact(result.data);
      }
    } catch (err) {
      console.error('Failed to load contact:', err);
    }
  };

  const enhanceContact = async () => {
    if (!contact) return;

    setLoadingProfile(true);
    setProfileError(null);
    setDebugInfo([]);

    const addDebugInfo = (message: string) => {
      setDebugInfo(prev => [...prev, `${new Date().toLocaleTimeString()}: ${message}`]);
    };

    try {
      const contactName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
      const sanitizedContactName = sanitizeContactName(contact.first_name, contact.last_name);
      const sanitizedContact = sanitizeContactForLog(contact);
      
      addDebugInfo(`Starting enhancement for "${sanitizedContactName}"`);
      addDebugInfo(`Contact data: ${JSON.stringify(sanitizedContact, null, 2)}`);
      
      if (contact.company) {
        addDebugInfo(`Company: provided`);
      }
      if (contact.email) {
        addDebugInfo(`Email: ${sanitizedContact?.emailDomain ? `@${sanitizedContact.emailDomain}` : 'provided'}`);
      }
      
      addDebugInfo('Calling publicLinkedIn.enhanceContact...');
      const result = await window.api.publicLinkedIn.enhanceContact(contact);
      
      if (result.success) {
        addDebugInfo('✓ Enhancement completed successfully');
        if (result.data.linkedin) {
          addDebugInfo('✓ LinkedIn profile found');
        }
        if (result.data.wikipedia) {
          addDebugInfo('✓ Wikipedia information found');
        }
        addDebugInfo(`Confidence: ${Math.round(result.data.confidence * 100)}%`);
        addDebugInfo(`Sources: ${result.data.sources.join(', ')}`);
        
        setProfileData(result.data);
        setLastEnhanced(new Date());
      } else {
        addDebugInfo('✗ Enhancement failed');
        setProfileError(result.message || 'Failed to enhance contact');
      }
    } catch (err) {
      addDebugInfo('✗ Error occurred during enhancement');
      setProfileError(err instanceof Error ? err.message : 'Failed to enhance contact');
    } finally {
      setLoadingProfile(false);
    }
  };

  const loadDuplicates = async () => {
    try {
      setIsLoadingDuplicates(true);
      const api = window.api as any;
      const response = await api.invoke('contact:findDuplicates', selectedContactId);
      
      if (response.success) {
        setDuplicates(response.data || []);
      }
    } catch (error) {
      console.error('Error loading duplicates:', error);
    } finally {
      setIsLoadingDuplicates(false);
    }
  };

  const loadGmailSuggestions = async () => {
    try {
      setIsLoadingGmail(true);
      const api = window.api as any;
      const response = await api.invoke('gmail:getContactSuggestions');
      
      if (response.success) {
        setGmailSuggestions(response.data || []);
      }
    } catch (error) {
      console.error('Error loading Gmail suggestions:', error);
    } finally {
      setIsLoadingGmail(false);
    }
  };

  const scanForDuplicates = async () => {
    const startTime = Date.now();
    console.log('🔄 [UI] Starting duplicate scan process', { 
      timestamp: new Date().toISOString(),
      selectedContactId 
    });
    
    try {
      setIsScanning(true);
      const api = window.api as any;
      
      console.log('📊 [UI] Getting total contact count...');
      // Get total contact count first
      const contactsResponse = await api.invoke('contact:getAll');
      const totalContacts = contactsResponse.success ? (contactsResponse.data || []).length : 0;
      
      console.log('📈 [UI] Contact count retrieved', { 
        success: contactsResponse.success,
        totalContacts,
        hasError: !contactsResponse.success ? contactsResponse.error : null
      });
      
      console.log('🔍 [UI] Invoking duplicate scan backend service...');
      // Then scan for duplicates
      const response = await api.invoke('contact:scanDuplicates');
      
      const endTime = Date.now();
      const executionTime = endTime - startTime;
      
      console.log('📊 [UI] Duplicate scan response received', {
        success: response.success,
        duplicatesFound: response.success ? (response.data || []).length : 0,
        executionTimeMs: executionTime,
        executionTimeSec: (executionTime / 1000).toFixed(2),
        error: !response.success ? response.error : null
      });
      
      if (response.success) {
        const duplicatesData = response.data || [];
        setDuplicates(duplicatesData);
        setScannedContactsCount(totalContacts);
        
        console.log('✅ [UI] Duplicate detection completed successfully', {
          duplicatesFound: duplicatesData.length,
          scannedContacts: totalContacts,
          duplicatesList: duplicatesData.map((d: DuplicateContact) => ({
            id: d.id,
            name: d.name,
            confidence: d.confidence,
            conflicts: d.conflictFields
          }))
        });
      } else {
        console.error('❌ [UI] Duplicate scan failed', { 
          error: response.error,
          code: response.code 
        });
        
        // Reset state on failure
        setDuplicates([]);
        setScannedContactsCount(null);
      }
    } catch (error) {
      const endTime = Date.now();
      const executionTime = endTime - startTime;
      
      console.error('❌ [UI] Error during duplicate scan process', { 
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        executionTimeMs: executionTime
      });
      
      // Reset state on error
      setDuplicates([]);
      setScannedContactsCount(null);
    } finally {
      setIsScanning(false);
      console.log('🏁 [UI] Duplicate scan process finished');
    }
  };

  const mergeDuplicate = async (duplicateId: string) => {
    try {
      setMergeInProgress(duplicateId);
      const api = window.api as any;
      const response = await api.invoke('contact:mergeDuplicate', duplicateId);
      
      if (response.success) {
        // Remove merged duplicate from list
        setDuplicates(prev => prev.filter(d => d.id !== duplicateId));
      }
    } catch (error) {
      console.error('Error merging duplicate:', error);
    } finally {
      setMergeInProgress(null);
    }
  };

  const addGmailContact = async (contactData: any) => {
    try {
      const api = window.api as any;
      const response = await api.invoke('contact:create', contactData);
      
      if (response.success) {
        // Remove from suggestions
        setGmailSuggestions(prev => prev.filter(s => s.id !== selectedGmailContactId));
        setGmailModalOpen(false);
        setSelectedGmailContactId(null);
      }
    } catch (error) {
      console.error('Error adding Gmail contact:', error);
    }
  };

  const showMergePreview = async (duplicateId: string) => {
    try {
      const api = window.api as any;
      const response = await api.invoke('contact:getMergePreview', duplicateId);
      
      if (response.success) {
        setSelectedMergeData(response.data);
        setMergeModalOpen(true);
      }
    } catch (error) {
      console.error('Error loading merge preview:', error);
    }
  };

  const showGmailContactDetail = (suggestion: GmailContactSuggestion) => {
    setSelectedGmailContactId(suggestion.id);
    setGmailModalOpen(true);
  };

  const handleConfirmMerge = async (mergeData: any, customMerge?: any) => {
    try {
      setMergeInProgress(mergeData.id);
      const api = window.api as any;
      const response = await api.invoke('contact:mergeDuplicate', {
        duplicateId: mergeData.id,
        customMerge
      });
      
      if (response.success) {
        // Remove merged duplicate from list
        setDuplicates(prev => prev.filter(d => d.id !== mergeData.id));
        setMergeModalOpen(false);
        setSelectedMergeData(null);
      }
    } catch (error) {
      console.error('Error merging duplicate:', error);
    } finally {
      setMergeInProgress(null);
    }
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 90) return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
    if (confidence >= 75) return 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200';
    return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
  };

  const getFrequencyBadge = (frequency: number) => {
    if (frequency >= 10) return { label: 'High', variant: 'default' as const };
    if (frequency >= 5) return { label: 'Medium', variant: 'secondary' as const };
    return { label: 'Low', variant: 'outline' as const };
  };

  const formatLastContact = (date: Date): string => {
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 1) return 'yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`;
    return `${Math.floor(diffDays / 30)} months ago`;
  };

  const getRelevanceBadge = (score?: number, relationshipType?: string) => {
    if (!score) return { label: 'Unknown', variant: 'outline' as const, color: 'gray' };
    
    if (score >= 0.8) return { 
      label: relationshipType ? `${relationshipType} (High)` : 'High Priority', 
      variant: 'default' as const, 
      color: 'green' 
    };
    if (score >= 0.6) return { 
      label: relationshipType ? `${relationshipType} (Medium)` : 'Medium Priority', 
      variant: 'secondary' as const, 
      color: 'orange' 
    };
    if (score >= 0.4) return { 
      label: relationshipType ? `${relationshipType} (Low)` : 'Low Priority', 
      variant: 'outline' as const, 
      color: 'blue' 
    };
    return { 
      label: relationshipType || 'Monitor', 
      variant: 'outline' as const, 
      color: 'gray' 
    };
  };

  const formatRelevanceScore = (score?: number): string => {
    if (!score) return 'N/A';
    return `${Math.round(score * 100)}%`;
  };

  // Add reject suggestion function
  const rejectGmailSuggestion = async (suggestionId: string) => {
    try {
      // Remove from the list locally
      setGmailSuggestions(prev => prev.filter(s => s.id !== suggestionId));
      
      // Optional: Call backend to track rejected suggestions
      const api = window.api as any;
      await api.invoke('gmail:rejectSuggestion', suggestionId);
    } catch (error) {
      console.error('Error rejecting Gmail suggestion:', error);
    }
  };

  // Add direct contact creation without modal
  const addGmailContactDirect = async (suggestion: GmailContactSuggestion) => {
    try {
      const api = window.api as any;
      
      // Create contact data from suggestion
      const contactData = {
        first_name: suggestion.additionalData?.suggestedFirstName || suggestion.name.split(' ')[0],
        last_name: suggestion.additionalData?.suggestedLastName || suggestion.name.split(' ').slice(1).join(' '),
        email: suggestion.email,
        company: suggestion.additionalData?.company,
        notes: `Added from Gmail suggestions. ${suggestion.frequency} interactions, last contact: ${formatLastContact(suggestion.lastContact)}`
      };
      
      const response = await api.invoke('contact:create', contactData);
      
      if (response.success) {
        // Remove from suggestions list
        setGmailSuggestions(prev => prev.filter(s => s.id !== suggestion.id));
        // Show success feedback could be added here
      }
    } catch (error) {
      console.error('Error adding Gmail contact:', error);
    }
  };

  // Show LinkedIn enrichment for specific contact
  if (selectedContactId) {
    const contactFullName = contact ? `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unnamed Contact' : '';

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
              disabled={loadingProfile || !contact}
              size="sm"
              className="flex items-center gap-2"
            >
              {loadingProfile ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              {loadingProfile ? 'Searching...' : 'Enhance'}
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto">
          <div className="p-4 space-y-6">
            {/* Contact Basic Info */}
            {contact && (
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
            )}

            {/* Enhancement Results */}
            {loadingProfile && (
              <Card>
                <CardContent className="p-6">
                  <div className="flex items-center gap-3 text-blue-600 mb-4">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Searching public profiles...</span>
                  </div>
                  
                  {/* Debug Information */}
                  {debugInfo.length > 0 && (
                    <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 border">
                      <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">Debug Information:</h4>
                      <div className="space-y-1 max-h-32 overflow-y-auto">
                        {debugInfo.map((info, index) => (
                          <div key={index} className="text-xs text-gray-600 dark:text-gray-400 font-mono">
                            {info}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {profileError && (
              <div className="space-y-3">
                <Alert className="border-red-200 bg-red-50">
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                  <AlertDescription className="text-red-700">
                    {profileError}
                    <Button
                      onClick={enhanceContact}
                      variant="link"
                      size="sm"
                      className="ml-2 h-auto p-0 text-red-700 underline"
                    >
                      Try again
                    </Button>
                  </AlertDescription>
                </Alert>
                
                {/* Debug Information for error cases */}
                {debugInfo.length > 0 && (
                  <Card>
                    <CardContent className="p-4">
                      <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 border">
                        <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">Debug Information:</h4>
                        <div className="space-y-1 max-h-32 overflow-y-auto">
                          {debugInfo.map((info, index) => (
                            <div key={index} className="text-xs text-gray-600 dark:text-gray-400 font-mono">
                              {info}
                            </div>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {profileData && !loadingProfile && (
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

                {/* Debug Information for completed enhancement */}
                {debugInfo.length > 0 && (
                  <Card>
                    <CardContent className="p-4">
                      <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-3 border">
                        <h4 className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">Search History:</h4>
                        <div className="space-y-1 max-h-32 overflow-y-auto">
                          {debugInfo.map((info, index) => (
                            <div key={index} className="text-xs text-gray-600 dark:text-gray-400 font-mono">
                              {info}
                            </div>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                <Tabs defaultValue="linkedin" className="w-full">
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="linkedin" disabled={!profileData.linkedin}>
                      <Building className="w-4 h-4 mr-2" />
                      LinkedIn
                    </TabsTrigger>
                    <TabsTrigger value="wikipedia" disabled={!profileData.wikipedia}>
                      <Globe className="w-4 h-4 mr-2" />
                      Wikipedia
                    </TabsTrigger>
                    <TabsTrigger value="history">
                      <TrendingUp className="w-4 h-4 mr-2" />
                      History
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
                              <button
                                onClick={() => window.electronAPI.openExternalUrl(profileData.linkedin.profileUrl)}
                                className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 text-sm hover:underline"
                              >
                                <ExternalLink className="w-4 h-4" />
                                View LinkedIn Profile
                              </button>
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

                  {/* Enrichment History Tab */}
                  <TabsContent value="history" className="mt-4">
                    <EnrichmentHistoryPanel 
                      contactId={selectedContactId!}
                      className="border-0 shadow-none p-0"
                    />
                  </TabsContent>
                </Tabs>

                {/* No Data Found */}
                {!profileData.linkedin && !profileData.wikipedia && (
                  <Card>
                    <CardContent className="p-6 text-center text-gray-500">
                      <AlertTriangle className="w-8 h-8 mx-auto mb-2 opacity-50" />
                      <p>No public profile data found</p>
                      <p className="text-xs mt-1">Try enhancing again or check the contact information</p>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {/* Placeholder when no enhancement has been run */}
            {!profileData && !loadingProfile && !profileError && (
              <div className="space-y-4">
                <Card>
                  <CardContent className="p-6 text-center text-gray-500">
                    <Search className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p>Click "Enhance" to search for public profile data</p>
                    <p className="text-xs mt-1">Searches LinkedIn and Wikipedia for additional information</p>
                  </CardContent>
                </Card>
                
                {/* Enrichment History (always available) */}
                <EnrichmentHistoryPanel 
                  contactId={selectedContactId!}
                  className="border-gray-200"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Show duplicates and Gmail suggestions for general contact intelligence
  return (
    <div className="h-full flex flex-col">
      <Tabs defaultValue="duplicates" className="w-full flex flex-col h-full">
        <TabsList className="grid w-full grid-cols-2 m-4 mb-0">
          <TabsTrigger value="duplicates" className="flex items-center gap-2">
            <Merge className="h-4 w-4" />
            Duplicates ({duplicates.length})
          </TabsTrigger>
          <TabsTrigger value="gmail" className="flex items-center gap-2">
            <Mail className="h-4 w-4" />
            Gmail Suggestions ({gmailSuggestions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="duplicates" className="flex-1 flex flex-col">
          <div className="flex items-center justify-between p-4 pb-2">
            <div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
                Duplicate Detection
              </h3>
              {scannedContactsCount !== null && (
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                  Scanned {scannedContactsCount} contacts
                </p>
              )}
            </div>
            <Button 
              onClick={scanForDuplicates}
              disabled={isScanning}
              size="sm"
              variant="outline"
            >
              {isScanning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Scanning...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Rescan
                </>
              )}
            </Button>
          </div>
          
          <div className="flex-1 overflow-y-auto px-4 pb-4">
            {isLoadingDuplicates ? (
              <div className="flex items-center justify-center p-6">
                <Loader2 className="h-6 w-6 animate-spin mr-2" />
                <span>Scanning for duplicates...</span>
              </div>
            ) : duplicates.length === 0 ? (
              <Card>
                <CardContent className="p-6 text-center">
                  <CheckCircle className="h-12 w-12 mx-auto text-green-500 mb-4" />
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    No Duplicates Found
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Your contact database looks clean!
                  </p>
                </CardContent>
              </Card>
            ) : (
            <div className="space-y-3">
              {duplicates.map((duplicate) => (
                <Card key={duplicate.id} className="border-l-4 border-l-orange-500">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h4 className="font-medium text-gray-900 dark:text-gray-100">
                            {duplicate.name}
                          </h4>
                          <Badge className={getConfidenceColor(duplicate.confidence)}>
                            {duplicate.confidence}% match
                          </Badge>
                        </div>
                        
                        <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                          {duplicate.email}
                        </p>
                        
                        {duplicate.company && (
                          <p className="text-sm text-gray-500 dark:text-gray-500 mb-2">
                            {duplicate.company}
                          </p>
                        )}
                        
                        {duplicate.conflictFields.length > 0 && (
                          <div className="mb-3">
                            <p className="text-xs text-gray-500 dark:text-gray-500 mb-1">
                              Conflicting fields:
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {duplicate.conflictFields.map((field) => (
                                <Badge key={field} variant="outline" className="text-xs">
                                  {field}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      
                      <div className="flex gap-2 ml-4">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => showMergePreview(duplicate.id)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => mergeDuplicate(duplicate.id)}
                          disabled={mergeInProgress === duplicate.id}
                        >
                          {mergeInProgress === duplicate.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Merge className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
          </div>
        </TabsContent>

        <TabsContent value="gmail" className="flex-1 flex flex-col">
          <div className="flex items-center justify-between p-4 pb-2">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              Gmail Contact Suggestions
            </h3>
            <Button 
              onClick={loadGmailSuggestions}
              disabled={isLoadingGmail}
              size="sm"
              variant="outline"
            >
              {isLoadingGmail ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Loading...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Refresh
                </>
              )}
            </Button>
          </div>
          
          <div className="flex-1 overflow-y-auto px-4 pb-4">
            {isLoadingGmail ? (
              <div className="flex items-center justify-center p-6">
                <Loader2 className="h-6 w-6 animate-spin mr-2" />
                <span>Loading Gmail suggestions...</span>
              </div>
            ) : gmailSuggestions.length === 0 ? (
              <Card>
                <CardContent className="p-6 text-center">
                  <Mail className="h-12 w-12 mx-auto text-gray-400 mb-4" />
                  <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    No New Contacts Found
                  </p>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    We&apos;ll suggest new contacts as you receive emails
                  </p>
                </CardContent>
              </Card>
            ) : (
            <div className="space-y-2">
              {gmailSuggestions.map((suggestion) => {
                const frequencyBadge = getFrequencyBadge(suggestion.frequency);
                const relevanceBadge = getRelevanceBadge(suggestion.relevanceScore, suggestion.relationshipType);
                const hasLLMAnalysis = suggestion.relevanceScore !== undefined;
                
                return (
                  <Card key={suggestion.id} className={`border-l-4 ${
                    hasLLMAnalysis && suggestion.relevanceScore >= 0.8 ? 'border-l-green-500' :
                    hasLLMAnalysis && suggestion.relevanceScore >= 0.6 ? 'border-l-orange-500' :
                    hasLLMAnalysis && suggestion.relevanceScore >= 0.4 ? 'border-l-blue-500' :
                    'border-l-gray-400'
                  }`}>
                    <CardContent className="p-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          <Avatar className="h-8 w-8 flex-shrink-0">
                            <AvatarImage src={`https://www.gravatar.com/avatar/${btoa(suggestion.email)}?d=identicon&s=32`} />
                            <AvatarFallback className="text-xs">
                              {suggestion.name.split(' ').map(n => n[0]).join('').toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <h4 className="font-medium text-sm text-gray-900 dark:text-gray-100 truncate">
                                {suggestion.name}
                              </h4>
                              {hasLLMAnalysis ? (
                                <Badge variant={relevanceBadge.variant} className="text-xs">
                                  {relevanceBadge.label}
                                </Badge>
                              ) : (
                                <Badge variant={frequencyBadge.variant} className="text-xs">
                                  {frequencyBadge.label}
                                </Badge>
                              )}
                              {hasLLMAnalysis && (
                                <Badge variant="outline" className="text-xs">
                                  {formatRelevanceScore(suggestion.relevanceScore)}
                                </Badge>
                              )}
                            </div>
                            
                            <p className="text-xs text-gray-600 dark:text-gray-400 truncate mb-1">
                              {suggestion.email}
                            </p>
                            
                            <div className="flex items-center gap-3 text-xs text-gray-500 dark:text-gray-500">
                              <span>{suggestion.frequency} emails</span>
                              <span>Last: {formatLastContact(suggestion.lastContact)}</span>
                              {suggestion.additionalData?.company && (
                                <span className="truncate">at {suggestion.additionalData.company}</span>
                              )}
                            </div>

                            {/* LLM Analysis Insights */}
                            {hasLLMAnalysis && suggestion.analysisMetadata?.keyIndicators && suggestion.analysisMetadata.keyIndicators.length > 0 && (
                              <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-700">
                                <p className="text-xs text-gray-600 dark:text-gray-400 mb-1">
                                  <strong>AI Analysis:</strong>
                                </p>
                                <div className="flex flex-wrap gap-1">
                                  {suggestion.analysisMetadata.keyIndicators.slice(0, 2).map((indicator, index) => (
                                    <Badge key={index} variant="outline" className="text-xs px-1 py-0">
                                      {indicator}
                                    </Badge>
                                  ))}
                                  {suggestion.analysisMetadata.keyIndicators.length > 2 && (
                                    <Badge variant="outline" className="text-xs px-1 py-0">
                                      +{suggestion.analysisMetadata.keyIndicators.length - 2} more
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-xs text-gray-500">
                                    Business: {Math.round((suggestion.analysisMetadata.businessRelevance || 0) * 100)}%
                                  </span>
                                  <span className="text-xs text-gray-500">
                                    Engagement: {Math.round((suggestion.analysisMetadata.engagementQuality || 0) * 100)}%
                                  </span>
                                  <span className="text-xs text-gray-500">
                                    Confidence: {Math.round((suggestion.analysisMetadata.confidence || 0) * 100)}%
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                        
                        <div className="flex gap-1 ml-3 flex-shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => rejectGmailSuggestion(suggestion.id)}
                            className="h-7 w-7 p-0"
                            title="Reject and remove from list"
                          >
                            <XCircle className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => addGmailContactDirect(suggestion)}
                            className="h-7 px-2 text-xs"
                            title="Add to contacts"
                          >
                            <UserPlus className="h-3 w-3 mr-1" />
                            Add
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
          </div>
        </TabsContent>
      </Tabs>

      {(duplicates.length > 0 || gmailSuggestions.length > 0) && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {duplicates.length > 0 && (
              <span>Found {duplicates.length} potential duplicate{duplicates.length !== 1 ? 's' : ''}. </span>
            )}
            {gmailSuggestions.length > 0 && (
              <span>
                Found {gmailSuggestions.length} new contact suggestion{gmailSuggestions.length !== 1 ? 's' : ''} from Gmail
                {gmailSuggestions.some(s => s.relevanceScore !== undefined) && 
                  <span className="text-green-600 dark:text-green-400"> (AI-enhanced)</span>
                }.
              </span>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Modals */}
      <DuplicateMergeModal
        open={mergeModalOpen}
        onOpenChange={setMergeModalOpen}
        mergeData={selectedMergeData}
        onConfirmMerge={handleConfirmMerge}
        loading={mergeInProgress !== null}
      />

      <GmailContactModal
        open={gmailModalOpen}
        onOpenChange={setGmailModalOpen}
        contactId={selectedGmailContactId}
        onAddContact={addGmailContact}
        loading={false}
      />
    </div>
  );
};

export default ContactIntelligencePanel;