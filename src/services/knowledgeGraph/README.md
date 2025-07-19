# Knowledge Graph Service Module

This module provides a comprehensive knowledge graph system for PersonalFlow CRM, refactored from the original 1,790-line KnowledgeGraphService.ts mega-file into focused, maintainable modules following the Single Responsibility Principle.

## Architecture Overview

The Knowledge Graph module has been decomposed into specialized sub-modules:

### Directory Structure
```
knowledgeGraph/
├── core/                               # Core CRUD operations
│   ├── EntityService.ts                # Entity management (~400 lines)
│   ├── ObservationService.ts           # Observation management (~350 lines)
│   └── RelationshipService.ts          # Relationship management (~420 lines)
├── analysis/                           # Graph analysis and insights
│   ├── NetworkAnalysisService.ts       # Network topology analysis (~380 lines)
│   └── AnalyticsService.ts             # Statistical analysis and reporting (~450 lines)
├── integration/                        # External data integration
│   └── ContactIntegrationService.ts    # Contact-to-entity integration (~300 lines)
├── utils/                             # Utilities and validation
│   └── KnowledgeGraphValidator.ts      # Schema and data validation (~350 lines)
├── types.ts                           # Shared type definitions (~200 lines)
├── index.ts                           # Main orchestrator service (~300 lines)
└── README.md                          # This documentation
```

## Completed Modules

### Core Services (core/)

#### `EntityService.ts` (~400 lines)
**Purpose**: Core entity CRUD operations and management
- **Key Methods**:
  - `createEntity()` - Create new entities with validation
  - `getEntity()` - Retrieve entities by ID with caching
  - `updateEntity()` - Update entity properties and metadata
  - `deleteEntity()` - Delete entities and cleanup relations
  - `searchEntities()` - Advanced entity querying with filters
  - `getEntityByContactId()` - Link entities to contacts
  - `getEntityCountByType()` - Statistics by entity type
- **Features**:
  - Entity lifecycle management
  - Validation and constraint checking
  - In-memory caching with TTL
  - Comprehensive logging and error handling
  - Support for custom properties and metadata

#### `ObservationService.ts` (~350 lines)
**Purpose**: Observation (facts, attributes, events) management
- **Key Methods**:
  - `addObservation()` - Create observations with confidence scoring
  - `getObservations()` - Query observations with filtering
  - `updateObservation()` - Update observation data and confidence
  - `deleteObservation()` - Remove observations
  - `getObservationSummary()` - Statistical summaries by entity
  - `batchCreateObservations()` - Bulk observation creation
- **Features**:
  - Categorized observation system (personal, professional, contact_info, etc.)
  - Confidence scoring and source tracking
  - Batch operations for performance
  - Comprehensive validation
  - Entity existence verification

#### `RelationshipService.ts` (~420 lines)
**Purpose**: Entity relationship management and interaction tracking
- **Key Methods**:
  - `createRelation()` - Create typed relationships with strength
  - `getRelations()` - Query relationships with filters
  - `updateRelation()` - Update relationship strength and properties
  - `deleteRelation()` - Remove relationships
  - `getEntityRelations()` - Get all relations for an entity
  - `createInteractionRelation()` - Track interactions between entities
  - `getRelationshipStrength()` - Calculate connection strength
- **Features**:
  - Bidirectional relationship support
  - Strength-based relationships (0.0 - 1.0)
  - Circular relationship detection
  - Interaction tracking and strength accumulation
  - Type-specific relationship validation

### Analysis Services (analysis/)

#### `NetworkAnalysisService.ts` (~380 lines)
**Purpose**: Graph analysis and network discovery
- **Key Methods**:
  - `getEntityNetwork()` - Build network graphs for visualization
  - `findRelationshipPath()` - Find paths between entities
  - `calculateCentrality()` - Compute centrality measures (degree, betweenness, closeness)
  - `getEntityClusters()` - Community detection and clustering
  - `getNetworkStatistics()` - Network health and topology metrics
