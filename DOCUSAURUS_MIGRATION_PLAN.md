# PersonalFlow Docusaurus Migration Plan

## Overview

This document outlines the comprehensive plan for migrating PersonalFlow's existing documentation (166+ files) from the `docs/` directory to the Docusaurus setup in `my-docs/`.

## Current State Analysis

### Existing Documentation Structure
```
docs/
├── 00-vision/              # 2 files - Product vision and personas
├── 01-roadmap/             # 1 file - Epic mapping and roadmap
├── 02-epics/               # ~40 files - 6 epics with 97 user stories
├── 04-specification/       # ~80 files - Technical specifications
├── 05-implementation/      # ~10 files - Implementation guides
├── archive/                # ~30 files - Historical documentation
├── prompts/               # AI prompts and tooling
├── .START-HERE.md         # Main entry point
├── .metadata.yml          # Project metadata
└── Other project files
```

### Docusaurus Target Structure
```
my-docs/docs/
├── start-here.md                    # Migrated from .START-HERE.md
├── vision/                          # From 00-vision/
│   ├── product-vision.md
│   └── personas.md
├── epics-roadmap/                   # Combined 01-roadmap + 02-epics/
│   ├── epic-map.md
│   ├── overview.md
│   └── epics/                       # Individual epic directories
│       ├── 01-contact-management/
│       ├── 02-gmail-integration/
│       ├── 03-csv-import-export/
│       ├── 04-linkedin-integration/
│       ├── 05-settings-configuration/
│       └── 06-company-intelligence/
├── specification/                   # From 04-specification/
│   ├── architecture-overview.md
│   ├── service-architecture.md
│   ├── data-architecture.md
│   ├── implementation-guide.md
│   ├── data-models/
│   ├── patterns/
│   ├── testing/
│   └── ...
├── implementation/                  # From 05-implementation/
│   └── ...
└── reference/                      # From archive/ + other reference docs
    ├── archived/
    ├── license.md
    └── ...
```

## Migration Strategy

### Phase 1: Core Structure Setup ✅
- [x] Clean default Docusaurus files
- [x] Configure PersonalFlow branding
- [ ] Set up sidebar navigation structure
- [ ] Configure static assets

### Phase 2: Content Migration
1. **Start Here & Vision (Priority 1)**
   - Migrate `.START-HERE.md` → `docs/start-here.md`
   - Migrate `00-vision/` → `docs/vision/`
   - Update internal links and references

2. **Epics & Roadmap (Priority 1)**
   - Migrate `01-roadmap/epic-map.md` → `docs/epics-roadmap/epic-map.md`
   - Migrate `02-epics/00-overview.md` → `docs/epics-roadmap/overview.md`
   - Create epic-specific directories under `docs/epics-roadmap/epics/`
   - Migrate all user stories with proper organization

3. **Technical Specifications (Priority 2)**
   - Migrate core architecture files first
   - Maintain directory structure under `docs/specification/`
   - Update cross-references between documents

4. **Implementation Guides (Priority 2)**
   - Migrate `05-implementation/` → `docs/implementation/`
   - Ensure implementation guides link to relevant specifications

5. **Reference & Archive (Priority 3)**
   - Selective migration of valuable archive content
   - Create reference section for historical docs
   - Migrate license and project metadata

### Phase 3: Navigation & UX
1. **Sidebar Configuration**
   - Create structured sidebars for each major section
   - Implement auto-generated navigation where appropriate
   - Add category labels and ordering

2. **Cross-References & Search**
   - Update all internal markdown links
   - Ensure Docusaurus link validation passes
   - Configure search functionality

3. **Static Assets**
   - Add PersonalFlow logo and branding
   - Configure favicon and social cards
   - Set up any diagrams or images referenced in docs

## Detailed File Mapping

### Vision Section
- `docs/.START-HERE.md` → `my-docs/docs/start-here.md`
- `docs/00-vision/product-vision.md` → `my-docs/docs/vision/product-vision.md`
- `docs/00-vision/personas.md` → `my-docs/docs/vision/personas.md`

