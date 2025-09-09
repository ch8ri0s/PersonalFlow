# PersonalFlow CRM - Company Intelligence Features

## Overview

This document contains the approved user stories and technical requirements for PersonalFlow CRM's company intelligence features, including automatic company extraction, knowledge graph network mapping, and contact clustering capabilities.

**Approval Status**: ✅ **APPROVED for Development** (Grade A-, 88% confidence)  
**Last Updated**: 2025-09-09  
**Review Cycle**: Product Manager → Reviewer → Revision → Final Approval

---

## Epic 1: Automatic Company Extraction

### US-C001: Extract Companies from Email Addresses
**As a** networker  
**I want** companies to be automatically extracted from contact email addresses  
**So that** I can build a comprehensive company database without manual data entry

**Acceptance Criteria**:
- [ ] System automatically extracts company names from corporate email domains (@company.com, @division.company.com)
- [ ] Extraction handles common email patterns and edge cases (including international domains)
- [ ] Algorithm uses multi-strategy approach with confidence scoring (pattern matching, domain parsing, known company database)
- [ ] Extraction process completes in <200ms for individual contacts
- [ ] User can review and approve suggested company extractions before saving
- [ ] System learns from user corrections to improve future extractions
- [ ] All extraction data is stored locally with encryption

**Technical Requirements**:
- Multi-strategy extraction algorithm with fallback mechanisms
- Domain pattern recognition with international TLD support
- Confidence scoring system (0.0-1.0) for extraction quality
- User feedback learning system for algorithm improvement
- Performance target: <200ms per contact extraction

**Priority**: MUST HAVE  
**Story Points**: 13  
**Dependencies**: Contact creation system, company data model

---

### US-C002: Enrich Company Information
**As a** privacy-conscious connector  
**I want** to optionally enrich company profiles with additional business information  
**So that** I can understand companies in my network while maintaining privacy control

**Acceptance Criteria**:
- [ ] User can choose to enable company enrichment with explicit consent
- [ ] Enrichment sources are clearly disclosed to user
- [ ] System provides industry classification, size estimates, and basic company details
- [ ] User has granular control over what information to accept
- [ ] All enrichment happens with user consent and can be disabled
- [ ] Enrichment data is stored locally and can be deleted
- [ ] System provides audit trail of enrichment sources

**Technical Requirements**:
- Privacy-controlled enrichment with explicit user consent
- Multiple data source integration with source attribution
- Granular consent management per enrichment type
- Local caching of enrichment data with expiration
- Audit logging of all external data requests

**Privacy Considerations**:
- No automatic external requests without user consent
- User can disable enrichment at any time
- Complete data deletion capabilities
- Source attribution for all enriched data

**Priority**: SHOULD HAVE  
**Story Points**: 21  
**Dependencies**: US-C001, privacy dashboard, external API integrations

---

### US-C003: Manual Company Management
**As a** relationship manager  
**I want** to create and manage company profiles manually  
**So that** I can organize my network around organizations that matter to me

**Acceptance Criteria**:
- [ ] I can create company profiles with custom information (name, industry, size, notes)
- [ ] I can edit and update company information as needed
- [ ] I can merge duplicate company entries with confirmation
- [ ] I can set custom tags and categories for companies
- [ ] I can add notes and context about my relationship with companies
- [ ] I can associate multiple contacts with each company
- [ ] I can track relationship strength and interaction history with companies

**Technical Requirements**:
- Full CRUD operations for company entities
- Duplicate detection and merging capabilities
- Hierarchical company relationships (parent/subsidiary)
- Company-contact association management
- Company interaction timeline aggregation

**Priority**: MUST HAVE  
**Story Points**: 8  
**Dependencies**: Company data model, contact association system

---

## Epic 2: Knowledge Graph Network Mapping

### US-C004: Track Employment Relationships
**As a** networker  
**I want** to track current and historical employment relationships for my contacts  
**So that** I can understand career progressions and maintain accurate professional context