- **Features**:
  - Configurable network depth traversal
  - Multiple centrality algorithms
  - Shortest path algorithms (BFS-based)
  - Community detection using connection strength
  - Network density and component analysis
  - Performance optimization for large graphs

#### `AnalyticsService.ts` (~450 lines)
**Purpose**: Statistical analysis and reporting
- **Key Methods**:
  - `getEntityStats()` - Comprehensive entity statistics
  - `getObservationSummary()` - Entity-specific observation analytics
  - `getContactInsights()` - AI-powered contact intelligence
  - `validateGraphConsistency()` - Data integrity checks
  - `getServiceHealth()` - System health monitoring
  - `generateAnalyticsReport()` - Comprehensive reporting
  - `getDataQualityMetrics()` - Data quality assessment
- **Features**:
  - Statistical caching with TTL
  - Data quality scoring
  - Growth metrics and trend analysis
  - Automated consistency checking
  - Performance monitoring
  - Comprehensive error tracking

### Integration Services (integration/)

#### `ContactIntegrationService.ts` (~300 lines)
**Purpose**: Integration between existing contact data and knowledge graph entities
- **Key Methods**:
  - `linkContactToEntity()` - Create contact-entity links
  - `createPersonFromContact()` - Generate person entities from contacts
  - `syncContactToEntity()` - Bidirectional data synchronization
  - `getEntityByContactId()` - Retrieve linked entities
  - `getContactEntityLinks()` - Manage multiple links per contact
- **Features**:
  - Primary/secondary entity linking
  - Automatic observation generation from contact data
  - Bidirectional synchronization
  - Data validation and consistency checking
  - Migration and bulk operations support

### Utility Services (utils/)

#### `KnowledgeGraphValidator.ts` (~350 lines)
**Purpose**: Schema validation and data integrity
- **Key Methods**:
  - `verifySchema()` - Database schema validation
  - `validateEntity()` - Entity structure validation
  - `validateObservation()` - Observation data validation
  - `validateRelationship()` - Relationship constraint checking
  - `checkDataConsistency()` - Graph-wide integrity checks
- **Features**:
  - Comprehensive schema verification
  - Data structure validation
  - Orphaned record detection
  - Circular relationship prevention
  - Data quality recommendations
  - Performance issue identification

### Configuration and Types (types.ts)

#### Comprehensive Type System (~200 lines)
- **Service Configurations**: Separate configs for each sub-service
- **Internal Types**: Query results, network graphs, analytics data
- **Error Types**: Custom error classes with context
- **Validation Types**: Result types with errors, warnings, suggestions
- **Integration Types**: Migration and batch operation results

## Design Principles

### Single Responsibility Principle
Each service has a clear, focused purpose:
- **EntityService**: Only handles entity CRUD operations
- **ObservationService**: Only manages observations and facts
- **RelationshipService**: Only handles entity relationships
- **NetworkAnalysisService**: Only performs graph analysis
- **AnalyticsService**: Only generates statistics and reports
- **ContactIntegrationService**: Only handles contact integration
- **KnowledgeGraphValidator**: Only validates data and schema

### Dependency Injection
Services receive dependencies through constructors:
- Database service for data access
- Configuration objects for customization
- Clear dependency relationships
- Easy testing with mocks

### Error Handling
Consistent error handling patterns:
- `ServiceResult<T>` interface for all operations
- Comprehensive logging with sanitized data
- Graceful degradation for non-critical operations
- Custom error types with context

### Performance Optimization
- Entity caching with TTL
- Batch operations for bulk data
- Configurable query limits
- Optimized network traversal algorithms
- Analytics caching for expensive operations

## Usage Examples

### Basic Entity Operations
```typescript
import KnowledgeGraphService from './knowledgeGraph';

const kgService = new KnowledgeGraphService(databaseService);
await kgService.initialize();

// Create person entity
const personResult = await kgService.createEntity({
  type: 'person',
  name: 'John Doe',
  properties: {
    firstName: 'John',
    lastName: 'Doe',
    email: 'john@example.com'
  }
});

// Add observations
if (personResult.success) {
  await kgService.addObservation({
    entityId: personResult.data.id,
    category: 'professional',
    type: 'title',
    value: 'Software Engineer',
    confidence: 0.9,
    source: 'linkedin'
  });
}
```

