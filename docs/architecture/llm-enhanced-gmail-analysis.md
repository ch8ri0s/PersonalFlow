# LLM-Enhanced Gmail Contact Analysis

## Overview

This document describes the implementation of LLM-powered contact relevance scoring for Gmail suggestions in PersonalFlow CRM. The system uses local AI models to intelligently analyze email and calendar data to provide sophisticated contact recommendations.

## Architecture

### Core Components

1. **PromptManager Service** (`src/services/PromptManager.ts`)
   - Loads and manages YAML-based prompt templates
   - Supports handlebars-like template rendering
   - Provides caching and user customization capabilities

2. **LLMContactAnalyzer Service** (`src/services/LLMContactAnalyzer.ts`)
   - Analyzes contact relevance using local LLM
   - Classifies emails and enriches contact data
   - Calculates relationship signals and scoring

3. **Enhanced GmailService** (`src/services/GmailService.ts`)
   - Integrates LLM analysis into contact suggestions
   - Provides fallback scoring when LLM unavailable
   - Maintains performance with caching

4. **YAML Prompt Templates** (`src/prompts/gmail-contact-analysis.yaml`)
   - User-customizable prompts for different analysis types
   - Configurable scoring weights and thresholds
   - Version-controlled prompt evolution

## Key Features

### Multi-Factor Relevance Scoring

The system analyzes contacts using multiple dimensions:

- **Relationship Strength** (0.0-1.0): Based on interaction frequency and quality
- **Business Relevance** (0.0-1.0): Professional importance and potential value
- **Engagement Quality** (0.0-1.0): Depth of interactions and responsiveness
- **Recency Factor**: Boost for recent communications
- **Frequency Score**: Normalized interaction count

### Email Context Analysis

Each email is analyzed for:

- **Type Classification**: business_meeting, business_project, business_formal, business_casual, personal, automated, marketing, support
- **Urgency Level**: high, medium, low
- **Sentiment Tone**: positive, neutral, negative
- **Response Requirements**: whether email requires response
- **Communication Patterns**: response times, thread depth

### Relationship Signal Calculation

The system calculates sophisticated relationship metrics:

```typescript
interface RelationshipSignals {
  responseRate: number;           // How often they respond (0-100)
  initiationRate: number;         // How often they initiate (0-100)
  meetingFrequency: number;       // Meetings per month
  projectCollaboration: boolean;  // Evidence of work collaboration
  personalConnection: boolean;    // Personal topics mixed with business
  avgResponseTime: number;        // Average response time in hours
  avgThreadDepth: number;         // Average conversation length
  businessHoursPercent: number;   // % emails during business hours
  weekendCommunication: number;   // % emails on weekends
}
```

### Contact Enrichment

LLM analyzes email signatures and content to extract:

- Complete names and titles
- Company and department information
- Phone numbers and locations
- Professional interests and expertise areas
- Relationship context and history

## Prompt Templates

### Relationship Analysis Prompt

The main analysis prompt evaluates 8 key factors:

1. **Relationship Strength**: Overall relationship based on interaction patterns
2. **Business Relevance**: Professional importance and business value
3. **Engagement Quality**: Quality of interactions and mutual interest
4. **Relationship Type**: colleague, client, vendor, partner, personal, lead, stakeholder
5. **Priority Score**: Composite score for suggestion ranking
6. **Key Indicators**: Specific reasons for scoring (3-5 points)
7. **Suggested Action**: high_priority_add, add_to_contacts, monitor, skip
8. **Confidence**: LLM's confidence in analysis (0.0-1.0)

### Email Classification Prompt

Classifies individual emails into categories:

- **Email Type**: 9 distinct categories from meetings to marketing
- **Urgency Level**: 3-tier urgency classification
- **Sentiment Analysis**: Positive, neutral, negative tone detection
- **Response Requirements**: Whether email typically needs response

### Contact Enrichment Prompt

Extracts additional contact information:

- **Personal Details**: Full name, title, company, phone, location
- **Professional Context**: Department, interests, relationship history
- **Confidence Scoring**: Reliability of extracted information

## Configuration and Customization

### YAML Configuration Structure

```yaml
prompts:
  relationship_analysis:
    name: "Contact Relationship Analysis"
    template: "LLM prompt with {{variables}}"
    
settings:
  relationship_analysis:
    temperature: 0.1
    max_tokens: 600
    timeout_ms: 10000
    
customization:
  relationship_types: ["colleague", "client", "vendor", ...]
  priority_weights:
    relationship_strength: 0.3
    business_relevance: 0.3
    engagement_quality: 0.2
  scoring_thresholds:
    high_priority_min: 0.8
    add_to_contacts_min: 0.5
```

