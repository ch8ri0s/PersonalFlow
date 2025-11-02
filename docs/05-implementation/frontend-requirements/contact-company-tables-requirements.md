# PersonalFlow CRM - Contact & Company Table Requirements

**Document Version**: 1.0
**Date**: November 2, 2025
**Status**: Product Requirements Document (PRD)
**Author**: Product Manager
**Review Status**: Initial Validation

---

## Executive Summary

This document defines comprehensive product requirements for the Contact and Company virtualized tables in PersonalFlow CRM. These tables serve as the primary interface for users to view, manage, and interact with their professional network data. The requirements prioritize performance, usability, and privacy while supporting datasets ranging from hundreds to tens of thousands of records.

---

## 1. Contact Virtualized Table Requirements

### 1.1 User Stories

#### Primary User Stories

**US-CT-001: View Contact List**
*As a* Networker
*I want to* see all my contacts in a performant table
*So that I can* quickly browse and find specific contacts
**Acceptance Criteria**: Table loads within 200ms for up to 10,000 contacts

**US-CT-002: Search Contacts Efficiently**
*As a* Relationship Manager
*I want to* search contacts by multiple fields
*So that I can* quickly find the right person
**Acceptance Criteria**: Search results appear within 100ms of typing

**US-CT-003: Bulk Contact Operations**
*As a* Enterprise Professional
*I want to* select and perform actions on multiple contacts
*So that I can* efficiently manage large contact lists
**Acceptance Criteria**: Support selection and bulk operations on 100+ contacts

**US-CT-004: Contact Quick View**
*As a* Solo Professional
*I want to* preview contact details without leaving the table
*So that I can* quickly assess contact information
**Acceptance Criteria**: Click/hover shows essential details in <100ms

### 1.2 Functional Requirements

#### 1.2.1 Data Display Requirements

| Column | Priority | Display Format | Sortable | Default Width | Notes |
|--------|----------|---------------|----------|--------------|-------|
| **Selection Checkbox** | P0 | Checkbox | No | 50px | For bulk operations |
| **Avatar** | P0 | Image/Initials | No | 60px | Fallback to initials |
| **Name** | P0 | First Last + Display Name | Yes | 200px | Link to detail view |
| **Email** | P0 | Primary email with icon | Yes | 250px | Clickable mailto link |
| **Phone** | P0 | Primary phone with icon | Yes | 200px | Clickable tel link |
| **Company** | P0 | Current company name | Yes | 200px | Link to company |
| **Job Title** | P1 | Badge format | Yes | 150px | Show as badge |
| **Tags** | P1 | Multi-badge (max 2+count) | No | 150px | Expandable on hover |
| **Last Contacted** | P1 | Relative date | Yes | 100px | "2 days ago" format |
| **Created Date** | P2 | MM/DD/YYYY | Yes | 100px | Localized format |
| **Location** | P2 | City, Country | Yes | 150px | If available |
| **LinkedIn** | P2 | Icon link | No | 50px | External link |
| **Actions** | P0 | Dropdown menu | No | 60px | View/Edit/Delete/Enhance |

#### 1.2.2 Interaction Requirements

**Row Click Behavior**
- **Primary Action**: Navigate to contact detail view
- **Modifier Keys**:
  - Cmd/Ctrl + Click: Open in new tab
  - Shift + Click: Range selection for bulk operations
  - Right Click: Context menu with quick actions

**Selection Behavior**
- **Single Selection**: Checkbox or row click with modifier
- **Multi-Selection**: Shift for range, Cmd/Ctrl for individual
- **Select All**: Header checkbox selects visible page
- **Selection Persistence**: Maintain selection during search/filter

**Actions Menu** (Priority Order)
- P0: View Details (Eye icon)
- P0: Edit Contact (Edit2 icon)
- P0: Delete Contact (Trash2 icon - requires confirmation)
- P1: Enhance with AI (User icon)
- P1: View Employment History
- P1: Export Contact (vCard)
- P2: Merge with Duplicate
- P2: Add to List/Tag

**Bulk Actions** (When Multiple Selected)
- P0: Delete Selected (with count and confirmation)
- P0: Export Selected (CSV/vCard)
- P1: Add Tags to Selected
- P1: Remove Tags from Selected
- P2: Merge Duplicates
- P2: Assign to List

#### 1.2.3 Search & Filter Requirements

