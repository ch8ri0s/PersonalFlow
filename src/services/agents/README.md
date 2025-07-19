# Agents Service Module

This module contains intelligent agents that handle complex, multi-step workflows and data processing tasks within PersonalFlow CRM. Agents are designed to operate autonomously and handle specialized business logic that requires coordination between multiple services.

## Architecture Overview

Agents follow a pattern-based architecture where each agent specializes in a specific domain or workflow. They act as orchestrators that coordinate between different services to accomplish complex tasks.

### Directory Structure
```
agents/
├── AgentManager.js                 # Central agent coordination and lifecycle management
├── ContactImportAgent.js           # Contact data import and processing workflows
├── LinkedInEnrichmentAgent.js      # LinkedIn profile enrichment automation
├── OrganizationAgent.js            # Organization data management and analysis
└── README.md                       # This documentation
```

## Agent Descriptions

### AgentManager.js
**Purpose**: Central orchestration and management of all agents
- **Key Responsibilities**:
  - Agent lifecycle management (start, stop, pause, resume)
  - Task scheduling and queue management
  - Inter-agent communication coordination
  - Resource allocation and monitoring
  - Error handling and recovery
- **Integration**: Works with SettingsService and AIService for configuration and intelligence
- **Usage**: Primary entry point for all agent operations

### ContactImportAgent.js (~565 lines)
**Purpose**: Automated contact data import and processing from various file formats
- **Key Features**:
  - **Multi-format Support**: CSV and VCF (vCard) file processing
  - **Data Validation**: Comprehensive contact data validation and sanitization
  - **Duplicate Detection**: Intelligent duplicate contact identification
  - **Batch Processing**: Efficient handling of large contact datasets
  - **Error Recovery**: Robust error handling with detailed reporting
- **Key Methods**:
  - `importFromFile(filePath, fileType, options)` - Main import orchestration
  - `processCSVFile(filePath, options)` - CSV-specific processing
  - `processVCFFile(filePath, options)` - VCF/vCard processing
  - `validateAndSaveContacts(contacts)` - Validation and database operations
  - `generateImportReport(results)` - Comprehensive import reporting
- **Integration**: Uses ContactService, DatabaseService, and validation utilities
- **File Support**: 
  - CSV files with customizable field mapping
  - VCF/vCard files with full specification compliance

### LinkedInEnrichmentAgent.js
**Purpose**: Automated LinkedIn profile data enrichment for contacts
- **Key Features**:
  - Automated LinkedIn profile discovery and matching
  - Contact data enrichment with professional information
  - Batch processing of contact enrichment requests
  - Rate limiting and API compliance
- **Integration**: Works with LinkedInScraperService and ContactService
- **Workflow**: Contact matching → Profile discovery → Data extraction → Contact updating

### OrganizationAgent.js
**Purpose**: Organization and company data management automation
- **Key Features**:
  - Company information discovery and validation
  - Organization hierarchy mapping
  - Contact-to-company relationship management
  - Industry and market data enrichment
- **Integration**: Uses OrganizationService and external data sources
- **Workflow**: Company detection → Data enrichment → Relationship mapping

## Agent Design Patterns

### Workflow Orchestration
Agents follow a standardized workflow pattern:
1. **Input Validation**: Validate and sanitize input parameters
2. **Resource Preparation**: Allocate necessary services and resources
3. **Task Execution**: Execute the main workflow with error handling
4. **Progress Reporting**: Provide real-time progress updates
5. **Result Compilation**: Generate comprehensive results and reports
6. **Cleanup**: Release resources and perform cleanup operations

### Error Handling
All agents implement robust error handling:
- **Graceful Degradation**: Continue processing when possible
- **Detailed Logging**: Comprehensive error logging with context
- **Recovery Mechanisms**: Automatic retry logic for transient failures
- **User Feedback**: Clear error messages and recovery suggestions

### State Management
Agents maintain workflow state for:
- **Progress Tracking**: Real-time progress monitoring
- **Pause/Resume**: Ability to pause and resume long-running operations
- **Checkpointing**: Save intermediate results for recovery
- **Cancellation**: Clean cancellation of running operations

## Integration Points

### Service Dependencies
- **DatabaseService**: Direct database operations and transactions
- **ContactService**: Contact CRUD operations and validation
- **SettingsService**: Configuration and user preferences
- **AIService**: AI-powered data processing and analysis
- **Validation Utilities**: Data validation and sanitization

### IPC Communication
Agents communicate with the renderer process through:
- **Progress Events**: Real-time progress updates
- **Result Events**: Completion notifications with results
- **Error Events**: Error notifications and recovery options
- **Control Events**: Start, stop, pause, resume commands

## Usage Examples

### Contact Import Workflow
```javascript
const agent = new ContactImportAgent();
const result = await agent.importFromFile('/path/to/contacts.csv', 'csv', {
  mapping: { firstName: 'first_name', lastName: 'last_name' },
  validateEmails: true,
  detectDuplicates: true,
  batchSize: 100
});
```

### LinkedIn Enrichment Workflow
```javascript
const agent = new LinkedInEnrichmentAgent();
const result = await agent.enrichContacts(contactIds, {
  includeProfilePicture: true,
  updateJobTitle: true,
  rateLimitDelay: 1000
});
```

## Configuration

### Agent Settings
Agents are configured through SettingsService:
```javascript
{
  agents: {
    maxConcurrentOperations: 3,
    defaultBatchSize: 50,
    enableProgressReporting: true,
    retryAttempts: 3,
    retryDelay: 1000
  }
}
```

### Performance Tuning
- **Batch Sizes**: Configurable batch sizes for different operations
- **Concurrency**: Control concurrent operation limits
- **Rate Limiting**: Built-in rate limiting for external services
- **Memory Management**: Efficient memory usage for large datasets

## Development Guidelines

### Creating New Agents
1. **Extend Base Pattern**: Follow the established workflow patterns
2. **Implement Standard Interface**: Consistent method signatures and error handling
3. **Add Progress Reporting**: Real-time progress updates for long operations
4. **Include Comprehensive Logging**: Detailed logging with sanitized data
5. **Write Unit Tests**: Comprehensive test coverage for all workflows

### Testing Strategies
- **Unit Tests**: Test individual agent methods and workflows
- **Integration Tests**: Test agent interactions with services
- **Performance Tests**: Validate performance with large datasets
- **Error Scenarios**: Test error handling and recovery mechanisms

## Monitoring and Debugging

### Logging
All agents use structured logging:
- **Operation Context**: Clear context for all log entries
- **PII Sanitization**: Automatic sanitization of sensitive data
- **Performance Metrics**: Timing and resource usage tracking
- **Error Details**: Comprehensive error information with stack traces

### Performance Monitoring
- **Execution Times**: Track operation duration and performance
- **Resource Usage**: Monitor memory and CPU usage
- **Success Rates**: Track success/failure rates for operations
- **Queue Metrics**: Monitor task queue sizes and processing rates

## Future Enhancements

### Planned Features
1. **AI-Powered Agents**: Enhanced agents using local AI models
2. **Workflow Composer**: Visual workflow composition for complex agents
3. **External Integration**: Agents for external service integration
4. **Scheduled Operations**: Cron-like scheduling for automated tasks
5. **Multi-tenant Support**: Agent isolation for multiple organizations

### Extensibility
The agent architecture is designed for easy extension:
- **Plugin System**: Support for third-party agent plugins
- **Custom Workflows**: User-defined workflow composition
- **External APIs**: Integration with external automation services
- **Webhook Support**: Event-driven agent triggering