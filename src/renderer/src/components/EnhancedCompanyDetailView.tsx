import React, { useState, useEffect, useCallback } from 'react';
import { logger } from '../utils/logger';
import {
  Building2,
  Globe,
  Users,
  MapPin,
  Calendar,
  DollarSign,
  TrendingUp,
  ExternalLink,
  ArrowLeft,
  Eye,
  EyeOff,
  Network,
  Info,
  Phone,
  Mail,
  Linkedin,
  UserCheck,
  ChevronDown,
  ChevronUp,
  Sparkles,
  BarChart3,
  Brain,
  Settings,
  Share,
  BookmarkPlus,
  AlertCircle,
} from 'lucide-react';
import { cn } from '../utils/cn';

import { Button, Badge, Separator } from '../ui';
import { Card, CardContent, CardHeader, CardTitle } from '../ui';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui';
import { Alert, AlertDescription } from '../ui';
import { RelationshipGraph } from './RelationshipGraph';
import CompanyInsightsPanel from './CompanyInsightsPanel';
// CompanyEnhancementModal removed - focusing on contact enrichment
// CompanyAnalyticsDashboard removed - component no longer exists

interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contact_count: number;
  created_at: string;
  updated_at: string;
}

interface Entity {
  id: string;
  name: string;
  type:
    | 'person'
    | 'company'
    | 'event'
    | 'project'
    | 'location'
    | 'skill'
    | 'topic';
  subtype?: string;
  metadata?: Record<string, any>;
  confidence_score: number;
  source: string;
  created_at: string;
  updated_at: string;
  observations?: Observation[];
  relations_from?: EntityRelation[];
  relations_to?: EntityRelation[];
}

interface Observation {
  id: string;
  entity_id: string;
  content: string;
  observation_type:
    | 'identity'
    | 'behavior'
    | 'preference'
    | 'goal'
    | 'fact'
    | 'skill'
    | 'interest'
    | 'communication_style'
    | 'availability';
  category?: string;
  value_type: 'text' | 'number' | 'boolean' | 'date' | 'json';
  structured_value?: any;
  confidence_score: number;
  source: string;
  source_reference?: string;
  tags?: string;
  validated_by_user: boolean;
  created_at: string;
  updated_at: string;
}

interface EntityRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  relation_subtype?: string;
  strength: number;
  confidence_score: number;
  is_bidirectional: boolean;
  start_date?: string;
  end_date?: string;
  metadata?: Record<string, any>;
  source: string;
  created_at: string;
  updated_at: string;
  from_entity?: Entity;
  to_entity?: Entity;
}

interface Contact {
  id: string;
  first_name: string;
  last_name: string;
  email?: string;
  phone?: string;
  job_title?: string;
  linkedin?: string;
  notes?: string;
  company?: string;
  created_at: string;
  updated_at: string;
}

interface EntityNetwork {
  center_entity: Entity;
  entities: Entity[];
  relations: EntityRelation[];
}

interface EnhancedCompanyDetailViewProps {
  company: Company;
  onBack: () => void;
}