### Network Analysis
```typescript
// Get entity network for visualization
const networkResult = await kgService.getEntityNetwork('entity-123', 3);

if (networkResult.success) {
  const { entities, relations, metadata } = networkResult.data;
  console.log(`Network: ${entities.length} entities, ${relations.length} relations`);
  console.log(`Density: ${metadata.density}`);
}

// Find paths between entities
const pathsResult = await kgService.findRelationshipPath('entity-1', 'entity-2', 4);

if (pathsResult.success) {
  pathsResult.data.forEach(path => {
    console.log(`Path length: ${path.length}, strength: ${path.strength}`);
  });
}
```

### Contact Integration
```typescript
// Create person entity from contact
const contactResult = await kgService.createPersonFromContact(contactData);

if (contactResult.success) {
  const { entity, observations } = contactResult.data;
  console.log(`Created entity ${entity.id} with ${observations.length} observations`);
}

// Sync contact changes to entity
const syncResult = await kgService.syncContactToEntity('contact-123');
```

### Analytics and Insights
```typescript
// Get comprehensive analytics
const reportResult = await kgService.generateAnalyticsReport();

if (reportResult.success) {
  const report = reportResult.data;
  console.log('Entity Stats:', report.summary.entityStats);
  console.log('Growth Metrics:', report.summary.growthMetrics);
  console.log('Quality Score:', report.summary.qualityMetrics.qualityScore);
}

// Get contact insights
const insightsResult = await kgService.getContactInsights('contact-123');
```

### Data Validation
```typescript
// Validate graph consistency
const validationResult = await kgService.validateDataConsistency();

if (validationResult.success) {
  const validation = validationResult.data;
  console.log('Is Valid:', validation.isValid);
  console.log('Errors:', validation.errors);
  console.log('Warnings:', validation.warnings);
}
```

## Configuration

### Service Configuration
```typescript
const config = {
  entity: {
    defaultConfidenceScore: 0.8,
    maxBatchSize: 100,
    cacheTimeout: 300000
  },
  observation: {
    defaultConfidenceScore: 0.7,
    maxObservationsPerEntity: 10000,
    batchSize: 50
  },
  relationship: {
    defaultRelationStrength: 1.0,
    bidirectionalByDefault: true,
    strengthDecayRate: 0.1
  },
  networkAnalysis: {
    maxDegrees: 6,
    defaultDepth: 3,
    centralityAlgorithm: 'betweenness'
  },
  analytics: {
    cacheTimeout: 600000,
    maxTopEntities: 100
  }
};

const kgService = new KnowledgeGraphService(db, config);
```

## Testing Strategy

### Unit Testing
Each service can be tested independently:
```typescript
import { EntityService } from './core/EntityService';
import { mockDatabase } from '../__mocks__/DatabaseService';

describe('EntityService', () => {
  let entityService: EntityService;

  beforeEach(() => {
    entityService = new EntityService(mockDatabase, defaultConfig);
  });

  test('should create entity successfully', async () => {
    const result = await entityService.createEntity({
      type: 'person',
      name: 'Test Person'
    });
    
    expect(result.success).toBe(true);
    expect(result.data.name).toBe('Test Person');
  });
});
```

### Integration Testing
Test service interactions:
```typescript
describe('Knowledge Graph Integration', () => {
  test('should create entity and observations together', async () => {
    const entityResult = await kgService.createEntity(entityData);
    expect(entityResult.success).toBe(true);

    const obsResult = await kgService.addObservation({
      entityId: entityResult.data.id,
      ...observationData
    });
    expect(obsResult.success).toBe(true);
  });
});
```

