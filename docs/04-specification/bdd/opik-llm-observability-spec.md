# Opik Integration - LLM Observability for Local Models

## Feature Overview

### Business Value
- **Purpose**: Implement comprehensive observability for local LLM operations to track performance, optimize prompts, and ensure quality of AI-powered features
- **User Problem**: Without visibility into LLM performance, teams cannot optimize prompts, debug issues, or ensure consistent quality in contact deduplication and enhancement features
- **Business Impact**:
  - Improve LLM accuracy by 40% through iterative prompt refinement
  - Reduce false positive duplicates by 60% with performance tracking
  - Decrease LLM response time by 50% through optimization
  - Enable data-driven prompt engineering with version control

### Feature Description
The Opik integration provides end-to-end observability for PersonalFlow's local LLM operations, including contact deduplication, CSV field mapping, and contact/company enhancement. It tracks every LLM interaction with detailed metrics on latency, accuracy, and prompt effectiveness. The system includes version control for prompts, human-in-the-loop feedback mechanisms, and comprehensive debugging capabilities—all while running entirely on local infrastructure to maintain data privacy.

Opik enables the team to continuously improve LLM performance through A/B testing, performance monitoring, and user feedback loops. The integration captures detailed traces of each LLM operation, allowing developers to replay scenarios, identify edge cases, and optimize prompts based on real-world usage.

## Acceptance Criteria

### Functional Requirements
1. Track all LLM operations for deduplication, field mapping, and enhancement
2. Measure response latency for every LLM call with percentile breakdowns
3. Implement prompt version control with Git-like functionality
4. Capture human feedback on LLM suggestions (thumbs up/down, corrections)
5. Store complete prompt/response pairs for debugging
6. Enable A/B testing of different prompt versions
7. Provide replay functionality for failed or edge cases
8. Generate performance reports and trend analysis
9. Alert on performance degradation or error spikes
10. Support multiple local LLM models (Llama, Mistral, etc.)

### Non-Functional Requirements
1. Add <50ms overhead to LLM operations
2. Store 90 days of detailed traces
3. Handle 1000+ LLM calls per minute
4. Provide real-time dashboard updates
5. Export data for external analysis
6. Run entirely on-premises with no external dependencies
7. Integrate seamlessly with existing PersonalFlow architecture

## User Personas

### Primary User: AI Engineer (Marcus)
- **Goal**: Optimize LLM prompts for accuracy and performance
- **Pain Point**: No visibility into why certain deduplications fail
- **Usage Pattern**: Daily monitoring, weekly prompt optimization sessions
- **Success Metric**: 90% accuracy in contact deduplication

### Secondary User: Product Manager (Lisa)
- **Goal**: Understand AI feature adoption and effectiveness
- **Pain Point**: Cannot measure business impact of AI features
- **Usage Pattern**: Weekly dashboard reviews, monthly reporting
- **Success Metric**: Clear ROI metrics for AI investments

### Tertiary User: Support Engineer (Ahmed)
- **Goal**: Debug customer-reported AI issues quickly
- **Pain Point**: Cannot reproduce LLM-related problems
- **Usage Pattern**: On-demand debugging when issues arise
- **Success Metric**: Resolve AI issues in <30 minutes

## Feature: Opik LLM Observability

### Background
```gherkin
Background:
  Given PersonalFlow is running with local LLM models
  And Opik is installed and configured
  And the user has appropriate permissions
  And LLM operations are instrumented with Opik
```

### Initial Setup and Configuration

#### Scenario: Configure Opik for local deployment
```gherkin
Scenario: Set up Opik for on-premises use
  Given I am in the PersonalFlow admin settings
  When I navigate to "AI & Analytics > Opik Configuration"
  Then I see the setup wizard:
    """
    Opik LLM Observability Setup
    
    Step 1: Connection Settings
    ☐ Local Deployment (Recommended)
    ☐ Self-hosted Server
    
    Local LLM Models Detected:
    ✓ Llama 2 7B (default)
    ✓ Mistral 7B
    ✓ CodeLlama 13B
    """
  When I select "Local Deployment"
  And configure:
    | Setting | Value |
    | Data Directory | /var/lib/personalflow/opik |
    | Retention Period | 90 days |
    | Max Storage | 100GB |
    | Auto-cleanup | Enabled |
  Then Opik initializes with local storage
  And I see "Opik configured successfully"
```

