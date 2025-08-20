# Contact Creation Monitoring Setup

This document describes how to integrate and use the enhanced monitoring system for LLM-powered contact creation operations.

## Overview

The Contact Creation Monitoring System provides comprehensive observability for:
- **Duplicate Detection**: LLM-based contact deduplication with confidence scoring
- **Company Extraction**: Smart company matching and creation using AI
- **LinkedIn Enrichment**: Post-creation contact enhancement
- **Orchestration Metrics**: End-to-end operation tracking

The system leverages both **Opik** for LLM-specific tracing and custom monitoring for business metrics.

## Integration Steps

### 1. Service Manager Integration

Add the monitoring service to your service manager (`src/electron/serviceManager.ts`):

```typescript
import { ContactCreationMonitoringService } from '../services/monitoring/ContactCreationMonitoringService';

// In your service initialization:
const monitoringService = new ContactCreationMonitoringService(
  opikService,
  performanceMonitoringService,
  analyticsService
);

await monitoringService.initialize();

// Pass monitoring service to other services
const contactDeduplicationService = new ContactDeduplicationService(
  promptManager,
  aiService,
  contactService,
  monitoringService // Add monitoring
);

const companyLLMExtractionService = new CompanyLLMExtractionService(
  aiService,
  companyService,
  monitoringService // Add monitoring
);
```

### 2. Handler Registration

Register monitoring handlers (`src/electron/handlers/index.ts`):

```typescript
import { registerContactCreationMonitoringHandlers } from './contactCreationMonitoringHandlers';

// Register handlers
registerContactCreationMonitoringHandlers(ipcMain, services);
```

### 3. Update Contact Handlers

Modify contact handlers to use monitoring (`src/electron/handlers/contactHandlers.ts`):

```typescript
// In pre-create middleware
const data = await ContactCreateOrchestrator.runPreCreate(
  originalData, 
  services,
  monitoringService // Pass monitoring service
);

// In post-create middleware
await ContactCreateOrchestrator.runPostCreate(
  result.data, 
  services,
  monitoringService // Pass monitoring service
);
```

### 4. Frontend Integration

Add monitoring dashboard to your UI:

```typescript
// In your routes or navigation
import ContactCreationMonitoringDashboard from '../components/ContactCreationMonitoringDashboard';

// Add route
<Route path="/monitoring/contact-creation" component={ContactCreationMonitoringDashboard} />
```

## Configuration

### Monitoring Thresholds

Configure alerting thresholds:

```typescript
const monitoringConfig = {
  enabled: true,
  latencyThresholds: {
    duplicateDetection: { warning: 2000, critical: 5000 }, // milliseconds
    companyExtraction: { warning: 1500, critical: 3000 },
    linkedinEnrichment: { warning: 10000, critical: 20000 },
    overall: { warning: 15000, critical: 30000 }
  },
  confidenceThresholds: {
    duplicateDetection: { warning: 70, critical: 50 }, // percentage
    companyExtraction: { warning: 85, critical: 70 }
  },
  costThresholds: {
    dailyLimit: 10.0, // $10 per day
    perOperationWarning: 0.50 // $0.50 per operation
  },
  errorRateThresholds: {
    warning: 5, // 5% error rate
    critical: 15 // 15% error rate
  }
};

monitoringService.updateConfig(monitoringConfig);
```

### Opik Integration

Ensure Opik is configured for LLM tracing:

```bash
# Environment variables
export OPIK_API_KEY="your-api-key"
export OPIK_URL_OVERRIDE="https://www.comet.com/opik/api"
export OPIK_PROJECT_NAME="PersonalFlow-CRM"
export OPIK_WORKSPACE="default"
```

## Monitoring Features

### Real-time Metrics

The system tracks:
- **Operation Counts**: Total operations per type
- **Success Rates**: Percentage of successful operations  
- **Latency**: Average response times
- **Confidence Scores**: AI model confidence levels
- **Cache Performance**: Hit rates for cached results
- **Cost Tracking**: LLM API costs per operation
- **Fallback Usage**: When systems fall back to non-AI methods

### Alerting System

Automatic alerts for:
- **High Latency**: Operations exceeding time thresholds
- **Low Confidence**: AI predictions below confidence thresholds
- **Cost Overruns**: Operations or daily spending above limits
- **Error Rates**: High failure rates across operations
- **LLM Failures**: Specific AI service failures

### Dashboard Views

The monitoring dashboard provides:
- **Overview Cards**: Key metrics at a glance
- **Operation Breakdown**: Detailed stats per operation type
- **Recent Alerts**: Latest system alerts with severity levels
- **Cost Analysis**: Spending breakdown and trends

## Usage Examples

### Manual Monitoring Calls

```typescript
// Start monitoring an operation
const operationId = await monitoringService.startOperation('duplicate_detection', {
  feature: 'contact-deduplication',
  contactId: 'contact-123',
  userId: 'user-456'
});

// Complete the operation
await monitoringService.completeOperation(
  operationId,
  true, // success
  { confidence: 85, duplicatesFound: 2 }, // result
  undefined, // no error
  { 
    latencyMs: 1200,
    llmProvider: 'mistral',
    llmModel: 'mistral-7b',
    cost: 0.0023,
    cacheHit: false
  }
);
```

### Retrieving Statistics

```typescript
// Get 5-minute window stats
const stats = monitoringService.getAggregatedStats();

// Get operation-specific metrics
const dedupMetrics = monitoringService.getMetricsForOperation('duplicate_detection', 300000);

// Get recent alerts
const alerts = monitoringService.getRecentAlerts();
```

## Benefits

### For Operations Teams
- **Real-time visibility** into AI system performance
- **Proactive alerting** for performance degradation
- **Cost monitoring** and budget management
- **Error tracking** and debugging assistance

### For Development Teams  
- **Performance optimization** data for AI operations
- **Confidence monitoring** for model accuracy
- **Integration health** across service boundaries
- **Debugging context** with detailed traces

### For Business Stakeholders
- **ROI tracking** for AI investments
- **Quality metrics** for contact creation processes
- **Operational efficiency** measurements
- **Cost/benefit analysis** data

## Troubleshooting

### Common Issues

1. **No Monitoring Data**
   - Verify monitoring service is initialized
   - Check that services are passing monitoring instance
   - Confirm IPC handlers are registered

2. **Missing Opik Traces**
   - Verify Opik configuration and API key
   - Check network connectivity to Opik endpoint
   - Ensure Opik service is enabled in settings

3. **High Alert Volume**
   - Review and adjust threshold configurations
   - Check for underlying system performance issues
   - Consider filtering alerts by severity

### Debug Commands

```typescript
// Check monitoring service status
const config = monitoringService.getConfig();
console.log('Monitoring enabled:', config.enabled);

// Export monitoring data
const data = await monitoringService.exportData();
console.log('Recent metrics:', data);
```

## Next Steps

1. **Configure Alerts**: Set up appropriate thresholds for your environment
2. **Dashboard Integration**: Add monitoring dashboard to your admin panel
3. **Historical Analysis**: Set up data retention and historical reporting
4. **Team Training**: Educate team on interpreting monitoring data
5. **Automation**: Consider automated responses to common alert conditions