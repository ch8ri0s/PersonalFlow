#!/usr/bin/env python3
"""
Transform BDD specifications into VEST (Vision-Epic-Story-Technical) structure
Analyzes existing BDD markdown files and creates a hierarchical documentation system
"""

import os
import re
import yaml
import json
from pathlib import Path
from datetime import datetime
from typing import Dict, List, Any, Optional
from dataclasses import dataclass, field, asdict
import argparse

@dataclass
class UserStory:
    id: str
    title: str
    persona: str
    action: str
    value: str
    acceptance_criteria: List[str] = field(default_factory=list)
    priority: str = "SHOULD"
    size: str = "M"
    epic_id: str = ""
    source_file: str = ""
    scenarios: List[Dict] = field(default_factory=list)

@dataclass
class Epic:
    id: str
    name: str
    goal: str
    hypothesis: str
    success_criteria: List[str] = field(default_factory=list)
    user_stories: List[UserStory] = field(default_factory=list)
    dependencies: List[str] = field(default_factory=list)
    source_files: List[str] = field(default_factory=list)

@dataclass
class Persona:
    name: str
    role: str
    goal: str
    pain_points: List[str] = field(default_factory=list)
    usage_patterns: List[str] = field(default_factory=list)
    success_metrics: List[str] = field(default_factory=list)

class BDDParser:
    """Parse BDD specification files"""
    
    def __init__(self, file_path: str):
        self.file_path = file_path
        self.content = self._read_file()
        self.sections = self._parse_sections()
    
    def _read_file(self) -> str:
        with open(self.file_path, 'r', encoding='utf-8') as f:
            return f.read()
    
    def _parse_sections(self) -> Dict[str, str]:
        """Split markdown into major sections"""
        sections = {}
        current_section = None
        current_content = []
        
        for line in self.content.split('\n'):
            if line.startswith('## '):
                if current_section:
                    sections[current_section] = '\n'.join(current_content)
                current_section = line.replace('## ', '').strip()
                current_content = []
            elif current_section:
                current_content.append(line)
        
        if current_section:
            sections[current_section] = '\n'.join(current_content)
        
        return sections
    
    def extract_business_value(self) -> Dict[str, str]:
        """Extract business value section"""
        overview = self.sections.get('Feature Overview', '')
        
        # Parse business value bullets
        purpose_match = re.search(r'\*\*Purpose\*\*:\s*(.+?)(?=\n|$)', overview)
        problem_match = re.search(r'\*\*User Problem\*\*:\s*(.+?)(?=\n|$)', overview)
        impact_match = re.search(r'\*\*Business Impact\*\*:\s*(.+?)(?=\n|$)', overview)
        
        # Extract description paragraphs
        desc_section = overview.split('### Feature Description')[-1] if '### Feature Description' in overview else ''
        description = desc_section.split('##')[0].strip() if desc_section else ''
        
        return {
            'purpose': purpose_match.group(1).strip() if purpose_match else '',
            'problem': problem_match.group(1).strip() if problem_match else '',
            'impact': impact_match.group(1).strip() if impact_match else '',
            'description': description
        }
    
    def extract_personas(self) -> List[Persona]:
        """Extract user personas"""
        personas = []
        personas_section = self.sections.get('User Personas', '')
        
        # Split by "### Primary/Secondary/Tertiary User:"
        persona_blocks = re.findall(r'###[^#]+User:\s*([^#]+)', personas_section)
        
        for block in persona_blocks:
            lines = block.strip().split('\n')
            name_match = re.search(r'User:\s*(.+?)\s*\((.+?)\)', block)
            if not name_match:
                # Try to extract from first line
                name_match = re.search(r'(.+?)\s*\((.+?)\)', lines[0]) if lines else None
            
            if name_match:
                persona = Persona(
                    name=name_match.group(2),
                    role=name_match.group(1) if 'User:' not in name_match.group(1) else 'User',
                    goal='',
                    pain_points=[],
                    usage_patterns=[],
                    success_metrics=[]
                )
                
                for line in lines:
                    if '**Goal**:' in line:
                        persona.goal = line.split('**Goal**:')[-1].strip()
                    elif '**Pain Point**:' in line:
                        persona.pain_points.append(line.split('**Pain Point**:')[-1].strip())
                    elif '**Usage Pattern**:' in line:
                        persona.usage_patterns.append(line.split('**Usage Pattern**:')[-1].strip())
                    elif '**Success Metric**:' in line:
                        persona.success_metrics.append(line.split('**Success Metric**:')[-1].strip())
                
                personas.append(persona)
        
        return personas
    
    def extract_scenarios(self) -> List[Dict]:
        """Extract Gherkin scenarios"""
        scenarios = []
        
        # Find all scenario blocks
        scenario_pattern = r'####?\s*Scenario:\s*(.+?)\n```gherkin\n(.*?)\n```'
        matches = re.findall(scenario_pattern, self.content, re.DOTALL)
        
        for title, gherkin in matches:
            # Parse Given/When/Then
            given = re.findall(r'Given\s+(.+?)(?=\n(?:When|Then|And|$))', gherkin, re.DOTALL)
            when = re.findall(r'When\s+(.+?)(?=\n(?:Then|And|$))', gherkin, re.DOTALL)
            then = re.findall(r'Then\s+(.+?)(?=\n(?:And|$))', gherkin, re.DOTALL)
            
            scenarios.append({
                'title': title.strip(),
                'given': [g.strip() for g in given],
                'when': [w.strip() for w in when],
                'then': [t.strip() for t in then],
                'raw': gherkin
            })
        
        return scenarios
    
    def extract_acceptance_criteria(self) -> Dict[str, List[str]]:
        """Extract acceptance criteria"""
        criteria = {
            'functional': [],
            'non_functional': []
        }
        
        ac_section = self.sections.get('Acceptance Criteria', '')
        
        # Extract functional requirements
        func_match = re.search(r'### Functional Requirements\n(.*?)(?=###|\Z)', ac_section, re.DOTALL)
        if func_match:
            criteria['functional'] = [
                line.strip() for line in func_match.group(1).split('\n')
                if line.strip() and line.strip()[0].isdigit()
            ]
        
        # Extract non-functional requirements
        nonfunc_match = re.search(r'### Non-Functional Requirements\n(.*?)(?=##|\Z)', ac_section, re.DOTALL)
        if nonfunc_match:
            criteria['non_functional'] = [
                line.strip() for line in nonfunc_match.group(1).split('\n')
                if line.strip() and line.strip()[0].isdigit()
            ]
        
        return criteria

