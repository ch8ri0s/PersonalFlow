# Opik LLM Observability Integration Guide

This document outlines the complete implementation plan for integrating Opik observability into PersonalFlow CRM's LLM stack.

## Overview

Opik is an open-source LLM evaluation and observability platform that provides:
- **Tracing**: Monitor every LLM interaction with prompts, responses, metadata, costs, and latency
- **Evaluation**: Automated LLM-as-a-judge metrics for hallucination detection, moderation, and quality scoring
- **Monitoring**: Production dashboards for cost tracking, performance monitoring, and real-time insights
- **Datasets**: Create and manage evaluation datasets for systematic testing

## Implementation Plan

### Phase 1: Foundation Setup ✅

**Completed:**
- [x] Added Opik SDK dependency (`opik: ^0.2.18`)
- [x] Created `OpikService` class for observability management
- [x] Updated service manager to initialize Opik service
- [x] Added OpikService to TypeScript interfaces
- [x] Integrated OpikService into AIService for automatic LLM call tracing

**What it provides:**
- Automatic tracing of all LLM calls through AIService
- Configuration management for API keys and endpoints
- Graceful fallback when Opik is disabled or unavailable

### Phase 2: AI Service Integration ✅

**Completed:**
- [x] Modified AIService to accept OpikService dependency
- [x] Added `generateResponse()` method with Opik tracing
- [x] Automatic logging of model, provider, tokens, cost, and latency
- [x] Error handling and trace completion on failures

**What it provides:**
- Every LLM call automatically traced to Opik
- Rich metadata including contact IDs, feature context, and performance metrics
- Token usage and cost tracking across all AI features

### Phase 3: Frontend Configuration ✅

**Completed:**
- [x] Created IPC handlers for Opik configuration (`opikHandlers.ts`)
- [x] Built React settings component (`OpikSettings.tsx`)
- [x] Updated preload script with Opik API methods
- [x] Added handlers to main handler registration

**What it provides:**
- User-friendly configuration interface in Settings
- Connection testing and status validation
- Secure API key management with show/hide functionality

### Phase 4: Automatic Service Integration ✅

**Completed:**
- [x] Updated service manager to pass OpikService to AIService
- [x] Integrated Opik tracing into existing AI features:
  - [x] RelationshipIntelligenceService - relationship analysis with communication stats metadata
  - [x] LLMContactAnalyzer (Gmail analysis) - contact relevance, email classification, and contact enrichment
  - [x] Contact enrichment workflows - comprehensive contact data enhancement
  - [x] Company tracking AI features - sector classification and business intelligence
- [x] Added feature-specific metadata and tagging for all AI operations
- [x] Integrated PostHogAnalyticsService for product analytics and feature flags

**What it provides:**
- Complete LLM observability across all PersonalFlow AI features
- Rich contextual metadata for each AI operation (contact IDs, feature context, performance metrics)
- Comprehensive tagging system for filtering and analysis in Opik dashboard
- Automatic cost and performance tracking for relationship analysis, Gmail processing, contact enhancement, and company intelligence

### Phase 5: Advanced Features (Future)

**Planned:**
- [ ] Evaluation dataset creation for contact analysis
- [ ] LLM-as-a-judge metrics for:
  - Contact enrichment quality
  - Email relevance scoring
  - Relationship analysis accuracy
- [ ] Production monitoring dashboard
- [ ] Custom evaluation metrics for PersonalFlow use cases

## Installation Instructions

### 1. Install Dependencies

```bash
npm install opik
```

### 2. Configure Environment Variables (Optional)

Create or update your `.env` file:

```bash
# Opik Configuration (optional - can be configured via UI)
OPIK_API_KEY=your_opik_api_key_here
OPIK_URL_OVERRIDE=https://www.comet.com/opik/api
OPIK_PROJECT_NAME=PersonalFlow-CRM
OPIK_WORKSPACE=default
```

### 3. Update Service Manager

Update `src/electron/serviceManager.ts` to pass OpikService to AIService:

```typescript
// After OpikService initialization
if (services.aiService && services.opikService) {
  services.aiService.setOpikService(services.opikService);
}
```

### 4. Add Opik Settings to UI

Add the OpikSettings component to your Settings page:

```typescript
import { OpikSettings } from '../components/OpikSettings';

// In your Settings component
<OpikSettings />
```