#### Scenario: Instrument LLM operations
```gherkin
Scenario: Enable tracing for all LLM features
  Given Opik is configured
  When I access "LLM Features Configuration"
  Then I see instrumentation options:
    | Feature | Status | Trace Level |
    | Contact Deduplication | ☑ Enabled | Full |
    | CSV Field Mapping | ☑ Enabled | Full |
    | Contact Enhancement | ☑ Enabled | Full |
    | Company Enhancement | ☑ Enabled | Full |
  And trace level options:
    | Level | Description |
    | Basic | Prompts, responses, latency |
    | Full | + token counts, embeddings |
    | Debug | + internal model states |
  When I save configuration
  Then all LLM calls are automatically traced
```

### Prompt Version Control

#### Scenario: Create a new prompt version
```gherkin
Scenario: Version control for deduplication prompt
  Given I am in the Opik dashboard
  When I navigate to "Prompts > Contact Deduplication"
  Then I see current prompt version:
    """
    Version: v1.3.2
    Author: marcus@team.com
    Modified: 2 days ago
    Performance: 87% accuracy
    
    Current Prompt:
    Analyze these contacts for potential duplicates...
    [Full prompt text]
    """
  When I click "Create New Version"
  Then I see the prompt editor with:
    | Feature | Description |
    | Syntax Highlighting | For prompt variables |
    | Live Preview | With sample data |
    | Diff View | Changes from previous |
    | Test Runner | Validate with examples |
  When I modify the prompt and add:
    """
    Consider these additional factors:
    - Middle name variations
    - Company name changes due to mergers
    """
  And I click "Save as v1.4.0"
  Then I must provide:
    | Field | Value |
    | Version Notes | Added middle name and merger handling |
    | Breaking Change | No |
    | Migration Guide | N/A |
```

#### Scenario: A/B test prompt versions
```gherkin
Scenario: Run split test between prompts
  Given I have two prompt versions for deduplication
  When I click "Start A/B Test"
  Then I configure the test:
    """
    A/B Test Configuration
    
    Version A: v1.3.2 (current)
    Version B: v1.4.0 (challenger)
    
    Traffic Split: [50%] / [50%]
    
    Success Metrics:
    ☑ Accuracy (primary)
    ☑ Latency
    ☑ User feedback score
    
    Duration: ○ Time-based (7 days)
             ● Sample-based (1000 operations)
    
    [Start Test]
    """
  When the test runs
  Then I see real-time results:
    | Metric | Version A | Version B | Statistical Significance |
    | Accuracy | 87% | 91% | 95% confident |
    | Avg Latency | 245ms | 238ms | Not significant |
    | User Satisfaction | 4.2/5 | 4.5/5 | 92% confident |
```

### Performance Monitoring

#### Scenario: Monitor LLM response latency
```gherkin
Scenario: Track latency metrics in real-time
  Given LLM operations are running
  When I open the Performance Dashboard
  Then I see latency breakdown:
    """
    LLM Response Times (Last 24h)
    
    Contact Deduplication:
    P50: 187ms  P95: 456ms  P99: 892ms
    
    CSV Field Mapping:
    P50: 234ms  P95: 567ms  P99: 1,234ms
    
    Enhancement Operations:
    P50: 345ms  P95: 789ms  P99: 1,567ms
    
    [Latency distribution graph]
    [Time series chart]
    """
  And I can filter by:
    | Filter | Options |
    | Time Range | 1h, 24h, 7d, 30d, Custom |
    | Operation Type | Dedup, Mapping, Enhancement |
    | Model | Llama 2, Mistral, All |
    | Status | Success, Failed, Timeout |
  When I click on a latency spike
  Then I see contributing factors:
    """
    Latency Spike Analysis
    Time: 14:32:15
    Duration: 2,341ms (5x normal)
    
    Factors:
    - Input size: 3.2x average
    - Model load: 87% CPU
    - Concurrent requests: 45
    
    [View Trace Details]
    """
```

