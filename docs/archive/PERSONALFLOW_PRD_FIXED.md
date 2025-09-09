# PersonalFlow PRD (Fixed Version)

## 1. Project Overview

PersonalFlow is a secure, privacy-first desktop CRM application designed for individuals and small teams to manage professional relationships effectively. Built with Electron for cross-platform compatibility (macOS and Windows), it stores all data locally in an AES-256-encrypted SQLite database, ensuring complete data sovereignty while offering optional end-to-end encrypted cloud sync for multi-device access.

The application leverages local AI models and optional cloud AI services to automate contact enrichment, detect duplicates, analyze relationships, and generate contextual email templates—eliminating manual data entry and helping users maintain meaningful professional connections at scale.

### Core Problems Solved

1. **Data Fragmentation**: Consolidates contacts scattered across spreadsheets, email clients, social platforms, and notes into a unified, searchable system
2. **Relationship Maintenance**: Automates follow-up reminders, tracks interaction history, and surfaces dormant relationships requiring attention
3. **Privacy Concerns**: Keeps sensitive business data local while offering secure sync options, unlike cloud-first CRM solutions

### Success Metrics

- **Adoption**: Monthly active users, retention rate after 90 days
- **Data Quality**: Percentage of enriched contacts, duplicate reduction rate
- **Automation Impact**: Time saved on manual tasks (measured via feature usage)
- **User Satisfaction**: NPS score, security confidence rating, feature adoption rates

## 2. Scope Definition

### Version 1.0 - In Scope

#### Core Features
1. **Contact & Organization Management**
   - Full CRUD operations with rich field support
   - Multi-method contact info (emails, phones, social profiles)
   - Hierarchical organization structure
   - Custom fields and tags
   - File attachments (10MB limit per file)
   - Rich markdown notes with preview

2. **Interaction Tracking**
   - Manual interaction logging (calls, emails, meetings, notes)
   - Gmail integration for automatic email tracking (metadata only)
   - Interaction timeline with filtering
   - Bulk interaction logging

3. **Task & Reminder System**
   - Follow-up reminders with native notifications
   - Task management with due dates
   - Recurring reminder patterns
   - Calendar integration (read-only for conflict detection)

4. **AI-Powered Features**
   - Local LLM for email template generation (Xenova/distilgpt2)
   - Contact enrichment via LinkedIn scraping (with user credentials)
   - Company intelligence with industry classification
   - Duplicate detection with confidence scoring
   - Smart search with natural language processing
   - Relationship strength analysis

5. **Gmail Integration**
   - OAuth 2.0 authentication
   - Email metadata sync (no message bodies)
   - Contact suggestion from email patterns
   - "Last contacted" auto-updates
   - Batch processing up to 1000 emails

6. **Security & Privacy**
   - AES-256-GCM encryption at rest
   - Master password with biometric unlock option
   - OS keychain integration (Keytar)
   - Zero telemetry without explicit consent
   - Local-first architecture

7. **User Interface**
   - Modern React-based UI with TypeScript
   - Light/dark theme support
   - Responsive layouts (minimum 1024x768)
   - Keyboard shortcuts for power users
   - Drag-and-drop for file uploads
   - Multi-language support (English, French)

8. **Data Management**
   - CSV/vCard import and export
   - Bulk operations (update, delete, tag)
   - Advanced search with saved filters
   - Data backup and restore
   - Migration tools from common CRMs

9. **Analytics & Reporting**
   - Relationship analytics dashboard
   - Engagement scoring algorithm
   - Network visualization (knowledge graph)
   - Custom report builder
   - Export to PDF/CSV

10. **Premium Features (Subscription)**
    - End-to-end encrypted cloud sync
    - Extended AI features (GPT-4, Claude API)
    - Priority support
    - Advanced analytics
    - Team collaboration (read-only sharing)

### Version 1.0 - Out of Scope

1. **Integrations Not Included**
   - Office 365/Exchange
   - Salesforce sync
   - Social media APIs (Twitter, Facebook)
   - Calendar write access
   - Email sending capabilities

2. **Platform Limitations**
   - Mobile applications (iOS/Android)
   - Web browser version
   - Browser extensions
   - Linux desktop support

3. **Enterprise Features**
   - Multi-user permissions system
   - Role-based access control
   - Audit logs
   - SSO/SAML authentication
   - API access for third-party tools