class VESTGenerator:
    """Generate VEST structure from parsed BDD specs"""
    
    def __init__(self, output_dir: str = "docs_vest"):
        self.output_dir = Path(output_dir)
        self.epics: List[Epic] = []
        self.personas: Dict[str, Persona] = {}
        self.vision_data: Dict = {}
        self.metadata: Dict = {}
        self.epic_map: Dict = {}
        
    def analyze_specs(self, spec_files: List[str]):
        """Analyze all BDD specs and extract structure"""
        
        epic_map = {
            'contact-management': Epic(
                id="EPIC-001",
                name="Contact Management",
                goal="Enable efficient contact creation, management, and deduplication",
                hypothesis="We believe that intelligent contact management will reduce duplicate entries by 85% and increase data quality by 40%",
                success_criteria=[]
            ),
            'gmail-integration': Epic(
                id="EPIC-002", 
                name="Gmail Integration",
                goal="Seamlessly discover and import contacts from Gmail",
                hypothesis="We believe that automatic contact discovery from Gmail will increase contact database completeness by 60%",
                success_criteria=[]
            ),
            'analytics': Epic(
                id="EPIC-003",
                name="Analytics and Observability",
                goal="Provide insights into user behavior and system performance",
                hypothesis="We believe that comprehensive analytics will improve feature adoption by 30% through data-driven improvements",
                success_criteria=[]
            ),
            'linkedin-integration': Epic(
                id="EPIC-004",
                name="LinkedIn Integration",
                goal="Enrich contacts with professional information from LinkedIn",
                hypothesis="We believe that LinkedIn enrichment will increase contact completeness by 50%",
                success_criteria=[]
            )
        }
        
        story_counter = 1
        
        for spec_file in spec_files:
            print(f"Analyzing {spec_file}...")
            parser = BDDParser(spec_file)
            
            # Determine which epic this belongs to
            filename = Path(spec_file).stem
            epic = None
            
            if 'contact' in filename and 'gmail' not in filename:
                epic = epic_map['contact-management']
            elif 'gmail' in filename:
                epic = epic_map['gmail-integration']
            elif 'analytics' in filename or 'opik' in filename or 'posthog' in filename:
                epic = epic_map['analytics']
            elif 'linkedin' in filename:
                epic = epic_map['linkedin-integration']
            elif 'settings' in filename or 'configuration' in filename:
                # Create a settings/configuration epic
                if 'settings-configuration' not in epic_map:
                    epic_map['settings-configuration'] = Epic(
                        id="EPIC-005",
                        name="Settings and Configuration",
                        goal="Provide comprehensive settings management for personalization and control",
                        hypothesis="We believe that granular settings control will improve user satisfaction by 25%",
                        success_criteria=[]
                    )
                epic = epic_map['settings-configuration']
            elif 'company' in filename:
                # Create a company intelligence epic
                if 'company-intelligence' not in epic_map:
                    epic_map['company-intelligence'] = Epic(
                        id="EPIC-006",
                        name="Company Intelligence",
                        goal="Provide intelligent company data enrichment and insights",
                        hypothesis="We believe that company intelligence will increase B2B engagement by 45%",
                        success_criteria=[]
                    )
                epic = epic_map['company-intelligence']
            else:
                # Create a new epic if needed
                epic_key = self._sanitize_filename(filename.replace('-spec', '').replace('-bdd', ''))
                if epic_key not in epic_map:
                    epic_map[epic_key] = Epic(
                        id=f"EPIC-{len(epic_map) + 1:03d}",
                        name=filename.replace('-', ' ').replace('_', ' ').replace('.md', '').replace('spec', '').replace('bdd', '').strip().title(),
                        goal="",
                        hypothesis="",
                        success_criteria=[]
                    )
                epic = epic_map[epic_key]
            
            epic.source_files.append(spec_file)
            
            # Extract business value for epic
            business_value = parser.extract_business_value()
            if not epic.goal and business_value['purpose']:
                epic.goal = business_value['purpose']
            
            # Extract personas
            personas = parser.extract_personas()
            for persona in personas:
                if persona.name not in self.personas:
                    self.personas[persona.name] = persona
            
            # Extract scenarios and create user stories
            scenarios = parser.extract_scenarios()
            
            # Group scenarios into logical user stories
            story_groups = self._group_scenarios_into_stories(scenarios, parser)
            
            for group in story_groups:
                story = UserStory(
                    id=f"US-{story_counter:03d}",
                    title=group['title'],
                    persona=group['persona'],
                    action=group['action'],
                    value=group['value'],
                    acceptance_criteria=group['criteria'],
                    epic_id=epic.id,
                    source_file=spec_file,
                    scenarios=group['scenarios']
                )
                epic.user_stories.append(story)
                story_counter += 1
            
            # Extract acceptance criteria for epic
            criteria = parser.extract_acceptance_criteria()
            epic.success_criteria.extend(criteria['functional'][:3])  # Top 3 functional
            
            # Add epic if not already in list
            if epic not in self.epics:
                self.epics.append(epic)
    
    def _group_scenarios_into_stories(self, scenarios: List[Dict], parser: BDDParser) -> List[Dict]:
        """Group related scenarios into user stories"""
        stories = []
        
        # Extract personas for context
        personas = parser.extract_personas()
        default_persona = personas[0].role if personas else "User"
        
        # Group scenarios by feature area
        feature_groups = {}
        for scenario in scenarios:
            # Extract feature from scenario title
            title = scenario['title']
            
            # Common patterns for grouping
            if 'modal' in title.lower() and 'open' in title.lower():
                feature = 'Access Contact Modal'
            elif 'field' in title.lower() or 'validation' in title.lower():
                feature = 'Validate Contact Information'
            elif 'duplicate' in title.lower():
                feature = 'Detect and Handle Duplicates'
            elif 'import' in title.lower():
                feature = 'Import Contacts from CSV'
            elif 'export' in title.lower():
                feature = 'Export Contacts to CSV'
            elif 'mapping' in title.lower():
                feature = 'Map CSV Fields'
            else:
                # Use first few words as feature
                feature = ' '.join(title.split()[:3])
            
            if feature not in feature_groups:
                feature_groups[feature] = []
            feature_groups[feature].append(scenario)
        
        # Create user stories from groups
        for feature, group_scenarios in feature_groups.items():
            # Generate story from scenarios
            action = feature.lower().replace(' ', '_')
            
            # Extract acceptance criteria from scenarios
            criteria = []
            for s in group_scenarios[:3]:  # First 3 scenarios as criteria
                if s['given'] and s['when'] and s['then']:
                    criteria.append(f"Given {s['given'][0]}, when {s['when'][0]}, then {s['then'][0]}")
            
            stories.append({
                'title': feature,
                'persona': default_persona,
                'action': f"{feature.lower()}",
                'value': f"efficiently manage contacts",  # Generic, will be improved
                'criteria': criteria,
                'scenarios': group_scenarios
            })
        
        return stories
    
    def generate_structure(self):
        """Generate the complete VEST structure"""
        
        # Create directory structure
        dirs = [
            '00-vision',
            '01-roadmap', 
            '02-epics',
            '03-user-stories',
            '04-specifications/bdd',
            '04-specifications/api',
            '04-specifications/data-models',
            '04-specifications/architecture',
            '05-implementation'
        ]
        
        for dir_path in dirs:
            (self.output_dir / dir_path).mkdir(parents=True, exist_ok=True)
        
        # Generate vision documents
        self._generate_vision()
        self._generate_personas()
        
        # Generate roadmap
        self._generate_roadmap()
        
        # Generate epics
        for epic in self.epics:
            self._generate_epic(epic)
        
        # Generate user stories
        for epic in self.epics:
            epic_dir = self.output_dir / '03-user-stories' / self._sanitize_filename(epic.name)
            epic_dir.mkdir(parents=True, exist_ok=True)
            
            for story in epic.user_stories:
                self._generate_user_story(story, epic_dir)
        
        # Generate metadata
        self._generate_metadata()
        
        # Generate START-HERE
        self._generate_start_here()
        
        print(f"\n✅ VEST structure generated in {self.output_dir}/")
    
    def _generate_vision(self):
        """Generate product vision document"""
        vision_content = f"""# PersonalFlow CRM - Product Vision

## Vision Statement
Enable professionals to build meaningful relationships through intelligent, 
privacy-first contact management that learns from their communication patterns.

## Core Principles
1. **Relationship-First**: Not just contact storage, but relationship insights
2. **Privacy by Design**: User owns their data, always  
3. **Intelligent Augmentation**: AI assists, human decides
4. **Seamless Integration**: Works where users work (Gmail, LinkedIn, etc.)

## Product Goals
{chr(10).join(f"- {epic.goal}" for epic in self.epics if epic.goal)}

## Success Metrics
- **North Star**: Weekly Active Relationship Engagements
- **User Success**: Time from contact creation to first meaningful interaction
- **Business Success**: User retention at 6 months
- **Quality**: <5% duplicate contact rate
- **Performance**: <200ms modal load time

## Target Outcomes
Based on our BDD specifications, we expect:
- 85% reduction in duplicate contacts through LLM-powered detection
- 50% decrease in contact creation time with smart prefilling
- 40% increase in contact completeness through enrichment
- 90% successful import rate for valid CSV data

---
*Generated: {datetime.now().strftime('%Y-%m-%d')}*
"""
        
        (self.output_dir / '00-vision' / 'product-vision.md').write_text(vision_content)
    
    def _generate_personas(self):
        """Generate personas document"""
        personas_content = f"""# PersonalFlow CRM - User Personas

## Overview
Our users are professionals who value relationships and need efficient tools to manage their growing networks.

## Primary Personas

"""
        for name, persona in self.personas.items():
            personas_content += f"""### {persona.role}: {name}

**Goal**: {persona.goal}

**Pain Points**:
{chr(10).join(f"- {p}" for p in persona.pain_points)}

**Usage Patterns**:
{chr(10).join(f"- {p}" for p in persona.usage_patterns)}

**Success Metrics**:
{chr(10).join(f"- {m}" for m in persona.success_metrics)}

---

"""
        
        personas_content += f"""
## Persona Journey Map

| Persona | Discovery | Onboarding | Regular Use | Advanced Use |
|---------|-----------|------------|-------------|--------------|
{chr(10).join(f"| {p.name} | Find via search | Import contacts | Daily contact adds | {p.usage_patterns[0] if p.usage_patterns else 'Bulk operations'} |" for p in self.personas.values())}

---
*Generated: {datetime.now().strftime('%Y-%m-%d')}*
"""
        
        (self.output_dir / '00-vision' / 'personas.md').write_text(personas_content)
    
    def _generate_roadmap(self):
        """Generate roadmap document"""
        roadmap_content = f"""# PersonalFlow CRM - Product Roadmap

## Epic Overview

```mermaid
graph LR
    A[Contact Management] --> B[Gmail Integration]
    A --> C[LinkedIn Integration]
    B --> D[Analytics]
    C --> D
```

## Release Plan

### Phase 1: Foundation (Q1 2025)
{chr(10).join(f"- **{epic.id}**: {epic.name}" for epic in self.epics[:2])}

### Phase 2: Intelligence (Q2 2025)
{chr(10).join(f"- **{epic.id}**: {epic.name}" for epic in self.epics[2:4] if len(self.epics) > 2)}

### Phase 3: Scale (Q3 2025)
- Advanced deduplication
- Team collaboration features
- API access

## Epic Dependencies

| Epic | Depends On | Enables |
|------|------------|---------|
{chr(10).join(f"| {epic.name} | {', '.join(epic.dependencies) or 'None'} | TBD |" for epic in self.epics)}

## Success Criteria

By end of Q2 2025:
- 1000+ active users
- <2% duplicate rate
- 95% import success rate
- 4.5+ user satisfaction score

---
*Generated: {datetime.now().strftime('%Y-%m-%d')}*
"""
        
        (self.output_dir / '01-roadmap' / 'epic-map.md').write_text(roadmap_content)
    
    def _generate_epic(self, epic: Epic):
        """Generate epic document"""
        epic_content = f"""# {epic.id}: {epic.name}

## Epic Overview
**Goal**: {epic.goal}

**Hypothesis**: {epic.hypothesis}

**Success Criteria**:
{chr(10).join(f"- {c}" for c in epic.success_criteria[:5])}

## User Stories

| ID | Story | Priority | Size | Status |
|----|-------|----------|------|--------|
{chr(10).join(f"| [{s.id}](../../03-user-stories/{self._sanitize_filename(epic.name)}/{s.id.lower()}-{self._sanitize_filename(s.title)}.md) | As a {s.persona}, I want to {s.action} so that {s.value} | {s.priority} | {s.size} | ⬜ Planned |" for s in epic.user_stories[:10])}

## Dependencies
- **Depends on**: {', '.join(epic.dependencies) if epic.dependencies else 'None'}
- **Blocks**: TBD

## Source Specifications
{chr(10).join(f"- [{Path(f).name}](../../04-specifications/bdd/{Path(f).name})" for f in epic.source_files)}

## Technical Considerations
- LLM-powered deduplication
- Real-time validation
- Background processing for imports
- E.164 phone formatting
- GDPR compliance

## Metrics
- Feature adoption rate
- Error rate
- Performance (p95 latency)
- User satisfaction score

---
*Generated: {datetime.now().strftime('%Y-%m-%d')}*
*Status: Ready for Planning*
"""
        
        filename = f"{epic.id.lower()}-{self._sanitize_filename(epic.name)}.md"
        (self.output_dir / '02-epics' / filename).write_text(epic_content)
    
    def _sanitize_filename(self, text: str) -> str:
        """Sanitize text for use in filenames"""
        # Replace problematic characters
        replacements = {
            '/': '-',
            '\\': '-',
            ':': '-',
            '*': '',
            '?': '',
            '"': '',
            '<': '',
            '>': '',
            '|': '-',
            '&': 'and',
            '#': '',
            '@': 'at',
            '%': 'percent',
            '!': '',
            '(': '',
            ')': '',
            '[': '',
            ']': '',
            '{': '',
            '}': '',
            ',': '',
            '.': '',
            ';': '',
            '=': '-',
            '+': 'plus',
            '~': '',
            '`': '',
            "'": ''
        }
        
        result = text.lower()
        for old, new in replacements.items():
            result = result.replace(old, new)
        
        # Replace multiple consecutive hyphens with single hyphen
        while '--' in result:
            result = result.replace('--', '-')
        
        # Remove leading/trailing hyphens
        result = result.strip('-')
        
        # Limit length to avoid filesystem issues
        if len(result) > 100:
            result = result[:100]
        
        return result or 'unnamed'
    
    def _generate_user_story(self, story: UserStory, output_dir: Path):
        """Generate user story document"""
        story_content = f"""# {story.id}: {story.title}

## Story
**As a** {story.persona}  
**I want to** {story.action}  
**So that** {story.value}

## Context
This story is part of [{story.epic_id}](../../02-epics/{story.epic_id.lower()}-*.md)

Source specification: [{Path(story.source_file).name}](../../04-specifications/bdd/{Path(story.source_file).name})

## Acceptance Criteria

{chr(10).join(f"{i+1}. {c}" for i, c in enumerate(story.acceptance_criteria[:5]))}

## Scenarios

{chr(10).join(f"- {s['title']}" for s in story.scenarios[:5])}

## Design Requirements
- Responsive layout (mobile to 4K)
- Dark mode support
- Accessibility (WCAG 2.1 AA)
- Loading states
- Error handling

## Technical Notes
- Real-time validation
- LLM integration for deduplication
- Background processing
- Performance: <200ms response time

## Definition of Done
- [ ] BDD specification reviewed
- [ ] Design approved
- [ ] Unit tests written (>80% coverage)
- [ ] Integration tests passing
- [ ] Code reviewed
- [ ] Documentation updated
- [ ] Accessibility tested
- [ ] Performance validated

## Links
- Epic: [{story.epic_id}](../../02-epics/{story.epic_id.lower()}-*.md)
- BDD Spec: [Detailed Scenarios](../../04-specifications/bdd/{Path(story.source_file).name})
- Design: [Figma](#) (placeholder)
- API Spec: [OpenAPI](#) (placeholder)

---
*Generated: {datetime.now().strftime('%Y-%m-%d')}*
*Priority: {story.priority}*
*Size: {story.size}*
"""
        
        # Sanitize the filename
        filename = f"{story.id.lower()}-{self._sanitize_filename(story.title)}.md"
        (output_dir / filename).write_text(story_content)
    
    def _generate_metadata(self):
        """Generate metadata.yml file"""
        metadata = {
            'project': {
                'name': 'PersonalFlow CRM',
                'type': 'web-application',
                'version': '0.1.0',
                'description': 'Privacy-first personal CRM with AI-powered insights'
            },
            'context': {
                'business': {
                    'domain': 'relationship-management',
                    'target_users': ['professionals', 'sales', 'founders', 'relationship managers'],
                    'key_metrics': ['engagement_rate', 'contact_quality', 'interaction_frequency', 'duplicate_prevention_rate']
                },
                'technical': {
                    'stack': ['nextjs', 'typescript', 'postgres', 'docker'],
                    'architecture': 'microservices',
                    'deployment': 'docker-compose',
                    'ai_integration': 'LLM for deduplication and field mapping'
                }
            },
            'documentation': {
                'structure': 'VEST',
                'sources': {
                    'vision': 'docs/00-vision/',
                    'roadmap': 'docs/01-roadmap/',
                    'epics': 'docs/02-epics/',
                    'stories': 'docs/03-user-stories/',
                    'specs': 'docs/04-specifications/',
                    'implementation': 'docs/05-implementation/'
                },
                'stats': {
                    'epics': len(self.epics),
                    'user_stories': sum(len(e.user_stories) for e in self.epics),
                    'personas': len(self.personas),
                    'last_updated': datetime.now().isoformat()
                }
            },
            'tools_config': {
                'cursor': {
                    'rules_path': '.cursorrules',
                    'context_paths': ['docs/00-vision', 'docs/02-epics', 'docs/03-user-stories']
                },
                'claude': {
                    'instructions_path': 'claude.md',
                    'project_knowledge': ['docs/']
                },
                'github_copilot': {
                    'includes': ['docs/04-specifications']
                }
            },
            'ai_instructions': {
                'role': 'You are helping build PersonalFlow CRM, a privacy-first personal relationship management system',
                'context': 'See docs/00-vision/product-vision.md for product vision',
                'principles': [
                    'User privacy is paramount',
                    'Prefer simple solutions',
                    'Follow BDD specifications exactly',
                    'Use LLM for intelligent features',
                    'Ensure GDPR compliance'
                ],
                'key_features': [
                    'Contact management with deduplication',
                    'Gmail integration for contact discovery',
                    'CSV import/export with field mapping',
                    'LinkedIn enrichment',
                    'Analytics and observability'
                ]
            }
        }
        
        with open(self.output_dir / '.metadata.yml', 'w') as f:
            yaml.dump(metadata, f, default_flow_style=False, sort_keys=False)
    
    def _generate_start_here(self):
        """Generate START-HERE.md guide"""
        start_content = f"""# 🚀 PersonalFlow CRM - Start Here

## 📋 Quick Navigation

### For Different Roles
- **📊 Product Owner?** → [Product Vision](00-vision/product-vision.md) | [Roadmap](01-roadmap/epic-map.md)
- **💻 Developer?** → [User Stories](03-user-stories/) | [BDD Specs](04-specifications/bdd/)
- **🎨 Designer?** → [Personas](00-vision/personas.md) | [User Stories](03-user-stories/)
- **🧪 QA Engineer?** → [BDD Specs](04-specifications/bdd/) | [Acceptance Criteria](02-epics/)
- **🤖 Using AI Tools?** → Check [.metadata.yml](.metadata.yml) for context

## 📍 Current Status

### Active Epics
{chr(10).join(f"- [{epic.id}](02-epics/{epic.id.lower()}-{self._sanitize_filename(epic.name)}.md): {epic.name}" for epic in self.epics[:3])}

### Key Metrics
- **Epics**: {len(self.epics)}
- **User Stories**: {sum(len(e.user_stories) for e in self.epics)}
- **Personas**: {len(self.personas)}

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
*Last Updated: {datetime.now().strftime('%Y-%m-%d')}*
*Generated from BDD specifications*
"""
        
        (self.output_dir / 'START-HERE.md').write_text(start_content)