#### Scenario: Set up performance alerts
```gherkin
Scenario: Configure latency and error alerts
  Given I am in Opik settings
  When I click "Configure Alerts"
  Then I can set thresholds:
    | Alert Type | Condition | Threshold | Action |
    | Latency P95 | Exceeds | 1000ms | Email team |
    | Error Rate | Above | 5% | Slack alert |
    | Success Rate | Below | 85% | Page on-call |
    | Token Usage | Exceeds | 10k/minute | Log warning |
  When I save alert configuration
  And latency P95 exceeds 1000ms
  Then alert triggers with context:
    """
    ⚠️ LLM Performance Alert
    
    Latency P95 exceeded threshold
    Current: 1,234ms (Threshold: 1000ms)
    
    Affected Operations:
    - Contact Enhancement: 1,456ms
    - Field Mapping: 1,123ms
    
    Recent Changes:
    - New prompt version deployed 2h ago
    - Model switched to Mistral 7B
    
    [View Dashboard] [Snooze 1h] [Investigate]
    """
```

### Human-in-the-Loop Feedback

#### Scenario: Collect feedback on deduplication results
```gherkin
Scenario: User provides feedback on duplicate detection
  Given a deduplication operation completed
  And suggested "John Smith" and "J. Smith" as duplicates
  When the user reviews in the UI
  Then they see feedback options:
    """
    AI Suggestion: These appear to be duplicates (89% confidence)
    
    Was this correct?
    [👍 Yes] [👎 No] [🤔 Partially]
    
    ○ Add comment (optional)
    """
  When user clicks "👎 No" and adds comment:
    "Different people - one is Jr., other is Sr."
  Then feedback is sent to Opik with:
    | Field | Value |
    | Operation ID | dedup_12345 |
    | Feedback | Negative |
    | Comment | Different people - one is Jr., other is Sr. |
    | Context | Full prompt and response |
  And this appears in Opik dashboard:
    """
    Recent Feedback:
    ❌ False positive: John Smith ≠ J. Smith
    Comment: "Different people - one is Jr., other is Sr."
    
    Similar Cases Found: 23
    [Review All] [Update Prompt] [Create Test Case]
    """
```

#### Scenario: Analyze feedback patterns
```gherkin
Scenario: Identify systematic issues from feedback
  Given 500+ feedback entries collected
  When I open "Feedback Analysis"
  Then I see pattern detection:
    """
    Feedback Insights (Last 30 days)
    
    Top Issues:
    1. Jr/Sr/III suffix confusion (45 cases)
       Impact: 12% false positives
       Suggested fix: Add name suffix handling
    
    2. Merged company names (23 cases)
       Impact: 8% missed duplicates
       Example: "IBM" vs "IBM RedHat"
    
    3. International name formats (19 cases)
       Impact: 6% accuracy drop
       Example: "Wang Wei" vs "Wei Wang"
    
    [Generate Prompt Improvements] [Export Cases]
    """
  When I click "Generate Prompt Improvements"
  Then Opik suggests prompt modifications:
    """
    Recommended Prompt Updates:
    
    1. Add to deduplication rules:
    "Consider name suffixes (Jr, Sr, III) as distinguishing factors"
    
    2. Add to company matching:
    "Account for recent mergers and acquisitions"
    
    3. Add to name comparison:
    "Handle Asian name order variations"
    
    [Preview Changes] [Apply to New Version]
    """
```

### Debugging and Replay