## Usage Guide

### 1. Configuration

1. Navigate to Settings → AI & Integrations
2. Scroll to "Opik LLM Observability" section
3. Toggle "Enable Opik Observability"
4. Enter your Opik API key (get from [Comet Opik](https://www.comet.com/opik))
5. Configure endpoint (default works for Comet Cloud)
6. Set project name (defaults to "PersonalFlow-CRM")
7. Click "Save Configuration"
8. Click "Test Connection" to verify setup

### 2. Monitoring LLM Calls

Once enabled, Opik automatically traces:
- Contact enhancement requests
- AI-powered email analysis
- Relationship intelligence scoring
- Company clustering analysis
- All other LLM interactions

### 3. Viewing Traces

1. Visit your Opik dashboard at [comet.com/opik](https://www.comet.com/opik)
2. Navigate to your PersonalFlow-CRM project
3. View individual traces with:
   - Input prompts and outputs
   - Token usage and costs
   - Latency metrics
   - Feature context (contact IDs, operation types)
   - Success/error status

### 4. Advanced Features

**Custom Tracing:**
```typescript
// Manual trace creation
const traceId = await window.api.opikCreateTrace(
  'custom-operation',
  { input: 'data' },
  { contactId: '123', feature: 'custom' },
  ['custom', 'manual']
);

// Complete trace
await window.api.opikCompleteTrace(
  traceId,
  { output: 'result' },
  { success: true }
);
```

**Feedback Scores:**
```typescript
await window.api.opikAddFeedbackScore(
  traceId,
  'quality',
  0.9,
  'High quality response'
);
```

## Technical Architecture

### Service Dependencies

```
OpikService
    ↓
AIService ← RelationshipIntelligenceService
    ↓           ↓
LLMContactAnalyzer
    ↓
GmailService
```

### Data Flow

1. **LLM Call Initiated** → AIService.generateResponse()
2. **Trace Created** → OpikService.createTrace()
3. **LLM Request** → Provider (OpenAI, Mistral, etc.)
4. **Response Received** → Extract metadata (tokens, cost, latency)
5. **Trace Logged** → OpikService.logLLMCall()
6. **Trace Completed** → OpikService.completeTrace()

### Configuration Management

- Settings stored in encrypted database via SettingsService
- Environment variables as fallback
- Runtime configuration updates
- Connection validation and testing

## Security Considerations

- API keys encrypted in local database
- No sensitive data sent to Opik by default
- Optional self-hosted deployment supported
- Graceful degradation when Opik unavailable
- User consent required for external data transmission

## Troubleshooting

### Common Issues

1. **"Opik service not available"**
   - Ensure OpikService is initialized in service manager
   - Check console for initialization errors

2. **"Connection test failed"**
   - Verify API key is correct
   - Check endpoint URL
   - Ensure internet connectivity

3. **"No traces appearing"**
   - Confirm Opik is enabled in settings
   - Check that AI features are being used
   - Verify project name matches Opik dashboard

### Debug Logging

Enable verbose logging:
```typescript
// In settings
await window.api.systemSaveSettings({
  verboseLogging: true
});
```

Check logs for Opik-related messages:
- Service initialization
- Trace creation/completion
- API call success/failure

## Future Roadmap

### Phase 6: Production Monitoring (Q2 2024)
- Real-time performance dashboards
- Cost optimization recommendations
- Quality degradation alerts
- A/B testing for AI prompts

### Phase 7: Advanced Evaluation (Q3 2024)
- Custom evaluation datasets
- Automated quality benchmarks
- Regression testing for AI features
- Performance comparison across models

### Phase 8: AI Optimization (Q4 2024)
- Prompt optimization based on Opik data
- Model selection automation
- Cost/quality trade-off analysis
- Continuous improvement pipeline

## Support and Resources

- **Opik Documentation**: [comet.com/docs/opik](https://www.comet.com/docs/opik)
- **Opik GitHub**: [github.com/comet-ml/opik](https://github.com/comet-ml/opik)
- **PersonalFlow Issues**: Create GitHub issue with `opik` label
- **Community**: Join Opik Discord for support

---

**Last Updated**: January 2025
**Version**: 2.0.0
**Status**: Phase 4 Complete - Full LLM Observability Implemented 