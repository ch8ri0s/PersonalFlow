#!/usr/bin/env python3
"""
Generate missing VEST documentation from implemented codebase
Analyzes source code to create epics and user stories for undocumented features
"""

import os
import re
from pathlib import Path
from datetime import datetime
from typing import Dict, List, Tuple
import json

class ImplementationAnalyzer:
    """Analyze codebase to find implemented but undocumented features"""
    
    def __init__(self, src_dir: str, docs_dir: str):
        self.src_dir = Path(src_dir)
        self.docs_dir = Path(docs_dir)
        self.implemented_features = {}
        self.existing_epics = self._load_existing_epics()
        
    def _load_existing_epics(self) -> List[str]:
        """Load existing epic IDs from docs"""
        epics = []
        epic_dir = self.docs_dir / '02-epics'
        if epic_dir.exists():
            for epic_file in epic_dir.glob('epic-*.md'):
                epics.append(epic_file.stem.split('-')[1])
        return epics
    
    def analyze_components(self) -> Dict[str, List[str]]:
        """Analyze React components to find features"""
        features = {}
        
        # Component patterns that indicate major features
        feature_patterns = {
            'Knowledge Graph': ['Graph', 'Relationship', 'Network', 'Node'],
            'Notes Management': ['Note', 'Documentation', 'TiptapEditor'],
            'Reminders & Tasks': ['Reminder', 'Task', 'Todo'],
            'AI Assistant': ['AI', 'Assistant', 'Agent', 'Intelligence'],
            'Communication': ['Communication', 'Engagement', 'Interaction'],
            'Dashboard': ['Dashboard', 'Metrics', 'Analytics', 'Stats'],
            'Reports': ['Report', 'Export', 'Analysis'],
            'Timeline': ['Timeline', 'Activity', 'History'],
            'Payment': ['Payment', 'Billing', 'Subscription', 'Stripe'],
            'Sync': ['Sync', 'Backup', 'Restore'],
            'Biometric': ['Biometric', 'TouchID', 'FaceID'],
            'Migration': ['Migration', 'Import', 'Onboarding'],
            'Vector Search': ['Vector', 'Embedding', 'Semantic'],
            'User Management': ['User', 'Profile', 'Account', 'Avatar'],
        }
        
        # Scan components directory
        components_dir = self.src_dir / 'renderer' / 'src' / 'components'
        if components_dir.exists():
            for component_file in components_dir.rglob('*.tsx'):
                content = component_file.read_text()
                component_name = component_file.stem
                
                for feature, patterns in feature_patterns.items():
                    if any(pattern in component_name for pattern in patterns):
                        if feature not in features:
                            features[feature] = []
                        features[feature].append(component_name)
        
        return features
    
    def analyze_services(self) -> Dict[str, List[str]]:
        """Analyze services to find business capabilities"""
        services = {}
        
        services_dir = self.src_dir / 'services'
        if services_dir.exists():
            for service_file in services_dir.rglob('*.ts'):
                if 'test' not in str(service_file).lower():
                    service_name = service_file.stem
                    category = self._categorize_service(service_name)
                    
                    if category not in services:
                        services[category] = []
                    services[category].append(service_name)
        
        return services
    
    def _categorize_service(self, service_name: str) -> str:
        """Categorize a service based on its name"""
        categories = {
            'Knowledge Graph': ['KnowledgeGraph', 'Relationship', 'Entity', 'Graph'],
            'AI & Intelligence': ['AI', 'LLM', 'Intelligence', 'Agent'],
            'Communication': ['Gmail', 'Email', 'Communication'],
            'Analytics': ['Analytics', 'Metrics', 'Monitoring', 'Performance'],
            'Security': ['Security', 'Biometric', 'Authentication', 'Encryption'],
            'Data Management': ['Sync', 'Backup', 'Migration', 'Export', 'Import'],
            'User Management': ['User', 'Account', 'Profile'],
            'Payment': ['Payment', 'Billing', 'Subscription'],
            'Vector & Search': ['Vector', 'Embedding', 'Search'],
            'Company': ['Company', 'Organization'],
            'LinkedIn': ['LinkedIn'],
            'Settings': ['Settings', 'Configuration'],
        }
        
        for category, keywords in categories.items():
            if any(keyword in service_name for keyword in keywords):
                return category
        
        return 'Other'
    
    def analyze_pages(self) -> List[str]:
        """Analyze page components to find main features"""
        pages = []
        
        pages_dir = self.src_dir / 'renderer' / 'src' / 'pages'
        if pages_dir.exists():
            for page_file in pages_dir.glob('*.tsx'):
                if not page_file.stem.startswith('_'):
                    pages.append(page_file.stem)
        
        return pages
    
    def generate_missing_epics(self) -> List[Dict]:
        """Generate epic definitions for missing features"""
        components = self.analyze_components()
        services = self.analyze_services()
        pages = self.analyze_pages()
        
        # Define missing epics based on analysis
        missing_epics = []
        epic_id = 8  # Starting from EPIC-008
        
        epic_templates = {
            'Knowledge Graph': {
                'name': 'Knowledge Graph & Relationship Intelligence',
                'goal': 'Visualize and analyze relationship networks for deeper insights',
                'hypothesis': 'We believe that visual relationship mapping will help users identify key connections and opportunities 3x faster',
                'stories': [
                    'View relationship network graph',
                    'Analyze connection strength',
                    'Discover hidden relationships',
                    'Track relationship evolution',
                    'Export relationship data',
                    'Filter network by criteria',
                    'Identify influencers in network',
                    'Relationship health scoring',
                    'Network growth analytics',
                    'Collaborative relationship mapping'
                ]
            },
            'Notes Management': {
                'name': 'Notes & Documentation Management',
                'goal': 'Capture and organize contextual information for every contact',
                'hypothesis': 'We believe that rich note-taking will increase deal close rates by 25% through better context retention',
                'stories': [
                    'Create rich text notes',
                    'Search within notes',
                    'Tag and categorize notes',
                    'Link notes to contacts',
                    'Note templates',
                    'Version history',
                    'Collaborative notes',
                    'Export notes',
                    'Voice-to-text notes',
                    'Smart note suggestions'
                ]
            },
            'AI Assistant': {
                'name': 'AI Assistant & Contextual Intelligence',
                'goal': 'Provide intelligent assistance and insights throughout the CRM',
                'hypothesis': 'We believe that AI assistance will reduce manual data entry by 60% and improve data quality by 40%',
                'stories': [
                    'Chat with AI assistant',
                    'Get contact suggestions',
                    'Smart email drafting',
                    'Meeting preparation',
                    'Relationship insights',
                    'Task automation',
                    'Predictive analytics',
                    'Natural language queries',
                    'AI-powered search',
                    'Automated follow-ups',
                    'Sentiment analysis',
                    'Next best action suggestions'
                ]
            },
            'Reminders & Tasks': {
                'name': 'Reminders & Task Management',
                'goal': 'Never miss important follow-ups or relationship touchpoints',
                'hypothesis': 'We believe that smart reminders will increase engagement rates by 45% and prevent relationship decay',
                'stories': [
                    'Create contact reminders',
                    'Set recurring reminders',
                    'Task management',
                    'Calendar integration',
                    'Smart suggestions',
                    'Reminder templates',
                    'Bulk reminder creation',
                    'Reminder analytics',
                    'Mobile notifications',
                    'Email reminders'
                ]
            },
            'Dashboard': {
                'name': 'Dashboard & Business Intelligence',
                'goal': 'Provide real-time visibility into relationship health and business metrics',
                'hypothesis': 'We believe that executive dashboards will improve decision-making speed by 50%',
                'stories': [
                    'Executive dashboard',
                    'Custom KPIs',
                    'Real-time metrics',
                    'Trend analysis',
                    'Performance tracking',
                    'Goal setting',
                    'Alert configuration',
                    'Dashboard customization',
                    'Report scheduling',
                    'Data export'
                ]
            },
            'Vector Search': {
                'name': 'Vector Search & Semantic Intelligence',
                'goal': 'Enable intelligent search and discovery through semantic understanding',
                'hypothesis': 'We believe that semantic search will improve contact discovery accuracy by 70%',
                'stories': [
                    'Semantic contact search',
                    'Similar contact discovery',
                    'Content clustering',
                    'Smart recommendations',
                    'Duplicate detection',
                    'Context understanding',
                    'Multi-language search',
                    'Fuzzy matching',
                    'Search analytics',
                    'Search personalization'
                ]
            },
            'Communication': {
                'name': 'Communication Tracking & Insights',
                'goal': 'Track and analyze all communication patterns for relationship insights',
                'hypothesis': 'We believe that communication analytics will help identify at-risk relationships 2 weeks earlier',
                'stories': [
                    'Track email frequency',
                    'Communication patterns',
                    'Engagement scoring',
                    'Response time analysis',
                    'Communication health',
                    'Channel preferences',
                    'Best time to contact',
                    'Communication history',
                    'Sentiment tracking',
                    'Follow-up recommendations'
                ]
            }
        }
        
        for feature_name, feature_data in epic_templates.items():
            # Check if this feature is implemented
            if feature_name in components or feature_name in services:
                missing_epics.append({
                    'id': f'EPIC-{epic_id:03d}',
                    'name': feature_data['name'],
                    'goal': feature_data['goal'],
                    'hypothesis': feature_data['hypothesis'],
                    'stories': feature_data['stories'],
                    'components': components.get(feature_name, []),
                    'services': services.get(feature_name, [])
                })
                epic_id += 1
        
        return missing_epics
    
    def write_epic_document(self, epic: Dict, output_dir: Path):
        """Write an epic document"""
        epic_content = f"""# {epic['id']}: {epic['name']}

## Epic Overview
**Goal**: {epic['goal']}

**Hypothesis**: {epic['hypothesis']}

**Success Criteria**:
- Feature adoption rate > 60%
- User satisfaction score > 4.5/5
- Performance metrics meet targets
- Zero critical bugs in production

## User Stories

| ID | Story | Priority | Size | Status |
|----|-------|----------|------|--------|
"""
        
        story_id = 1
        for story in epic['stories']:
            story_num = f"US-{epic['id'].split('-')[1]}{story_id:02d}"
            epic_content += f"| {story_num} | {story} | SHOULD | M | ⬜ Planned |\n"
            story_id += 1
        
        epic_content += f"""

## Dependencies
- **Depends on**: Core infrastructure
- **Blocks**: Advanced features

## Implementation Status
**Components**: {', '.join(epic['components'][:5]) if epic['components'] else 'Various'}
**Services**: {', '.join(epic['services'][:5]) if epic['services'] else 'Various'}

## Technical Considerations
- Performance optimization required
- Security review needed
- Accessibility compliance (WCAG 2.1)
- Mobile responsiveness
- Internationalization support

## Metrics
- Feature usage rate
- Performance (p95 < 200ms)
- Error rate (< 0.1%)
- User satisfaction (NPS)

---
*Generated: {datetime.now().strftime('%Y-%m-%d')}*
*Status: Implemented - Needs Documentation*
"""
        
        filename = f"{epic['id'].lower()}-{epic['name'].lower().replace(' ', '-').replace('&', 'and')}.md"
        (output_dir / filename).write_text(epic_content)
        print(f"✅ Generated epic: {filename}")
    
    def generate_documentation(self):
        """Generate all missing documentation"""
        print("🔍 Analyzing codebase for implemented features...")
        
        # Create output directory
        output_dir = self.docs_dir / '02-epics'
        output_dir.mkdir(parents=True, exist_ok=True)
        
        # Generate missing epics
        missing_epics = self.generate_missing_epics()
        
        print(f"\n📊 Found {len(missing_epics)} missing epics")
        
        for epic in missing_epics:
            self.write_epic_document(epic, output_dir)
        
        # Generate summary report
        self.generate_summary_report(missing_epics)
        
        print(f"\n✨ Documentation generation complete!")
        print(f"📁 Generated files in: {output_dir}")
    
    def generate_summary_report(self, missing_epics: List[Dict]):
        """Generate a summary report of missing documentation"""
        report = f"""# Missing Documentation Summary

## Generated Epics
Total: {len(missing_epics)} new epics

| Epic ID | Name | Stories | Components | Services |
|---------|------|---------|------------|----------|
"""
        
        total_stories = 0
        for epic in missing_epics:
            total_stories += len(epic['stories'])
            report += f"| {epic['id']} | {epic['name']} | {len(epic['stories'])} | {len(epic['components'])} | {len(epic['services'])} |\n"
        
        report += f"""

## Statistics
- **New Epics**: {len(missing_epics)}
- **New User Stories**: {total_stories}
- **Average Stories per Epic**: {total_stories / len(missing_epics):.1f}

## Next Steps
1. Review generated epics for accuracy
2. Refine user stories with proper acceptance criteria
3. Add detailed BDD specifications
4. Update .metadata.yml with new counts
5. Link implementation code to documentation

---
*Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*
"""
        
        (self.docs_dir / 'MISSING_DOCUMENTATION_REPORT.md').write_text(report)
        print(f"📄 Generated summary report: MISSING_DOCUMENTATION_REPORT.md")