#### Scenario: Debug a failed LLM operation
```gherkin
Scenario: Investigate field mapping failure
  Given a CSV import failed on field mapping
  When I search traces for the error
  Then I find the operation:
    """
    Operation: csv_field_mapping_78901
    Status: ❌ Failed
    Error: "Unable to map 'Account Executive' field"
    Time: 2025-01-27 10:34:22
    Duration: 3,456ms
    
    Input Fields:
    - Account Executive
    - Deal Size
    - Close Date
    - Renewal Date
    """
  When I click "View Full Trace"
  Then I see detailed execution:
    """
    Trace Timeline:
    
    1. Prompt Construction (12ms)
       [View Prompt]
    
    2. Model Inference (3,420ms) ⚠️
       Token count: 4,521
       Model: Llama 2 7B
       Temperature: 0.3
    
    3. Response Parsing (24ms)
       Error: KeyError 'Account Executive'
       [View Stack Trace]
    
    [Replay] [Edit & Retry] [Report Issue]
    """
  When I click "Edit & Retry"
  Then I can modify the prompt and test:
    """
    Original: Map CSV fields to CRM fields...
    
    Modified: Map CSV fields to CRM fields.
    Note: 'Account Executive' should map to 'assignedTo' field...
    
    [Test with Original Input] [Test with Sample Data]
    """
```

#### Scenario: Replay edge cases
```gherkin
Scenario: Build regression test from failures
  Given I identified problematic cases
  When I select multiple failed traces
  Then I can create a test suite:
    """
    Create Test Suite
    
    Selected Cases: 8
    - Complex company mergers (3)
    - International names (2)  
    - Special characters (2)
    - Edge case duplicates (1)
    
    Test Suite Name: [Edge Case Validations]
    
    ☑ Run automatically on prompt changes
    ☑ Include in CI/CD pipeline
    ☐ Alert on regression
    
    [Create Test Suite]
    """
  When saved as a test suite
  Then it appears in prompt version testing:
    """
    Prompt Version: v1.4.1-draft
    
    Test Results:
    ✅ Standard Test Suite: 98% pass
    ❌ Edge Case Validations: 75% pass
       - Complex mergers: 2/3 pass
       - International names: 1/2 pass
       
    [View Failed Cases] [Debug]
    """
```

### Analytics and Reporting

#### Scenario: Generate LLM performance report
```gherkin
Scenario: Create monthly performance summary
  Given a month of LLM operations data
  When I click "Generate Report"
  Then I configure report parameters:
    """
    LLM Performance Report
    
    Period: January 2025
    
    Include:
    ☑ Executive Summary
    ☑ Performance Metrics
    ☑ Accuracy Trends
    ☑ Cost Analysis
    ☑ Prompt Changelog
    ☑ Improvement Recommendations
    
    Format: ○ PDF ● Dashboard ○ CSV
    
    [Generate Report]
    """
  When report generates
  Then I see comprehensive analytics:
    """
    PersonalFlow LLM Performance - January 2025
    
    Executive Summary:
    - 145,234 LLM operations (+23% MoM)
    - 91.3% overall accuracy (+4.2%)
    - 234ms average latency (-18%)
    - $0 cloud costs (100% local)
    
    Top Achievements:
    ✅ Deduplication accuracy improved to 93%
    ✅ Field mapping success rate at 89%
    ✅ 45% reduction in false positives
    
    Key Issues Resolved:
    - Name suffix handling (v1.4.0)
    - Company merger detection (v1.4.1)
    
    [View Full Report] [Share] [Export]
    """
```

#### Scenario: Track prompt optimization impact
```gherkin
Scenario: Measure improvement over time
  Given multiple prompt versions deployed
  When I view "Optimization Timeline"
  Then I see version impact:
    """
    Prompt Evolution Impact
    
    v1.0.0 (Baseline)
    ├─ v1.1.0: +5% accuracy (email patterns)
    ├─ v1.2.0: -12ms latency (optimization)
    ├─ v1.3.0: +8% accuracy (phone formats)
    └─ v1.4.0: +4% accuracy (name suffixes)
    
    Cumulative Improvement:
    - Accuracy: 78% → 93% (+15%)
    - Latency: 456ms → 234ms (-49%)
    - User Satisfaction: 3.2 → 4.5 (+40%)
    
    [Detailed Metrics] [Export Data]
    """
```

### Model Management