**Search Capabilities**
- **Fields Searched**: Name, Email, Phone, Company, Job Title, Tags, Notes
- **Search Type**: Real-time with 250ms debounce
- **Performance**: <100ms for results on 10K records
- **Highlighting**: Highlight matching terms in results

**Filter Options** (Priority Order)
- P0: By Company (multi-select dropdown)
- P0: By Tags (multi-select dropdown)
- P1: By Date Range (created/updated/contacted)
- P1: By Relationship Status (active/inactive)
- P2: By Location
- P2: By Source (Gmail/LinkedIn/Manual/CSV)
- P2: Has Email/Phone/LinkedIn

**Sort Options**
- Default: Last contacted (most recent first)
- Alternative sorts: Name (A-Z/Z-A), Company, Created date, Updated date

### 1.3 Performance Requirements

| Metric | Target | Maximum | Notes |
|--------|--------|---------|-------|
| **Initial Load** | <200ms | 500ms | For up to 10K records |
| **Scroll Performance** | 60 FPS | 30 FPS min | Smooth scrolling |
| **Search Response** | <100ms | 250ms | After debounce |
| **Row Render** | <16ms | 33ms | Per visible row |
| **Memory Usage** | <100MB | 200MB | For 10K records |
| **Virtual Scroll Buffer** | 5 rows | 10 rows | Above/below viewport |

### 1.4 UX Requirements

#### Empty States
- **No Contacts**: Show illustration with "No contacts yet" + "Add your first contact" CTA
- **No Search Results**: "No contacts match '{query}'" + "Clear search" button
- **Filter No Results**: "No contacts match selected filters" + "Clear filters" button

#### Loading States
- **Initial Load**: Skeleton rows (6-8 rows) with animated shimmer
- **Pagination Load**: Show spinner at bottom while loading more
- **Search Loading**: Subtle spinner in search field
- **Action Loading**: Button spinner + disabled state

#### Error States
- **Load Error**: "Failed to load contacts" + Retry button + Error details (collapsible)
- **Search Error**: Inline error below search field
- **Action Error**: Toast notification with error + undo option if applicable
- **Network Error**: Banner with "Working offline" indicator

### 1.5 Data Validation & Formatting

**Name Display**
- Format: "{firstName} {lastName}" with displayName as subtitle if different
- Fallback: "Unnamed Contact" for missing names
- Initials: First letter of first + last name for avatar

**Email Display**
- Show primary email only in table
- Indicate multiple with (+N) badge
- Format validation: RFC 5322 compliant
- Clickable with mailto: protocol

**Phone Display**
- Show primary phone only
- Format: International format with country code
- Indicate multiple with (+N) badge
- Clickable with tel: protocol

**Date Formatting**
- Relative for recent: "2 hours ago", "Yesterday", "3 days ago"
- Absolute for older: "Oct 15, 2024"
- Tooltip shows exact timestamp on hover

---

## 2. Company Virtualized Table Requirements

### 2.1 User Stories

**US-CO-001: View Company List**
*As a* Business Development Professional
*I want to* see all companies in my network
*So that I can* understand my business relationships
**Acceptance Criteria**: Table loads within 200ms for up to 1,000 companies

**US-CO-002: View Company Contacts**
*As a* Relationship Manager
*I want to* see how many contacts work at each company
*So that I can* understand relationship depth
**Acceptance Criteria**: Click contact count shows modal with contact list

**US-CO-003: Track Company Changes**
*As a* Enterprise Professional
*I want to* see when contacts move between companies
*So that I can* maintain accurate records
**Acceptance Criteria**: Visual indicator for recent company changes

### 2.2 Functional Requirements

#### 2.2.1 Data Display Requirements

| Column | Priority | Display Format | Sortable | Default Width | Notes |
|--------|----------|---------------|----------|--------------|-------|
| **Company Avatar** | P0 | Icon/Logo | No | Combined with name | Building2 icon default |
| **Company Name** | P0 | Name + Domain | Yes | 250px | Link to detail view |
| **Industry/Sector** | P0 | Badge + Subsector | Yes | 200px | Two-level display |
| **Contact Count** | P0 | Number with icon | Yes | 100px | Clickable for modal |
| **Website** | P1 | Domain with icon | No | 200px | External link |
| **Location** | P1 | City, Country | Yes | 150px | HQ location |
| **Size** | P2 | Employee range | Yes | 100px | e.g., "51-200" |
| **Founded** | P2 | Year | Yes | 80px | YYYY format |
| **Last Activity** | P2 | Relative date | Yes | 100px | Last contact interaction |
| **Actions** | P0 | Dropdown menu | No | 60px | View/Edit/Delete |