### Epics & Roadmap Section
- `docs/01-roadmap/epic-map.md` → `my-docs/docs/epics-roadmap/epic-map.md`
- `docs/02-epics/00-overview.md` → `my-docs/docs/epics-roadmap/overview.md`
- `docs/02-epics/01-contact-management/` → `my-docs/docs/epics-roadmap/epics/01-contact-management/`
- ... (similar for all 6 epics)

### Technical Specifications
- `docs/04-specification/00-architecture-overview.md` → `my-docs/docs/specification/architecture-overview.md`
- `docs/04-specification/01-service-architecture.md` → `my-docs/docs/specification/service-architecture.md`
- `docs/04-specification/02-data-architecture.md` → `my-docs/docs/specification/data-architecture.md`
- `docs/04-specification/03-implementation-guide.md` → `my-docs/docs/specification/implementation-guide.md`
- Maintain subdirectory structure for `data-models/`, `patterns/`, `testing/`

### Implementation Guides
- `docs/05-implementation/` → `my-docs/docs/implementation/`
- Preserve all existing structure and files

### Reference Materials
- `docs/LICENSE_HEADERS.md` → `my-docs/docs/reference/license.md`
- `docs/OPEN_CORE_MODEL.md` → `my-docs/docs/reference/open-core-model.md`
- Selected `docs/archive/` files → `my-docs/docs/reference/archived/`

## Link Update Strategy

### Internal Link Patterns to Update
1. **Relative path references**: `../04-specification/` → `../specification/`
2. **Archive references**: Remove or update to reference section
3. **Cross-epic references**: Update with new epic directory structure
4. **Asset references**: Update to use Docusaurus static assets

### Validation Steps
1. Run Docusaurus build to check for broken links
2. Verify all cross-references resolve correctly
3. Test navigation flow through all major paths
4. Validate search functionality works

## Configuration Files

### Sidebar Configuration (`sidebars.ts`)
```typescript
const sidebars: SidebarsConfig = {
  visionSidebar: [
    'start-here',
    {
      type: 'category',
      label: 'Vision',
      items: [
        'vision/product-vision',
        'vision/personas',
      ],
    },
  ],
  'epics-roadmapSidebar': [
    'epics-roadmap/overview',
    'epics-roadmap/epic-map',
    {
      type: 'category',
      label: 'Feature Epics',
      items: [
        {
          type: 'autogenerated',
          dirName: 'epics-roadmap/epics',
        },
      ],
    },
  ],
  specificationSidebar: [
    'specification/architecture-overview',
    'specification/service-architecture',
    'specification/data-architecture',
    'specification/implementation-guide',
    {
      type: 'autogenerated',
      dirName: 'specification',
    },
  ],
  implementationSidebar: [
    {
      type: 'autogenerated',
      dirName: 'implementation',
    },
  ],
};
```

## Success Criteria

### Must Have
- [x] All 166+ documentation files successfully migrated
- [ ] Zero broken internal links
- [ ] Proper navigation structure with 4 main sections
- [ ] Search functionality working
- [ ] PersonalFlow branding applied consistently

### Nice to Have
- [ ] Improved documentation organization and flow
- [ ] Enhanced cross-references between sections
- [ ] Mobile-responsive documentation experience
- [ ] Automated link validation in CI

## Timeline Estimate

- **Phase 1**: 2-3 hours (Partially complete)
- **Phase 2**: 6-8 hours (Content migration and link updates)
- **Phase 3**: 2-3 hours (Navigation and UX polish)
- **Total**: 10-14 hours of focused work

## Next Steps

1. Complete sidebar navigation structure setup
2. Begin content migration starting with Vision section
3. Set up automated validation for link checking
4. Iteratively migrate and validate each section

---

*This migration plan ensures PersonalFlow's comprehensive documentation is properly organized in Docusaurus while maintaining all existing content and improving navigation and discoverability.*