4. **Advanced Capabilities**
   - Email campaign management
   - Sales pipeline tracking
   - Revenue forecasting
   - Contract management
   - Document generation

## 3. User Personas & Flows

### Primary Personas

#### 1. Sales Professional (Sarah)
- **Role**: B2B Sales Manager at mid-size company
- **Pain Points**: 
  - Tracks 500+ contacts across multiple tools
  - Struggles with follow-up consistency
  - Needs quick access to relationship history before calls
- **Key Features**: Gmail sync, AI templates, reminder system
- **Success Metric**: 50% reduction in prep time for calls

#### 2. Consultant/Freelancer (Michael)
- **Role**: Independent business consultant
- **Pain Points**:
  - Privacy concerns with cloud CRMs
  - Needs to track project-based relationships
  - Wants to identify referral opportunities
- **Key Features**: Local encryption, relationship analytics, knowledge graph
- **Success Metric**: 30% increase in referral generation

#### 3. Executive/Founder (Lisa)
- **Role**: Startup CEO
- **Pain Points**:
  - Limited time for relationship maintenance
  - Needs to leverage network for fundraising
  - Wants insights on relationship strength
- **Key Features**: AI enrichment, engagement scoring, dormant contact alerts
- **Success Metric**: 2x improvement in response rates

### Core User Journey

```
1. Onboarding (First Launch)
   ├─ Download & Install (code-signed app)
   ├─ Create Master Password
   ├─ Enable Biometric Unlock (optional)
   ├─ Import Existing Contacts (CSV/vCard)
   └─ Connect Gmail (optional)

2. Daily Workflow
   ├─ Dashboard Review
   │  ├─ Today's reminders
   │  ├─ Recent interactions
   │  └─ Engagement alerts
   ├─ Contact Management
   │  ├─ Quick add via email
   │  ├─ Enrich with LinkedIn
   │  └─ Log interactions
   └─ Communication
      ├─ Generate AI email
      ├─ Set follow-up
      └─ Add meeting notes

3. Weekly Review
   ├─ Relationship Analytics
   ├─ Dormant Contact Review
   ├─ Bulk Enrichment
   └─ Duplicate Cleanup
```

## 4. Technical Architecture

### System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Electron Main Process                      │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐   │
│  │   Window    │  │   Service    │  │    Database      │   │
│  │  Manager    │  │   Manager    │  │    Manager       │   │
│  └─────────────┘  └──────────────┘  └──────────────────┘   │
│                                                              │
│  ┌─────────────────────────────────────────────────────┐    │
│  │                  Core Services                       │    │
│  │  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌──────────┐ │    │
│  │  │Settings │ │Contact  │ │  AI     │ │ Gmail    │ │    │
│  │  │Service  │ │Service  │ │Service  │ │ Service  │ │    │
│  │  └─────────┘ └─────────┘ └─────────┘ └──────────┘ │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                              │ IPC │
┌─────────────────────────────────────────────────────────────┐
│                   Renderer Process (React)                   │
│  ┌─────────────┐  ┌──────────────┐  ┌──────────────────┐   │
│  │    Router   │  │    State     │  │   Components     │   │
│  │             │  │  Management  │  │                  │   │
│  └─────────────┘  └──────────────┘  └──────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

### Data Model (Core Tables)

```sql
-- Core entities
contacts (
  id UUID PRIMARY KEY,
  first_name, last_name, company_id,
  job_title, department, seniority_level,
  created_at, updated_at, last_contacted
)

companies (
  id UUID PRIMARY KEY,
  name, domain, industry, sector,
  size, location, website,
  confidence_score REAL
)

-- Relationship tables
contact_methods (
  contact_id, method_type, value, is_primary
)

interactions (
  id, contact_id, type, date, duration,
  subject, notes, metadata JSON
)

reminders (
  id, contact_id, due_date, type,
  message, is_recurring, completed
)

-- AI & enrichment
enrichment_queue (
  entity_id, entity_type, source,
  priority, status, attempts
)

ai_suggestions (
  id, contact_id, type, content,
  confidence, accepted, created_at
)
```

### Security Architecture

1. **Encryption Layers**
   - Database: AES-256-GCM with per-user key
   - Attachments: Encrypted before storage
   - Credentials: OS keychain (never in database)
   - Sync: End-to-end encryption with user key