#### Scenario: Compare different local models
```gherkin
Scenario: Evaluate model performance
  Given multiple models available
  When I access "Model Comparison"
  Then I see performance matrix:
    """
    Model Performance Comparison
    
    | Model | Accuracy | Latency (P50) | Memory | Best For |
    |-------|----------|---------------|---------|----------|
    | Llama 2 7B | 91% | 234ms | 8GB | General use |
    | Mistral 7B | 93% | 189ms | 7GB | Speed + accuracy |
    | CodeLlama 13B | 89% | 456ms | 16GB | Technical fields |
    | Phi-2 | 86% | 123ms | 3GB | Edge deployment |
    
    Recommendation: Use Mistral 7B for production
    
    [Run Benchmark] [Switch Model] [Details]
    """
  When I click "Switch Model" to Mistral
  Then I see migration checklist:
    """
    Model Migration Checklist
    
    ☐ Backup current prompts
    ☐ Run regression tests
    ☐ Verify memory availability
    ☐ Update temperature settings
    ☐ Test on sample data
    
    [Proceed with Migration]
    """
```

## Technical Implementation Notes

### Architecture
```typescript
// Opik instrumentation wrapper
class OpikLLMTracer {
  private client: OpikClient;
  
  async traceOperation<T>(
    operation: string,
    prompt: string,
    metadata: OperationMetadata,
    llmCall: () => Promise<T>
  ): Promise<TracedResult<T>> {
    const traceId = generateTraceId();
    const startTime = Date.now();
    
    try {
      // Pre-execution logging
      await this.client.logPrompt({
        traceId,
        operation,
        prompt,
        metadata,
        timestamp: startTime
      });
      
      // Execute LLM call
      const result = await llmCall();
      
      // Post-execution logging
      const duration = Date.now() - startTime;
      await this.client.logResponse({
        traceId,
        result,
        duration,
        success: true
      });
      
      return { result, traceId, duration };
    } catch (error) {
      await this.client.logError({
        traceId,
        error,
        duration: Date.now() - startTime
      });
      throw error;
    }
  }
}

// Prompt version control
interface PromptVersion {
  id: string;
  version: string;
  content: string;
  author: string;
  timestamp: Date;
  parentVersion?: string;
  changelog: string;
  performance?: {
    accuracy: number;
    avgLatency: number;
    sampleSize: number;
  };
}

// Human feedback integration
interface FeedbackCollector {
  async collectFeedback(
    operationId: string,
    feedback: 'positive' | 'negative' | 'mixed',
    comment?: string,
    correction?: any
  ): Promise<void> {
    await this.opikClient.logFeedback({
      operationId,
      feedback,
      comment,
      correction,
      timestamp: Date.now(),
      userId: getCurrentUser().id
    });
    
    // Trigger analysis if pattern detected
    await this.checkFeedbackPatterns(operationId);
  }
}
```

### Local Model Integration
```typescript
// Local LLM configuration
const LOCAL_MODEL_CONFIG = {
  models: {
    'llama2-7b': {
      path: '/models/llama-2-7b-chat.gguf',
      contextLength: 4096,
      format: 'gguf',
      quantization: 'Q4_K_M'
    },
    'mistral-7b': {
      path: '/models/mistral-7b-instruct.gguf',
      contextLength: 8192,
      format: 'gguf',
      quantization: 'Q4_K_M'
    }
  },
  inference: {
    maxTokens: 512,
    temperature: 0.3,
    topP: 0.9,
    repeatPenalty: 1.1
  }
};

// Trace data schema
interface LLMTrace {
  id: string;
  operation: 'deduplication' | 'field_mapping' | 'enhancement';
  model: string;
  prompt: {
    template: string;
    variables: Record<string, any>;
    rendered: string;
  };
  response: {
    text: string;
    metadata?: Record<string, any>;
  };
  metrics: {
    latency: number;
    tokenCount: {
      prompt: number;
      completion: number;
    };
    memoryUsage: number;
    cpuUsage: number;
  };
  feedback?: {
    score: number;
    comment?: string;
    correction?: any;
  };
}
```