#### 2.2.2 Interaction Requirements

**Row Click Behavior**
- **Primary Action**: Navigate to company detail view
- **Contact Count Click**: Open modal with contacts list
- **Website Click**: Open in new browser tab

**Actions Menu** (Priority Order)
- P0: View Details
- P0: View Contacts (opens modal)
- P0: Copy Company Name
- P1: Visit Website
- P1: Edit Company
- P2: Merge with Duplicate
- P2: Delete Company (if no contacts)

**Contact Count Modal**
- Show contacts in a searchable list
- Include: Name, Title, Email, Phone
- Actions: Navigate to contact, Send email
- Maximum height with scroll for >10 contacts

#### 2.2.3 Search & Filter Requirements

**Search Capabilities**
- **Fields**: Company name, Domain, Industry, Sector, Location
- **Performance**: <100ms for 1K companies

**Filter Options**
- P0: By Industry (multi-select)
- P0: By Contact Count (ranges: 0, 1-5, 6-20, 21+)
- P1: By Location (country/city)
- P2: By Company Size
- P2: Has Website (yes/no)

### 2.3 Performance Requirements

| Metric | Target | Maximum | Notes |
|--------|--------|---------|-------|
| **Initial Load** | <150ms | 300ms | For up to 1K companies |
| **Contact Preview Load** | <100ms | 200ms | For tooltip preview |
| **Modal Load** | <200ms | 400ms | For contacts list |

### 2.4 UX Requirements

#### Empty States
- **No Companies**: "No companies tracked yet" + "Companies will appear as you add contacts"
- **No Contacts in Company**: "No contacts at this company" in modal

#### Special Indicators
- **New Company**: Badge for companies added in last 7 days
- **High Value**: Star icon for companies with 10+ contacts
- **Recent Activity**: Dot indicator for activity in last 30 days

---

## 3. Shared Requirements

### 3.1 Accessibility Requirements

**Keyboard Navigation**
- Tab: Navigate between controls
- Arrow keys: Navigate table rows
- Space: Toggle selection
- Enter: Primary action (view details)
- Escape: Close modals/dropdowns

**Screen Reader Support**
- Proper ARIA labels for all interactive elements
- Table role="table" with proper headers
- Announce row count and selection state
- Status announcements for async operations

**Visual Accessibility**
- WCAG 2.1 AA compliance
- 4.5:1 contrast ratio for normal text
- 3:1 for large text and UI elements
- Focus indicators visible and high contrast
- Support for reduced motion preference

### 3.2 Responsive Design Requirements

**Breakpoints**
- Desktop: 1920px+ (all columns visible)
- Laptop: 1280px-1919px (hide P2 columns)
- Tablet: 768px-1279px (hide P1 columns, compact view)
- Mobile: <768px (card view instead of table)

**Column Priority Hiding**
1. Keep: Selection, Name/Company, Primary Contact Method, Actions
2. Hide first: Created date, Location, Secondary info
3. Hide second: Tags, Job Title, Industry subsector
4. Mobile: Stack into cards with expandable details

### 3.3 Data Persistence Requirements

**User Preferences** (Saved to Settings)
- Column visibility preferences
- Sort preferences
- Page size (10/20/50/100 per page)
- Compact vs comfortable row height
- Filter preferences (optional)

**Session Persistence**
- Current search query
- Active filters
- Scroll position (on back navigation)
- Selection state (for bulk operations)

### 3.4 Integration Requirements

**Backend API Requirements**
- Support pagination with offset/limit
- Support field-specific sorting
- Support complex filtering (AND/OR)
- Return total count for pagination
- Support field projection for performance

**Data Freshness**
- Real-time updates for current page
- Refresh on focus if >5 minutes stale
- WebSocket support for collaborative updates (future)

---

## 4. Technical Constraints

### 4.1 Technology Stack
- **Framework**: React 18+ with TypeScript
- **Table Library**: @tanstack/react-table v8
- **Virtualization**: @tanstack/react-virtual
- **State Management**: React Query for server state
- **Styling**: Tailwind CSS with dark mode support

### 4.2 Browser Support
- Chrome 90+ (primary)
- Firefox 88+
- Safari 14+
- Edge 90+

### 4.3 Performance Budget
- **Bundle Size**: <100KB for table component
- **Initial Render**: <200ms
- **Time to Interactive**: <500ms
- **Memory**: <100MB for 10K records