def main():
    import argparse
    
    parser = argparse.ArgumentParser(description='Generate missing VEST documentation from codebase')
    parser.add_argument('src_dir', help='Source code directory (usually src/)')
    parser.add_argument('-d', '--docs', default='docs', help='Documentation directory (default: docs)')
    parser.add_argument('--dry-run', action='store_true', help='Analyze without generating files')
    
    args = parser.parse_args()
    
    # Validate directories
    src_path = Path(args.src_dir)
    if not src_path.exists():
        print(f"❌ Source directory not found: {args.src_dir}")
        return
    
    docs_path = Path(args.docs)
    if not docs_path.exists():
        print(f"❌ Documentation directory not found: {args.docs}")
        print("Please run the VEST transformer first to create the base structure")
        return
    
    # Run analysis
    analyzer = ImplementationAnalyzer(src_path, docs_path)
    
    if args.dry_run:
        print("🔍 Dry run - analyzing only...")
        components = analyzer.analyze_components()
        services = analyzer.analyze_services()
        pages = analyzer.analyze_pages()
        
        print(f"\n📊 Analysis Results:")
        print(f"Features found in components: {list(components.keys())}")
        print(f"Service categories: {list(services.keys())}")
        print(f"Pages: {pages}")
    else:
        analyzer.generate_documentation()

if __name__ == "__main__":
    main()