**Acceptance Criteria**:
- [ ] I can record current employment information for contacts (company, title, start date)
- [ ] I can track employment history with previous companies and roles
- [ ] System automatically suggests employment updates based on email domain changes
- [ ] I can see employment timeline for each contact
- [ ] I can track employment overlaps to identify potential connections
- [ ] Employment data is encrypted and stored locally
- [ ] I can export employment relationship data for analysis

**Technical Requirements**:
- Temporal employment tracking with start/end dates
- Automatic employment change detection from email patterns
- Employment overlap analysis for connection discovery
- Timeline visualization capabilities
- Efficient querying for large employment datasets

**Data Model**:
```sql
-- Enhanced employment relationships
CREATE TABLE employment_relationships (
  id UUID PRIMARY KEY,
  contact_id UUID REFERENCES contacts(id),
  company_id UUID REFERENCES companies(id),
  title VARCHAR(255),
  department VARCHAR(255),
  start_date DATE,
  end_date DATE,
  is_current BOOLEAN DEFAULT FALSE,
  confidence_score REAL DEFAULT 1.0,
  source VARCHAR(50), -- manual, email_detection, enrichment
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**Priority**: MUST HAVE  
**Story Points**: 13  
**Dependencies**: US-C001, US-C003, contact management system

---

### US-C005: Visualize Professional Network
**As a** privacy-conscious connector  
**I want** to visualize my professional network as a knowledge graph  
**So that** I can discover connections and relationship opportunities

**Acceptance Criteria**:
- [ ] I can view my network as an interactive graph showing contacts and companies
- [ ] Graph shows different relationship types (current employment, past employment, mutual connections)
- [ ] I can filter the graph by company, industry, time period, or relationship strength
- [ ] Graph supports progressive disclosure to handle large networks (50,000+ contacts)
- [ ] I can search for specific paths between contacts through companies
- [ ] Graph renders smoothly with adaptive complexity based on dataset size
- [ ] All graph data processing happens locally

**Technical Requirements**:
- Interactive network visualization with D3.js or similar
- Progressive rendering for large datasets (virtualized viewport)
- Multi-tier caching for performance optimization
- Streaming graph processing with throttled operations
- Memory management with 512MB operational limit
- Adaptive complexity based on network size

**Performance Targets**:
- Initial graph render: <2 seconds for 10,000 contacts
- Graph interaction response: <100ms for navigation
- Memory usage: <512MB for typical network sizes
- Progressive loading for networks >25,000 contacts

**Priority**: SHOULD HAVE  
**Story Points**: 21  
**Dependencies**: US-C004, graph visualization libraries, performance optimization

---

### US-C006: Discover Mutual Connections
**As a** relationship manager  
**I want** to discover mutual connections through company relationships  
**So that** I can leverage warm introductions and strengthen my network

**Acceptance Criteria**:
- [ ] System identifies contacts who have worked at the same companies
- [ ] I can see mutual connections with timing overlap analysis
- [ ] System suggests potential introductions based on shared company history
- [ ] I can search for contacts at specific companies or in specific roles
- [ ] Connection discovery considers both current and historical employment
- [ ] I can save and organize discovered connection opportunities
- [ ] Discovery algorithms respect privacy settings and user preferences

**Technical Requirements**:
- Efficient algorithms for connection discovery across employment history
- Temporal overlap analysis for meaningful connection identification
- Connection strength scoring based on multiple factors
- Privacy-preserving discovery algorithms
- Caching strategies for frequently accessed connections

**Privacy Considerations**:
- All discovery happens locally without external data sharing
- User control over what information is used for discovery
- Respect for contact privacy preferences
- No automatic contact suggestions without user consent

**Priority**: SHOULD HAVE  
**Story Points**: 13  
**Dependencies**: US-C004, US-C005, advanced search algorithms

---

## Epic 3: Contact Clustering with Tags

### US-C007: Automatic Company Tags
**As a** networker  
**I want** contacts to be automatically tagged with company information  
**So that** I can easily filter and group contacts by their professional affiliations

**Acceptance Criteria**:
- [ ] Contacts are automatically tagged with current company names
- [ ] Historical company tags are maintained for employment history
- [ ] Industry tags are automatically applied based on company information
- [ ] Department and role tags are created from employment details
- [ ] Users can enable/disable automatic tagging with granular control
- [ ] Tag hierarchy supports company → division → department structure
- [ ] Tags update automatically when employment information changes

**Technical Requirements**:
- Automatic tag generation from employment and company data
- Hierarchical tag structure with parent-child relationships
- Tag synchronization when employment data updates
- Bulk tag operations for large contact databases
- Tag conflict resolution for multiple current employments

**Tag Categories**:
- Company tags: Current and historical employers
- Industry tags: Technology, Finance, Healthcare, etc.
- Role tags: Engineering, Sales, Marketing, Executive, etc.
- Department tags: R&D, Operations, Business Development, etc.

**Priority**: MUST HAVE  
**Story Points**: 8  
**Dependencies**: US-C001, US-C004, tagging system enhancement

---

### US-C008: Visualize Contact Clusters
**As a** privacy-conscious connector  
**I want** to visualize how my contacts cluster around companies and industries  
**So that** I can understand the composition and gaps in my professional network

**Acceptance Criteria**:
- [ ] I can view contact distribution across companies in visual format
- [ ] Clustering shows both current and historical company affiliations
- [ ] Industry clustering reveals network composition patterns
- [ ] I can identify underrepresented industries or companies in my network
- [ ] Visualization supports different cluster sizes and complexity levels
- [ ] I can interact with clusters to explore contacts and relationships
- [ ] Clustering algorithms respect user privacy preferences

**Technical Requirements**:
- Multiple clustering algorithms (by company, industry, role, geography)
- Interactive clustering visualization with drill-down capabilities
- Progressive disclosure for complex cluster hierarchies
- Performance optimization for large contact datasets
- Customizable clustering parameters and filters

**Visualization Types**:
- Tree maps for hierarchical company representation
- Scatter plots for industry/role distribution
- Network graphs for connection clustering
- Heat maps for activity and relationship strength

**Priority**: SHOULD HAVE  
**Story Points**: 13  
**Dependencies**: US-C007, visualization libraries, clustering algorithms

---

### US-C009: Smart Tag Suggestions
**As a** relationship manager  
**I want** intelligent tag suggestions based on contact patterns and relationships  
**So that** I can maintain consistent and meaningful contact organization

**Acceptance Criteria**:
- [ ] System suggests relevant tags based on contact information patterns
- [ ] Suggestions consider relationship context and interaction history
- [ ] I can accept, modify, or reject tag suggestions
- [ ] System learns from my tagging patterns to improve suggestions
- [ ] Bulk tag operations support applying suggestions to multiple contacts
- [ ] Tag suggestions respect existing tag hierarchies and conventions
- [ ] Suggestions include confidence scores and reasoning

**Technical Requirements**:
- Machine learning algorithms for tag pattern recognition
- Confidence scoring for tag suggestions
- User feedback learning system
- Bulk operations with suggestion validation
- Tag consistency checking and conflict resolution

**Privacy Considerations**:
- All tag learning happens locally without external data sharing
- User control over suggestion algorithms and sensitivity
- Option to disable learning and suggestions completely
- Clear attribution for suggestion sources

**Priority**: COULD HAVE  
**Story Points**: 21  
**Dependencies**: US-C007, US-C008, machine learning libraries

---

## Epic 4: Company Profile Management

### US-C010: Comprehensive Company Profiles
**As a** networker  
**I want** detailed company profile pages with aggregated network information  
**So that** I can understand my relationship with organizations holistically

**Acceptance Criteria**:
- [ ] Each company has a dedicated profile page with complete information
- [ ] Profile shows all associated contacts with relationship details
- [ ] Profile includes interaction history aggregated across all company contacts
- [ ] I can see employment timeline showing when contacts joined/left the company
- [ ] Profile displays relationship strength and engagement metrics
- [ ] I can add company-specific notes and context information
- [ ] Profile shows network insights and connection opportunities within the company

**Technical Requirements**:
- Comprehensive company profile UI with tabbed organization
- Real-time aggregation of contact and interaction data
- Timeline visualization for employment changes
- Relationship strength calculations across multiple contacts
- Efficient querying for company-associated data

**Profile Sections**:
- Company overview and basic information
- Associated contacts with relationship details
- Interaction timeline and communication history
- Employment changes and org chart insights
- Network analysis and connection opportunities
- Personal notes and relationship context

**Priority**: MUST HAVE  
**Story Points**: 13  
**Dependencies**: US-C003, US-C004, interaction tracking system

---

### US-C011: Company Relationship Hierarchies
**As a** relationship manager  
**I want** to understand company hierarchies and subsidiary relationships  
**So that** I can navigate complex organizational structures effectively

**Acceptance Criteria**:
- [ ] I can define parent-subsidiary relationships between companies
- [ ] System displays company hierarchies in tree or network format
- [ ] Contact associations consider company hierarchy context
- [ ] I can search for contacts across company hierarchies
- [ ] Hierarchy information helps identify connection paths
- [ ] I can track acquisitions and organizational changes over time
- [ ] Hierarchy visualization supports complex multi-level structures

**Technical Requirements**:
- Hierarchical company data model with parent-child relationships
- Tree visualization components for organizational structures
- Recursive querying for hierarchy-based operations
- Timeline tracking for organizational changes
- Efficient algorithms for hierarchy navigation and search

**Data Model Enhancement**:
```sql
-- Company hierarchy relationships
CREATE TABLE company_hierarchies (
  id UUID PRIMARY KEY,
  parent_company_id UUID REFERENCES companies(id),
  child_company_id UUID REFERENCES companies(id),
  relationship_type VARCHAR(50), -- subsidiary, division, acquired, etc.
  effective_date DATE,
  end_date DATE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**Priority**: COULD HAVE  
**Story Points**: 21  
**Dependencies**: US-C010, hierarchy visualization libraries

---

### US-C012: Company-Based Contact Analysis
**As a** privacy-conscious connector  
**I want** to analyze my contact distribution across companies  
**So that** I can identify networking opportunities and relationship gaps

**Acceptance Criteria**:
- [ ] I can see contact distribution metrics across companies in my network
- [ ] Analysis identifies companies where I have strong vs. weak presence
- [ ] System suggests companies where I should expand my network
- [ ] Analysis considers both current and historical employment relationships
- [ ] I can compare my network composition to industry benchmarks (privacy-preserving)
- [ ] Analysis helps identify key influencers and relationship building opportunities
- [ ] All analysis data remains local and private

**Technical Requirements**:
- Statistical analysis algorithms for contact distribution
- Opportunity identification based on network gaps
- Influencer identification within company networks
- Privacy-preserving benchmarking without data sharing
- Customizable analysis parameters and metrics

**Analysis Metrics**:
- Contact concentration across top companies
- Relationship strength distribution by company
- Industry coverage analysis
- Key influencer identification
- Network growth opportunities

**Priority**: COULD HAVE  
**Story Points**: 13  
**Dependencies**: US-C010, US-C004, analytics framework

---

## Epic 5: Advanced Company Search and Filtering

### US-C013: Company-Based Contact Search
**As a** networker  
**I want** advanced search capabilities that include company and employment history  
**So that** I can quickly find contacts based on their professional context

**Acceptance Criteria**:
- [ ] I can search for contacts by current company, industry, or role
- [ ] Search includes historical employment information
- [ ] I can combine company filters with other contact attributes
- [ ] Search supports natural language queries ("contacts at tech companies in SF")
- [ ] Results show relevant company context and employment timeline
- [ ] Search is fast (<300ms) even with large contact databases
- [ ] Advanced filters support complex employment history queries

**Technical Requirements**:
- Enhanced full-text search with company and employment indexing
- Natural language query processing for company-related searches
- Complex boolean search support with employment history
- Performance optimization for multi-table queries
- Search result ranking with company relevance scoring

**Search Capabilities**:
- Current company and role filtering
- Historical employment search
- Industry and company size filtering
- Geographic company location search
- Employment duration and overlap queries
- Combination filters with contact attributes

**Priority**: MUST HAVE  
**Story Points**: 13  
**Dependencies**: US-C004, advanced search system, full-text indexing

---

## Technical Architecture

### Service Architecture

```typescript
// Company Intelligence Service
class CompanyIntelligenceService extends BaseService {
  async extractCompanyFromEmail(email: string): Promise<CompanyExtractionResult>
  async enrichCompanyInformation(companyId: string, options: EnrichmentOptions): Promise<CompanyEnrichmentResult>
  async detectEmploymentChanges(contactId: string): Promise<EmploymentChangeResult[]>
  async generateCompanyTags(companyId: string): Promise<TagSuggestion[]>
}

// Knowledge Graph Service Enhancement
class KnowledgeGraphService extends BaseService {
  async buildCompanyNetwork(options: NetworkOptions): Promise<NetworkGraph>
  async findMutualConnections(contactId: string, targetContactId: string): Promise<ConnectionPath[]>
  async discoverConnectionOpportunities(criteria: DiscoveryOptions): Promise<ConnectionOpportunity[]>
  async analyzeNetworkClusters(algorithm: ClusteringAlgorithm): Promise<NetworkCluster[]>
}

// Company Service
class CompanyService extends DatabaseService {
  async createCompany(companyData: CompanyCreationData): Promise<Company>
  async getCompanyProfile(companyId: string): Promise<CompanyProfile>
  async associateContactWithCompany(contactId: string, companyId: string, employment: EmploymentData): Promise<void>
  async getCompanyHierarchy(companyId: string): Promise<CompanyHierarchy>
}
```

### Database Schema Enhancements

```sql
-- Core company entity
CREATE TABLE companies (
  id UUID PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  domain VARCHAR(255),
  industry VARCHAR(100),
  size_category VARCHAR(50), -- startup, small, medium, large, enterprise
  founded_year INTEGER,
  headquarters_location VARCHAR(255),
  description TEXT,
  website_url VARCHAR(500),
  confidence_score REAL DEFAULT 1.0,
  is_verified BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Employment relationships with temporal data
CREATE TABLE employment_relationships (
  id UUID PRIMARY KEY,
  contact_id UUID REFERENCES contacts(id),
  company_id UUID REFERENCES companies(id),
  title VARCHAR(255),
  department VARCHAR(255),
  start_date DATE,
  end_date DATE,
  is_current BOOLEAN DEFAULT FALSE,
  confidence_score REAL DEFAULT 1.0,
  source VARCHAR(50), -- manual, email_detection, enrichment
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Company hierarchies for organizational structures
CREATE TABLE company_hierarchies (
  id UUID PRIMARY KEY,
  parent_company_id UUID REFERENCES companies(id),
  child_company_id UUID REFERENCES companies(id),
  relationship_type VARCHAR(50), -- subsidiary, division, acquired
  effective_date DATE,
  end_date DATE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Enhanced tags with company relationships
CREATE TABLE contact_tags (
  id UUID PRIMARY KEY,
  contact_id UUID REFERENCES contacts(id),
  tag_name VARCHAR(100) NOT NULL,
  tag_type VARCHAR(50), -- manual, company_auto, industry_auto, role_auto
  company_id UUID REFERENCES companies(id), -- for company-derived tags
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Performance optimization indexes
CREATE INDEX idx_companies_domain ON companies(domain);
CREATE INDEX idx_companies_industry ON companies(industry);
CREATE INDEX idx_employment_contact_current ON employment_relationships(contact_id, is_current);
CREATE INDEX idx_employment_company_current ON employment_relationships(company_id, is_current);
CREATE INDEX idx_employment_temporal ON employment_relationships(start_date, end_date);
CREATE INDEX idx_company_hierarchy ON company_hierarchies(parent_company_id, child_company_id);
CREATE INDEX idx_tags_company ON contact_tags(company_id, tag_type);
```

### Privacy and Security

#### Data Protection
- All company data stored locally with AES-256 encryption
- Biometric authentication for accessing sensitive company information
- Optional cloud sync with end-to-end encryption
- Complete data export and deletion capabilities

#### User Consent Management
```typescript
interface CompanyPrivacySettings {
  enableAutomaticExtraction: boolean;
  enableEnrichment: boolean;
  enrichmentSources: string[];
  shareNetworkInsights: boolean;
  retentionPolicy: 'indefinite' | '1year' | '2years' | '5years';
}
```

#### Audit and Compliance
- Comprehensive logging of all company data operations
- GDPR/CCPA compliance with right to deletion
- Privacy dashboard for user control
- Source attribution for all enriched data

---

## Implementation Roadmap

### Phase 1: Foundation (Weeks 1-8)
**Core Infrastructure**
- [ ] Company data model and database schema
- [ ] Basic company extraction from email addresses
- [ ] Employment relationship tracking
- [ ] Company profile pages

### Phase 2: Intelligence (Weeks 9-16)
**Smart Features**
- [ ] Knowledge graph construction and visualization
- [ ] Automatic company tagging
- [ ] Company information enrichment (privacy-controlled)
- [ ] Employment change detection

### Phase 3: Network Analysis (Weeks 17-24)
**Advanced Capabilities**
- [ ] Mutual connection discovery
- [ ] Contact clustering visualization
- [ ] Company-based search and filtering
- [ ] Network analysis and insights

### Phase 4: Advanced Features (Weeks 25-27)
**Enterprise Features**
- [ ] Company hierarchies and organizational structures
- [ ] Smart tag suggestions with ML
- [ ] Advanced analytics and reporting
- [ ] Performance optimization and scaling

**Total Timeline**: 27 weeks with comprehensive risk management and quality gates

---

## Success Metrics

### User Adoption Metrics
- **Company Extraction Usage**: 80% of new contacts have companies automatically extracted
- **Knowledge Graph Engagement**: 60% of users interact with network visualization monthly
- **Tag Utilization**: 70% of users actively use company-based tags for organization

### Data Quality Metrics
- **Extraction Accuracy**: >90% accuracy for company extraction from email addresses
- **Employment Relationship Completeness**: >75% of contacts have employment history
- **Company Profile Richness**: Average 8+ data points per company profile

### Performance Metrics
- **Company Search Response**: <300ms for queries across 50,000+ contacts
- **Graph Rendering Performance**: <2 seconds initial load for typical networks
- **Memory Efficiency**: <512MB operational memory for company features

### Business Value Metrics
- **Network Discovery**: 40% improvement in professional connection identification
- **Relationship Insights**: 60% of users report better understanding of their network
- **Privacy Satisfaction**: >90% user satisfaction with privacy controls

---

**Status**: ✅ **APPROVED FOR DEVELOPMENT**  
**Grade**: A- (88% confidence for successful implementation)  
**Next Step**: Technical architecture review and development team assignment

*These company intelligence features will transform PersonalFlow CRM from contact management to comprehensive professional network analysis while maintaining uncompromising privacy standards.*