def main():
    parser = argparse.ArgumentParser(description='Transform BDD specs to VEST structure')
    parser.add_argument('input_dir', help='Directory containing BDD specifications')
    parser.add_argument('-o', '--output', default='docs_vest', help='Output directory (default: docs_vest)')
    parser.add_argument('--copy-specs', action='store_true', help='Copy original specs to new structure')
    
    args = parser.parse_args()
    
    # Find all BDD spec files
    spec_files = []
    input_path = Path(args.input_dir)
    
    if input_path.is_dir():
        spec_files = list(input_path.glob('**/*-spec.md'))
    else:
        print(f"Error: {args.input_dir} is not a valid directory")
        return
    
    if not spec_files:
        print(f"No BDD specification files (*-spec.md) found in {args.input_dir}")
        return
    
    print(f"Found {len(spec_files)} BDD specification files")
    
    # Generate VEST structure
    generator = VESTGenerator(args.output)
    generator.analyze_specs([str(f) for f in spec_files])
    generator.generate_structure()
    
    # Copy original specs if requested
    if args.copy_specs:
        dest_dir = Path(args.output) / '04-specifications' / 'bdd'
        for spec_file in spec_files:
            dest_file = dest_dir / spec_file.name
            dest_file.write_text(spec_file.read_text())
            print(f"Copied {spec_file.name} to specifications/bdd/")
    
    print(f"""
✨ Transformation Complete!

Your VEST documentation structure has been created in: {args.output}/

Next steps:
1. Review generated documents and adjust as needed
2. Copy the structure to your project's docs folder
3. Configure your AI tools to reference the new structure
4. Use .metadata.yml for tool-agnostic configuration

Start exploring from: {args.output}/START-HERE.md
""")

if __name__ == "__main__":
    main()