const EnhancedCompanyDetailView: React.FC<EnhancedCompanyDetailViewProps> = ({
  company,
  onBack,
}) => {
  const [entity, setEntity] = useState<Entity | null>(null);
  const [entityNetwork, setEntityNetwork] = useState<EntityNetwork | null>(
    null
  );
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [showAllObservations, setShowAllObservations] = useState(false);
  const [expandedSections, setExpandedSections] = useState<
    Record<string, boolean>
  >({
    financial: true,
    identity: true,
    facts: true,
  });

  // Enhanced state management
  const [lastEnhancement, _setLastEnhancement] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [shareUrl, setShareUrl] = useState('');

  const loadCompanyDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const contactsResponse = await window.api?.invoke(
        'company:getContactsByCompanyId',
        company.id
      );
      if (contactsResponse) {
        setContacts(contactsResponse);
      }
      try {
        const entityResponse =
          await window.api?.knowledgeGraph?.getEntityByCompanyId(company.id);
        if (entityResponse?.success && entityResponse.data) {
          const entityData = entityResponse.data;
          setEntity(entityData);
          const networkResponse =
            await window.api?.knowledgeGraph?.getEntityNetwork(
              entityData.id,
              2
            );
          if (networkResponse?.success && networkResponse.data) {
            setEntityNetwork(networkResponse.data);
          }
        }
      } catch (_kgError) {
        logger.info('Knowledge graph data not available for this company');
      }
      const bookmarkStatus = await window.api?.invoke(
        'company:getBookmarkStatus',
        company.id
      );
      if (bookmarkStatus?.success) {
        setBookmarked(bookmarkStatus.data);
      }
    } catch (err) {
      logger.error('Error loading company details:', { error: err });
      setError('Failed to load company details');
    } finally {
      setLoading(false);
    }
  }, [company.id]);

  const generateShareUrl = useCallback(() => {
    const baseUrl = window.location.origin;
    const url = `${baseUrl}/companies/${company.id}`;
    setShareUrl(url);
  }, [company.id]);

  useEffect(() => {
    void loadCompanyDetails();
    generateShareUrl();
  }, [company.id, loadCompanyDetails, generateShareUrl]);

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${company.name} - Company Profile`,
          text: `Check out ${company.name}'s detailed company profile`,
          url: shareUrl,
        });
      } catch (err) {
        logger.info('Error sharing:', { error: err });
        fallbackShare();
      }
    } else {
      fallbackShare();
    }
  };

  const fallbackShare = () => {
    navigator.clipboard.writeText(shareUrl);
    // You could show a toast notification here
    logger.info('URL copied to clipboard');
  };

  const handleBookmark = async () => {
    try {
      const result = await window.api?.invoke(
        'company:toggleBookmark',
        company.id
      );
      if (result?.success) {
        setBookmarked(!bookmarked);
      }
    } catch (err) {
      logger.error('Error toggling bookmark:', { error: err });
    }
  };

  // handleEnhancementComplete removed - company enhancement functionality disabled

  const formatUrl = (url?: string): string => {
    if (!url) return '';
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      return `https://${url}`;
    }
    return url;
  };

  const groupObservationsByCategory = (observations: Observation[]) => {
    const grouped: Record<string, Observation[]> = {};
    observations.forEach((obs) => {
      const category = obs.category || 'general';
      if (!grouped[category]) {
        grouped[category] = [];
      }
      grouped[category].push(obs);
    });
    return grouped;
  };

  const getCategoryIcon = (category: string) => {
    switch (category.toLowerCase()) {
      case 'financial':
        return <DollarSign className="h-4 w-4" />;
      case 'website':
        return <Globe className="h-4 w-4" />;
      case 'stock_symbol':
        return <TrendingUp className="h-4 w-4" />;
      case 'description':
        return <Info className="h-4 w-4" />;
      case 'history':
        return <Calendar className="h-4 w-4" />;
      case 'size':
        return <Users className="h-4 w-4" />;
      default:
        return <Info className="h-4 w-4" />;
    }
  };

  const getCategoryColor = (category: string) => {
    switch (category.toLowerCase()) {
      case 'financial':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'website':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'stock_symbol':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'description':
        return 'bg-gray-100 text-gray-800 border-gray-200';
      case 'history':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'size':
        return 'bg-indigo-100 text-indigo-800 border-indigo-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const prepareGraphData = () => {
    if (!entityNetwork) return null;

    const nodes = entityNetwork.entities.map((ent) => ({
      id: ent.id,
      label: ent.name,
      type: ent.type,
      subType: ent.subtype,
      data: ent,
      size: ent.id === entity?.id ? 25 : ent.type === 'person' ? 15 : 20,
    }));

    const edges = entityNetwork.relations.map((rel) => ({
      id: rel.id,
      source: rel.from_entity_id,
      target: rel.to_entity_id,
      label: rel.relation_type.replace(/_/g, ' '),
      type: rel.relation_type,
      strength: rel.strength,
      data: rel,
    }));

    return { nodes, edges };
  };

  const toggleSection = (sectionName: string) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionName]: !prev[sectionName],
    }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <Building2 className="h-8 w-8 animate-pulse text-muted-foreground mx-auto mb-2" />
          <p className="text-muted-foreground">Loading company details...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Enhanced Header */}
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="h-8 w-8 p-0"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {company.name}
          </h1>
          <p className="text-muted-foreground">
            {company.industry && <span>{company.industry}</span>}
            {company.industry && company.location && <span> • </span>}
            {company.location && <span>{company.location}</span>}
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => logger.info('Company enhancement coming soon')}
            className="flex items-center gap-2"
            disabled
          >
            <Sparkles className="h-4 w-4" />
            Enhance
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleBookmark}
            className={cn(
              'flex items-center gap-2',
              bookmarked && 'bg-yellow-50 border-yellow-200 text-yellow-800'
            )}
          >
            <BookmarkPlus className="h-4 w-4" />
            {bookmarked ? 'Bookmarked' : 'Bookmark'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleShare}
            className="flex items-center gap-2"
          >
            <Share className="h-4 w-4" />
            Share
          </Button>
        </div>

        {/* Status Badges */}
        <div className="flex items-center gap-2">
          {entity && (
            <Badge
              variant="outline"
              className="bg-green-100 text-green-800 border-green-200"
            >
              <Network className="h-3 w-3 mr-1" />
              Knowledge Graph
            </Badge>
          )}
          {lastEnhancement && (
            <Badge
              variant="outline"
              className="bg-blue-100 text-blue-800 border-blue-200"
            >
              <Sparkles className="h-3 w-3 mr-1" />
              Enhanced
            </Badge>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full grid-cols-6">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="contacts">
            Contacts ({contacts.length})
          </TabsTrigger>
          <TabsTrigger value="insights" disabled={!entity}>
            <Brain className="h-4 w-4 mr-1" />
            AI Insights
          </TabsTrigger>
          <TabsTrigger value="analytics" disabled={!entity}>
            <BarChart3 className="h-4 w-4 mr-1" />
            Analytics
          </TabsTrigger>
          <TabsTrigger value="network" disabled={!entityNetwork}>
            Network
          </TabsTrigger>
          <TabsTrigger value="settings">
            <Settings className="h-4 w-4" />
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Basic Information */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5" />
                  Company Information
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {company.website && (
                    <div className="flex items-center gap-2">
                      <Globe className="h-4 w-4 text-muted-foreground" />
                      <a
                        href={formatUrl(company.website)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 flex items-center gap-1"
                      >
                        {company.website}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}

                  {company.industry && (
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-muted-foreground" />
                      <span>{company.industry}</span>
                    </div>
                  )}

                  {company.location && (
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      <span>{company.location}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span>{company.contact_count} contacts</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span>
                      Added {new Date(company.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {lastEnhancement && (
                  <div className="pt-4 border-t">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Sparkles className="h-4 w-4" />
                      Last enhanced:{' '}
                      {new Date(lastEnhancement).toLocaleDateString()}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Enhanced Quick Stats */}
            <Card>
              <CardHeader>
                <CardTitle>Quick Stats</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">
                      Contacts
                    </span>
                    <Badge variant="outline">{company.contact_count}</Badge>
                  </div>
                  {entity && (
                    <>
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">
                          Knowledge Items
                        </span>
                        <Badge variant="outline">
                          {entity.observations?.length || 0}
                        </Badge>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">
                          Relationships
                        </span>
                        <Badge variant="outline">
                          {(entity.relations_from?.length || 0) +
                            (entity.relations_to?.length || 0)}
                        </Badge>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-muted-foreground">
                          Confidence Score
                        </span>
                        <Badge variant="outline">
                          {Math.round(entity.confidence_score * 100)}%
                        </Badge>
                      </div>
                    </>
                  )}
                  <Separator />
                  <div className="space-y-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() =>
                        logger.info('Company enhancement coming soon')
                      }
                      disabled
                    >
                      <Sparkles className="h-4 w-4 mr-2" />
                      Enhance Data
                    </Button>
                    {!entity && (
                      <p className="text-xs text-muted-foreground text-center">
                        Create knowledge graph profile for advanced insights
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Knowledge Graph Insights */}
          {entity && entity.observations && entity.observations.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Network className="h-5 w-5" />
                    Knowledge Graph Insights
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllObservations(!showAllObservations)}
                    className="h-8"
                  >
                    {showAllObservations ? (
                      <>
                        <EyeOff className="h-4 w-4 mr-1" />
                        Show Less
                      </>
                    ) : (
                      <>
                        <Eye className="h-4 w-4 mr-1" />
                        Show All
                      </>
                    )}
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {Object.entries(
                    groupObservationsByCategory(entity.observations)
                  ).map(([category, observations]) => {
                    const isExpanded = expandedSections[category];
                    const displayObservations = showAllObservations
                      ? observations
                      : observations.slice(0, 2);

                    return (
                      <div key={category} className="space-y-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleSection(category)}
                          className="h-auto p-2 w-full justify-between"
                        >
                          <div className="flex items-center gap-2">
                            {getCategoryIcon(category)}
                            <span className="font-medium capitalize">
                              {category.replace(/_/g, ' ')}
                            </span>
                            <Badge variant="outline" className="text-xs">
                              {observations.length}
                            </Badge>
                          </div>
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </Button>

                        {isExpanded && (
                          <div className="pl-4 space-y-2">
                            {displayObservations.map((obs) => (
                              <div
                                key={obs.id}
                                className={cn(
                                  'p-3 rounded-lg border text-sm',
                                  getCategoryColor(category)
                                )}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="flex-1">{obs.content}</span>
                                  <Badge variant="outline" className="text-xs">
                                    {Math.round(obs.confidence_score * 100)}%
                                  </Badge>
                                </div>
                                {obs.source !== 'manual' && (
                                  <div className="text-xs text-muted-foreground mt-1">
                                    Source: {obs.source.replace(/_/g, ' ')}
                                  </div>
                                )}
                              </div>
                            ))}
                            {!showAllObservations &&
                              observations.length > 2 && (
                                <div className="text-center">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setShowAllObservations(true)}
                                    className="text-xs"
                                  >
                                    Show {observations.length - 2} more...
                                  </Button>
                                </div>
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="contacts" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Contacts ({contacts.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {contacts.length === 0 ? (
                <div className="text-center py-8">
                  <Users className="mx-auto h-12 w-12 text-muted-foreground/50" />
                  <h3 className="mt-2 text-sm font-semibold text-muted-foreground">
                    No contacts found
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    No contacts have been added for this company yet.
                  </p>
                  <Button
                    className="mt-4"
                    onClick={() =>
                      logger.info('Company enhancement coming soon')
                    }
                    disabled
                  >
                    <Sparkles className="h-4 w-4 mr-2" />
                    Enhance to find contacts
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {contacts.map((contact) => (
                    <Card key={contact.id} className="relative">
                      <CardContent className="p-4">
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <UserCheck className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">
                              {contact.first_name} {contact.last_name}
                            </span>
                          </div>

                          {contact.job_title && (
                            <p className="text-sm text-muted-foreground">
                              {contact.job_title}
                            </p>
                          )}

                          <div className="space-y-1">
                            {contact.email && (
                              <div className="flex items-center gap-2 text-sm">
                                <Mail className="h-3 w-3 text-muted-foreground" />
                                <a
                                  href={`mailto:${contact.email}`}
                                  className="text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                                >
                                  {contact.email}
                                </a>
                              </div>
                            )}

                            {contact.phone && (
                              <div className="flex items-center gap-2 text-sm">
                                <Phone className="h-3 w-3 text-muted-foreground" />
                                <a
                                  href={`tel:${contact.phone}`}
                                  className="text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                                >
                                  {contact.phone}
                                </a>
                              </div>
                            )}

                            {contact.linkedin && (
                              <div className="flex items-center gap-2 text-sm">
                                <Linkedin className="h-3 w-3 text-muted-foreground" />
                                <a
                                  href={contact.linkedin}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 flex items-center gap-1"
                                >
                                  LinkedIn
                                  <ExternalLink className="h-2 w-2" />
                                </a>
                              </div>
                            )}
                          </div>

                          {contact.notes && (
                            <div className="mt-2 pt-2 border-t">
                              <p className="text-xs text-muted-foreground">
                                {contact.notes}
                              </p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="insights" className="space-y-6">
          {entity && (
            <CompanyInsightsPanel
              companyId={company.id}
              companyName={company.name}
              entityId={entity.id}
              contacts={contacts}
              observations={entity.observations || []}
              relationships={[
                ...(entity.relations_from || []),
                ...(entity.relations_to || []),
              ]}
            />
          )}
        </TabsContent>

        <TabsContent value="analytics" className="space-y-6">
          {/* CompanyAnalyticsDashboard component was removed */}
          <div className="text-center text-muted-foreground py-8">
            Analytics dashboard coming soon
          </div>
        </TabsContent>

        <TabsContent value="network" className="space-y-6">
          {entityNetwork && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Network className="h-5 w-5" />
                  Network Visualization
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-96 w-full border rounded-lg bg-gray-50 dark:bg-gray-900">
                  <RelationshipGraph
                    data={prepareGraphData()!}
                    width={800}
                    height={384}
                    options={{
                      centerNodeId: entity?.id,
                      nodeColors: {
                        company: '#9333ea',
                        person: '#4f46e5',
                        default: '#64748b',
                      },
                      showLabels: true,
                      animated: true,
                    }}
                    onNodeClick={(nodeId) => {
                      const clickedEntity = entityNetwork.entities.find(
                        (e) => e.id === nodeId
                      );
                      if (clickedEntity) {
                        logger.info('Clicked entity:', clickedEntity);
                      }
                    }}
                  />
                </div>
                <div className="mt-4 text-sm text-muted-foreground">
                  <p>
                    Interactive network showing {company.name} and related
                    entities. Drag nodes to rearrange, scroll to zoom, and click
                    nodes for details.
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="settings" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Company Settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium">Auto-Enhancement</h4>
                    <p className="text-sm text-muted-foreground">
                      Automatically enhance company data from web sources
                    </p>
                  </div>
                  <Button variant="outline" size="sm" disabled>
                    Coming Soon
                  </Button>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium">Share URL</h4>
                    <p className="text-sm text-muted-foreground">{shareUrl}</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={fallbackShare}>
                    Copy URL
                  </Button>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium">Export Data</h4>
                    <p className="text-sm text-muted-foreground">
                      Export company profile and analytics
                    </p>
                  </div>
                  <Button variant="outline" size="sm" disabled>
                    Export JSON
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Company Enhancement Modal removed - focusing on contact enrichment */}
    </div>
  );
};

export default EnhancedCompanyDetailView;
