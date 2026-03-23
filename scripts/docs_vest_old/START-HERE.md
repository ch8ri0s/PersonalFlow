# 🚀 PersonalFlow CRM - Start Here

## 📋 Quick Navigation

### For Different Roles
- **📊 Product Owner?** → [Product Vision](00-vision/product-vision.md) | [Roadmap](01-roadmap/epic-map.md)
- **💻 Developer?** → [User Stories](03-user-stories/) | [BDD Specs](04-specifications/bdd/)
- **🎨 Designer?** → [Personas](00-vision/personas.md) | [User Stories](03-user-stories/)
- **🧪 QA Engineer?** → [BDD Specs](04-specifications/bdd/) | [Acceptance Criteria](02-epics/)
- **🤖 Using AI Tools?** → Check [.metadata.yml](.metadata.yml) for context

## 📍 Current Status

### Active Epics
- [EPIC-005](02-epics/epic-005-settings and configuration.md): Settings and Configuration
- [EPIC-002](02-epics/epic-002-gmail integration.md): Gmail Integration
- [EPIC-006](02-epics/epic-006-company intelligence.md): Company Intelligence

### Key Metrics
- **Epics**: 6
- **User Stories**: 97
- **Personas**: 13

## 🎯 Project Overview

**Vision**: Enable professionals to build meaningful relationships through intelligent, privacy-first contact management.

**Core Features**:
1. Smart contact management with LLM deduplication
2. Gmail integration for contact discovery
3. CSV import/export with intelligent field mapping
4. LinkedIn profile enrichment
5. Analytics and observability

## 📚 Documentation Structure

```
docs/
├── 00-vision/          # Product vision and personas
├── 01-roadmap/         # Release planning and dependencies
├── 02-epics/           # High-level feature groups
├── 03-user-stories/    # Detailed user stories
├── 04-specifications/  # Technical specs (BDD, API, etc.)
└── 05-implementation/  # Setup and development guides
```

## 🔧 For Tool Configuration

This documentation is tool-agnostic. To configure your tool:

1. **Cursor**: Reference paths in `00-vision` and `02-epics`
2. **Claude**: Point to entire `docs/` folder as project knowledge
3. **Copilot**: Include `04-specifications` for implementation details
4. **Custom**: Parse `.metadata.yml` for project context

## 🏃 Getting Started

### First Time?
1. Read [Product Vision](00-vision/product-vision.md)
2. Review [Personas](00-vision/personas.md)
3. Check [Roadmap](01-roadmap/epic-map.md)

### Implementing a Feature?
1. Find the epic in [02-epics](02-epics/)
2. Review user stories in [03-user-stories](03-user-stories/)
3. Follow BDD specs in [04-specifications/bdd](04-specifications/bdd/)

### Writing Tests?
1. Start with BDD scenarios in specifications
2. Check acceptance criteria in user stories
3. Validate against personas' success metrics

## 📈 Success Metrics

- 85% reduction in duplicate contacts
- 50% decrease in contact creation time
- 95% CSV import success rate
- <200ms modal load time
- 100% GDPR compliance

---
*Last Updated: 2025-08-12*
*Generated from BDD specifications*