---

## 5. Edge Cases & Error Handling

### 5.1 Edge Cases

**Data Edge Cases**
- Contacts without any contact method
- Companies with 0 contacts (orphaned)
- Contacts with 10+ emails/phones
- Very long names (>50 characters)
- Special characters in names/emails
- Duplicate primary emails/phones

**Performance Edge Cases**
- Loading 50K+ contacts
- Rapid scrolling through entire list
- Multiple simultaneous bulk operations
- Search while data is loading
- Filter combinations yielding 0 results

### 5.2 Error Recovery

**Graceful Degradation**
- If virtualization fails, fall back to pagination
- If search fails, show last results with error message
- If bulk operation partially fails, show success count and error details
- If contact details fail to load, show cached version with retry

**Optimistic Updates**
- Update UI immediately for delete/edit
- Show pending state while syncing
- Rollback on server error with notification
- Queue operations when offline

---

## 6. Success Metrics

### 6.1 Quantitative Metrics
- **Page Load Time**: P95 < 500ms
- **Search Response**: P95 < 200ms
- **Scroll FPS**: Minimum 30fps, target 60fps
- **Error Rate**: < 0.1% of operations
- **Crash Rate**: 0% for datasets < 10K

### 6.2 Qualitative Metrics
- **User Satisfaction**: > 4.5/5 for table usability
- **Task Completion**: > 95% success rate for common tasks
- **Time on Task**: < 30 seconds to find a specific contact
- **Feature Adoption**: > 80% use search, > 60% use filters

### 6.3 Monitoring Requirements
- Track table load times by record count
- Monitor search query performance
- Log virtualization failures
- Track bulk operation success rates
- Monitor memory usage patterns

---

## 7. Future Enhancements (Phase 2)

### 7.1 Advanced Features
- **Smart Columns**: AI-suggested column arrangements
- **Saved Views**: User-defined table configurations
- **Advanced Filtering**: Complex filter builder UI
- **Inline Editing**: Edit directly in table cells
- **Relationship Graph**: Visual network view option
- **Export Templates**: Customizable export formats

### 7.2 Intelligence Features
- **Anomaly Detection**: Highlight unusual patterns
- **Predictive Search**: AI-powered search suggestions
- **Smart Grouping**: Automatic contact clustering
- **Engagement Scoring**: Contact/company value scores
- **Relationship Insights**: Connection recommendations

### 7.3 Collaboration Features
- **Shared Views**: Team-shared table configurations
- **Comments**: Inline comments on contacts/companies
- **Change Tracking**: See who modified what and when
- **Bulk Assignment**: Assign contacts to team members

---

## 8. Appendices

### 8.1 Competitive Analysis

**Salesforce Lightning**
- Strengths: Powerful filtering, custom views, inline editing
- Weaknesses: Complex UI, slow performance with large datasets

**HubSpot CRM**
- Strengths: Clean UI, good search, simple filters
- Weaknesses: Limited bulk operations, basic sorting

**Pipedrive**
- Strengths: Fast performance, good mobile experience
- Weaknesses: Limited customization, basic search

**PersonalFlow Differentiators**
- Privacy-first with local data storage
- Superior performance with large datasets
- AI-powered enhancements
- Knowledge Graph relationships
- No subscription limits on contacts

### 8.2 User Research Insights

**Key Findings from User Interviews**
1. Users prioritize speed over features - "I just want to find my contact fast"
2. Bulk operations save significant time - "I need to tag 50 contacts from an event"
3. Mobile access is secondary - "I manage contacts from my desktop 90% of the time"
4. Relationship visibility is crucial - "Show me who knows who"
5. Data accuracy matters most - "I'd rather have 100 correct contacts than 1000 messy ones"

### 8.3 Implementation Priority Matrix

| Priority | Features | Timeline |
|----------|----------|----------|
| **P0 - Must Have** | Basic table, search, sort, view details, delete | Sprint 1-2 |
| **P1 - Should Have** | Filters, bulk ops, tags, export, keyboard nav | Sprint 3-4 |
| **P2 - Nice to Have** | Advanced filters, saved views, inline edit | Sprint 5-6 |
| **P3 - Future** | AI features, collaboration, analytics | Phase 2 |

---

**Document Status**: Ready for Development Review
**Next Review**: Post-Sprint 1 Implementation
**Owner**: Product Management Team
**Stakeholders**: Engineering, Design, QA, Customer Success