### User Customization (Future)

The system is designed to support user customization:

- Custom relationship types and categories
- Adjustable scoring weights and thresholds
- Personalized prompt templates
- Industry-specific analysis patterns

## Performance Optimization

### Caching Strategy

- **Analysis Results**: Contact analyses cached for 12 hours
- **Email Classifications**: Email type classifications cached permanently
- **Prompt Rendering**: Rendered prompts cached by variable combination
- **Relationship Signals**: Computed signals cached with contact data

### Batch Processing

- **Concurrent Analysis**: Process up to 5 contacts simultaneously
- **Limited Data**: Max 20 emails and 10 calendar events per contact
- **Timeout Management**: Configurable timeouts prevent hanging

### Fallback Mechanisms

When LLM is unavailable, the system provides:

- **Rule-based Classification**: Simple heuristics for email types
- **Frequency Scoring**: Basic relevance based on interaction count
- **Recency Weighting**: Time-decay scoring for recent contacts
- **Graceful Degradation**: Full functionality without AI dependency

## Integration Points

### Service Manager Integration

```typescript
// Gmail service initialization includes LLM setup
protected async initializeService(): Promise<void> {
  // ... existing initialization
  
  this.promptManager = new PromptManager()
  await this.promptManager.initialize()
  
  const aiService = new AIService()
  this.llmAnalyzer = new LLMContactAnalyzer(this.promptManager, aiService)
  await this.llmAnalyzer.initialize()
}
```

### Enhanced Contact Suggestions

```typescript
// LLM-powered contact ranking
const enhancedSuggestions = await Promise.all(
  candidateContacts.map(async (contact) => {
    const enhancedData = await this.gatherEnhancedContactData(contact, userEmail)
    const analysis = await this.llmAnalyzer.analyzeContactRelevance(enhancedData)
    
    return {
      ...contact,
      relevanceScore: analysis.priority_score,
      relationshipType: analysis.relationship_type,
      analysisMetadata: {
        businessRelevance: analysis.business_relevance,
        keyIndicators: analysis.key_indicators,
        confidence: analysis.confidence
      }
    }
  })
)
```

## Testing Strategy

### Comprehensive Test Coverage

- **Unit Tests**: Individual component testing with mocks
- **Integration Tests**: End-to-end analysis workflows
- **Fallback Testing**: Behavior when LLM unavailable
- **Performance Tests**: Caching and batch processing
- **Edge Case Testing**: Invalid data and error scenarios

### Mock Implementations

```typescript
// LLM response mocking for consistent testing
mockAIService.generateResponse.mockResolvedValue(JSON.stringify({
  relationship_strength: 0.8,
  business_relevance: 0.9,
  relationship_type: 'colleague',
  priority_score: 0.88,
  suggested_action: 'high_priority_add'
}))
```

## Benefits and Impact

### Improved Contact Relevance

- **Intelligent Ranking**: LLM-based scoring vs simple frequency
- **Context Awareness**: Understanding of business vs personal relationships
- **Quality Filtering**: Automatic filtering of low-value contacts
- **Relationship Insights**: Deep understanding of communication patterns

### Enhanced User Experience

- **Smarter Suggestions**: More relevant contact recommendations
- **Rich Metadata**: Detailed analysis explaining why contacts are suggested
- **Customizable Scoring**: User-adjustable relevance criteria
- **Performance**: Fast suggestions with intelligent caching

### Scalable Architecture

- **Modular Design**: Independent components for easy maintenance
- **Configurable Prompts**: YAML-based customization without code changes
- **Fallback Support**: Graceful degradation maintains functionality
- **Future-Proof**: Extensible for additional analysis types

## Future Enhancements

### Advanced Features

1. **Learning from User Actions**: Train on acceptance/rejection patterns
2. **Industry-Specific Analysis**: Customized prompts for different industries
3. **Multi-Language Support**: Internationalized prompt templates
4. **Advanced Relationship Mapping**: Network analysis of contact connections

### Performance Improvements

1. **Streaming Analysis**: Real-time analysis as emails arrive
2. **Incremental Updates**: Update analyses based on new interactions
3. **Distributed Processing**: Scale analysis across multiple models
4. **Smart Caching**: Predictive analysis for likely-needed contacts

This LLM-enhanced system transforms basic frequency-based Gmail suggestions into intelligent, context-aware contact recommendations that understand relationship nuances and business relevance.