2. **Authentication Flow**
   - Master password → PBKDF2 → Database key
   - Biometric → OS verification → Keychain access
   - Session timeout after 30 minutes inactive

3. **Privacy Controls**
   - No telemetry without opt-in
   - Local LLM by default
   - API keys user-managed
   - Audit log for data access

## 5. Implementation Roadmap

### Phase 1: Foundation (Months 1-2)
- [x] Core database schema and encryption
- [x] Basic contact CRUD operations
- [x] Settings and configuration management
- [x] Initial UI framework (React + TypeScript)
- [x] Authentication system

### Phase 2: Core Features (Months 3-4)
- [x] Interaction tracking and timeline
- [x] Gmail OAuth integration
- [x] Basic AI service with local LLM
- [x] Contact enrichment framework
- [ ] Reminder system with notifications

### Phase 3: Intelligence (Months 5-6)
- [x] Company intelligence engine
- [ ] Duplicate detection and merging
- [ ] Relationship analytics dashboard
- [x] Knowledge graph visualization
- [ ] Advanced search with NLP

### Phase 4: Polish & Launch (Month 7)
- [ ] Performance optimization
- [ ] Comprehensive testing suite
- [ ] Documentation and help system
- [ ] Marketing website
- [ ] Launch preparation

### Phase 5: Growth (Post-Launch)
- [ ] Cloud sync implementation
- [ ] Premium AI features
- [ ] Team collaboration features
- [ ] Mobile companion app research
- [ ] Enterprise feature planning

## 6. Testing Strategy

### Test Coverage Requirements
- Unit Tests: 80% minimum coverage
- Integration Tests: All service interactions
- E2E Tests: Critical user journeys
- Performance Tests: 5000+ contacts scenarios
- Security Tests: Penetration testing quarterly

### Quality Gates
1. No critical security vulnerabilities
2. <0.1% crash rate
3. <3s cold start time
4. All user data encrypted
5. 100% of flows keyboard accessible

## 7. Success Criteria & KPIs

### Launch Criteria
- [ ] All Phase 1-3 features complete
- [ ] Security audit passed
- [ ] Performance benchmarks met
- [ ] Documentation complete
- [ ] 10 beta users validated

### Post-Launch KPIs
- **Week 1**: 100 downloads, <2% crash rate
- **Month 1**: 500 MAU, 60% D7 retention
- **Month 3**: 2000 MAU, 10% paid conversion
- **Month 6**: 5000 MAU, 20% paid, 4.5+ app rating

## 8. Risk Mitigation

### Technical Risks
| Risk | Impact | Mitigation |
|------|--------|------------|
| LinkedIn blocks scraping | High | Use official API where possible, implement rate limits, user education |
| Gmail API changes | Medium | Abstract integration layer, monitor deprecations |
| Large DB performance | Medium | Implement pagination, indexes, query optimization |
| Electron security vulnerabilities | High | Regular updates, security scanning, CSP |

### Business Risks
| Risk | Impact | Mitigation |
|------|--------|------------|
| Low adoption | High | Strong onboarding, import tools, marketing |
| Privacy concerns | Medium | Clear privacy policy, local-first messaging |
| Competition from big CRMs | High | Focus on privacy, simplicity, personal use |

## 9. Appendices

### A. Technology Stack Details

```yaml
Frontend:
  - React 18+ with TypeScript
  - Tailwind CSS + Shadcn UI
  - React Router v6
  - React Query for data fetching
  - Zod for validation

Backend:
  - Electron 28+
  - Node.js 20 LTS
  - SQLite via better-sqlite3
  - TypeScript everywhere

AI/ML:
  - @xenova/transformers (local)
  - LangChain.js for orchestration
  - Optional: OpenAI, Anthropic APIs

Security:
  - node-forge for crypto
  - keytar for keychain
  - electron-store for config

Testing:
  - Jest + React Testing Library
  - Playwright for E2E
  - Stryker for mutation testing
```

### B. Compliance & Legal

- GDPR compliant (data export, right to deletion)
- No data leaves device without explicit consent
- Clear terms of service and privacy policy
- Age restriction: 16+ years old
- Export controls for encryption

### C. Support & Documentation

- In-app help system with tutorials
- Knowledge base website
- Community Discord server
- Email support (premium: priority)
- Video tutorials for key features

---

*Document Version: 2.0*  
*Last Updated: January 2025*  
*Status: Approved for Development*