### Performance Optimization
```typescript
// Latency tracking with percentiles
class LatencyTracker {
  private measurements: number[] = [];
  private percentiles = [50, 75, 90, 95, 99];
  
  record(duration: number): void {
    this.measurements.push(duration);
    if (this.measurements.length > 10000) {
      this.measurements = this.measurements.slice(-10000);
    }
  }
  
  getPercentiles(): Record<string, number> {
    const sorted = [...this.measurements].sort((a, b) => a - b);
    return this.percentiles.reduce((acc, p) => {
      const index = Math.ceil((p / 100) * sorted.length) - 1;
      acc[`p${p}`] = sorted[index] || 0;
      return acc;
    }, {});
  }
}

// A/B test framework
class PromptABTest {
  async routeRequest(operation: string): Promise<PromptVersion> {
    const test = await this.getActiveTest(operation);
    if (!test) return this.getDefaultPrompt(operation);
    
    const random = Math.random();
    if (random < test.splitRatio) {
      return test.versionA;
    } else {
      return test.versionB;
    }
  }
  
  async recordResult(
    testId: string,
    version: 'A' | 'B',
    success: boolean,
    latency: number
  ): Promise<void> {
    await this.opik.logTestResult({
      testId,
      version,
      success,
      latency,
      timestamp: Date.now()
    });
  }
}
```

## Testing Strategy

### Unit Tests
```typescript
describe('Opik Instrumentation', () => {
  it('should trace LLM operations without overhead');
  it('should handle trace failures gracefully');
  it('should collect accurate latency metrics');
  it('should version prompts correctly');
  it('should route A/B tests properly');
});

describe('Feedback Collection', () => {
  it('should store user feedback');
  it('should detect feedback patterns');
  it('should generate prompt improvements');
  it('should link feedback to traces');
});
```

### Integration Tests
```typescript
describe('LLM Tracing Flow', () => {
  it('should trace complete deduplication operation');
  it('should capture errors with context');
  it('should replay failed operations');
  it('should measure model performance');
  it('should handle concurrent operations');
});
```

### Performance Tests
```typescript
describe('Opik Performance', () => {
  it('should add <50ms overhead to LLM calls');
  it('should handle 1000+ concurrent traces');
  it('should efficiently store 90 days of data');
  it('should generate reports in <5 seconds');
});
```

## Monitoring and Analytics

### Key Metrics
1. **LLM Performance**
   - Accuracy by operation type
   - Latency percentiles (P50, P95, P99)
   - Error rates and types
   - Token usage efficiency

2. **Prompt Effectiveness**
   - Version performance comparison
   - A/B test results
   - Feedback sentiment
   - Regression detection

3. **System Health**
   - Trace ingestion rate
   - Storage utilization
   - Query performance
   - Model resource usage

### Success Indicators
- 90%+ accuracy in deduplication
- <300ms P95 latency
- 95%+ positive user feedback
- 50% reduction in prompt iterations
- Zero data leaving premises

## Security Considerations

### Data Privacy
- All data stored locally
- No external API calls
- Encrypted trace storage
- PII masking in logs
- Role-based access control
- Audit trail for all actions

### Compliance
- GDPR compliant design
- 90-day data retention
- Right to deletion support
- No cloud dependencies
- On-premises deployment only

## Future Enhancements

### Phase 2 (Q2 2025)
1. **Advanced Analytics**
   - ML-based pattern detection
   - Automated prompt optimization
   - Anomaly detection
   - Cost optimization recommendations

2. **Enhanced Debugging**
   - Time-travel debugging
   - Trace comparison tools
   - Performance profiling
   - Memory analysis

### Phase 3 (Q3 2025)
1. **Prompt Management**
   - Prompt marketplace
   - Team collaboration
   - Automated testing
   - Performance guarantees

2. **Model Optimization**
   - Fine-tuning workflows
   - Quantization experiments
   - Multi-model ensembles
   - Edge deployment

## Glossary

- **Trace**: Complete record of an LLM operation
- **Prompt Version**: Specific iteration of a prompt template
- **P95 Latency**: 95% of requests complete faster than this
- **A/B Test**: Comparing two prompt versions
- **Local LLM**: Language model running on-premises
- **Feedback Loop**: User corrections improving prompts
- **Regression**: Performance degradation in new version
- **Token**: Basic unit of text for LLM processing

---

*Last Updated: January 2025*  
*Version: 1.0.0*  
*Status: Ready for Implementation*

## Change Log
- v1.0.0 (Jan 2025) - Initial specification created