### Performance Testing
```typescript
describe('Performance Tests', () => {
  test('should handle large entity networks efficiently', async () => {
    const startTime = Date.now();
    const result = await kgService.getEntityNetwork('hub-entity', 4);
    const duration = Date.now() - startTime;
    
    expect(result.success).toBe(true);
    expect(duration).toBeLessThan(5000); // 5 second timeout
  });
});
```

## Migration Strategy

### Phase 1: Module Creation ✅ (Completed)
- [x] Create all core services (Entity, Observation, Relationship)
- [x] Create analysis services (NetworkAnalysis, Analytics)
- [x] Create integration services (ContactIntegration)
- [x] Create utility services (Validator)
- [x] Create main orchestrator service
- [x] Set up comprehensive type system

### Phase 2: Integration and Testing (Next)
- [ ] Update original KnowledgeGraphService.ts to use new modular structure
- [ ] Maintain backward compatibility during transition
- [ ] Add comprehensive unit tests for all modules
- [ ] Performance testing and optimization

### Phase 3: Full Migration (Final)
- [ ] Replace original mega-service completely
- [ ] Update all imports throughout the codebase
- [ ] Remove the original mega-file
- [ ] Add missing features (CompanyIntegrationService, PatternDetectionService)

## Performance Considerations

### Memory Management
- Services designed to be stateless where possible
- Entity caching with configurable TTL
- Proper cleanup in shutdown methods
- Efficient batch operations for large datasets

### Database Optimization
- Prepared statements for all queries
- Indexes on frequently queried fields
- Optimized network traversal algorithms
- Configurable query limits and pagination

### Scalability
- Modular architecture supports horizontal scaling
- Independent service scaling based on usage patterns
- Caching strategies for expensive operations
- Background processing for analytics

## Dependencies

### Internal Dependencies
- `../../utils/logger` - Structured logging
- `../DatabaseTransactionMixin` - Transaction support
- Original knowledge graph types from `../../types/knowledgeGraph`

### External Dependencies
- `uuid` for entity/observation ID generation
- SQLite database with JSON support
- Node.js built-in modules

## Future Enhancements

### Planned Features
1. **CompanyIntegrationService**: Complete company-to-entity integration
2. **PatternDetectionService**: Advanced pattern recognition and ML
3. **DataMigrationService**: Import/export and data transformation
4. **MetadataManager**: Enhanced metadata and configuration management
5. **QueryBuilder**: Advanced query construction and optimization

### Performance Optimizations
1. **Graph Database Integration**: Consider Neo4j for complex graph operations
2. **Caching Layer**: Redis integration for distributed caching
3. **Background Processing**: Queue-based analytics and maintenance
4. **ML Integration**: Machine learning for relationship prediction

### API Enhancements
1. **GraphQL Interface**: Rich querying capabilities
2. **Real-time Updates**: WebSocket-based live graph updates
3. **Bulk Operations**: Enhanced batch processing APIs
4. **Export Formats**: Multiple export formats (GraphML, Cypher, etc.)

## Contributing

### Adding New Services
1. Create service file in appropriate directory (core/, analysis/, integration/, utils/)
2. Follow existing patterns for constructor, methods, and error handling
3. Add comprehensive TypeScript types
4. Include thorough logging and analytics
5. Update main orchestrator service
6. Add to module exports

### Code Standards
- Use TypeScript strict mode
- Follow existing error handling patterns
- Include comprehensive JSDoc documentation
- Add unit tests for all public methods
- Sanitize sensitive data in logs
- Follow existing naming conventions

## Backward Compatibility

This modular structure maintains backward compatibility with the original KnowledgeGraphService interface while providing:

1. **Better Maintainability**: Easier to locate and modify specific functionality
2. **Improved Testing**: Each module can be tested independently
3. **Enhanced Performance**: Targeted optimizations for specific operations
4. **Clearer Dependencies**: Explicit service relationships
5. **Scalability**: Services can be scaled independently based on usage
6. **Code Reuse**: Utility functions can be shared across services

The main orchestrator service (`index.ts`) provides the same public API as the original mega-service, ensuring seamless integration with existing code while enabling gradual migration to the new modular architecture.