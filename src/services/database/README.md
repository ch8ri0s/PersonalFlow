# Database Service Module

This module provides the core database infrastructure for PersonalFlow CRM, built on SQLite with better-sqlite3. It handles database connections, schema management, migrations, transactions, and provides a comprehensive data access layer.

## Architecture Overview

The database module follows a layered architecture with clear separation between connection management, schema definition, migration handling, and data access patterns. It provides both low-level database access and higher-level service abstractions.

### Directory Structure
```
database/
├── index.ts                        # Main DatabaseService entry point and connection management
├── schema.ts                       # Complete database schema definitions
├── migrations/                     # Database migration files
│   ├── 001_initial_schema.ts       # Initial database structure
│   ├── 002_add_contact_methods.ts  # Contact methods extension
│   ├── 003_knowledge_graph.ts      # Knowledge graph tables
│   ├── 004_gmail_integration.ts    # Gmail service tables
│   └── [timestamp]_[description].ts # Additional migrations
├── fixtures/                       # Test data and sample data
│   ├── development.ts              # Development environment data
│   └── test.ts                     # Test environment data
└── README.md                       # This documentation
```

## Core Components

### DatabaseService (index.ts)
**Purpose**: Main database service providing connection management and core operations
- **Key Features**:
  - **Singleton Pattern**: Single database connection per application instance
  - **Connection Pooling**: Efficient connection management
  - **Transaction Support**: ACID transaction handling
  - **Query Builder**: Type-safe query construction
  - **Error Handling**: Comprehensive error handling with recovery
  - **Performance Monitoring**: Query performance tracking and optimization
- **Key Methods**:
  - `getInstance()` - Get singleton database instance
  - `initialize()` - Initialize database and run migrations
  - `isConnected()` - Check connection status
  - `prepare(sql)` - Prepare SQL statements for optimal performance
  - `transaction(callback)` - Execute operations in transaction
  - `backup(destination)` - Create database backups
  - `close()` - Close database connection

### Schema Definition (schema.ts)
**Purpose**: Comprehensive database schema definition and table structures
- **Core Tables**:
  - **Users & Organizations**: User management and multi-tenancy
  - **Contacts**: Primary contact storage with extended fields
  - **Contact Methods**: Email, phone, address, social media contacts
  - **Companies**: Organization and company information
  - **Interactions**: Contact interaction history and tracking
  - **Tags**: Flexible tagging system for contacts and companies
  - **Settings**: Application and user-specific settings
  - **Knowledge Graph**: Entities, relationships, and observations
  - **Gmail Integration**: OAuth tokens, sync status, and email data
  - **LinkedIn Integration**: Profile data and scraping status
  - **Analytics**: Usage tracking and performance metrics

### Migration System (migrations/)
**Purpose**: Database versioning and schema evolution management
- **Migration Features**:
  - **Version Control**: Sequential migration versioning
  - **Forward/Backward**: Up and down migration support
  - **Atomic Operations**: All-or-nothing migration execution
  - **Rollback Support**: Safe rollback to previous versions
  - **Data Migration**: Support for data transformation during schema changes
- **Migration Structure**:
  ```typescript
  export async function up(db: Database): Promise<void> {
    // Forward migration logic
  }
  
  export async function down(db: Database): Promise<void> {
    // Rollback migration logic
  }
  ```

## Database Schema Overview

### Core Entity Tables

#### Users and Organizations
```sql
-- Multi-tenant user management
users (id, email, name, role, organization_id, created_at, updated_at)
organizations (id, name, domain, settings, created_at, updated_at)
```

#### Contact Management
```sql
-- Primary contact storage
contacts (
  id, first_name, last_name, email, phone, company, job_title,
  notes, website, linkedin_url, twitter_url, custom_fields,
  user_id, organization_id, created_at, updated_at, last_contacted
)

-- Contact methods (emails, phones, addresses)
contact_methods (
  id, contact_id, method_type, subtype, value, is_primary,
  metadata, created_at, updated_at
)

-- Contact tagging system
contact_tags (contact_id, tag, created_at)
contact_interactions (
  id, contact_id, interaction_type, subject, content, direction,
  external_id, metadata, created_at
)
```

#### Company and Organization Data
```sql
companies (
  id, name, domain, industry, size, location, website,
  description, linkedin_url, metadata, created_at, updated_at
)

company_contacts (company_id, contact_id, role, is_primary, created_at)
```

### Knowledge Graph Tables
```sql
-- Semantic knowledge representation
entities (
  id, type, name, properties, metadata, confidence,
  created_at, updated_at
)

observations (
  id, entity_id, category, type, value, confidence,
  source, metadata, created_at, updated_at
)

entity_relations (
  id, source_entity_id, target_entity_id, relation_type,
  strength, properties, created_at, updated_at
)

-- Entity linking to existing data
contact_entities (contact_id, entity_id, is_primary, created_at)
company_entities (company_id, entity_id, is_primary, created_at)
```

### Integration Tables

#### Gmail Integration
```sql
gmail_oauth_tokens (
  user_id, access_token, refresh_token, expires_at,
  scope, created_at, updated_at
)

gmail_sync_status (
  user_id, last_sync_time, sync_status, error_message,
  messages_processed, contacts_found, updated_at
)

gmail_contacts (
  id, gmail_id, email, name, frequency, last_contact,
  metadata, contact_id, created_at, updated_at
)
```

#### LinkedIn Integration
```sql
linkedin_profiles (
  id, profile_url, name, headline, company, location,
  connections, profile_data, contact_id, scraped_at
)

linkedin_scraping_queue (
  id, profile_url, priority, status, attempts,
  error_message, created_at, processed_at
)
```

### System Tables
```sql
-- Application settings and configuration
settings (key, value, user_id, created_at, updated_at)

-- Migration tracking
migrations (version, name, executed_at)

-- Analytics and monitoring
analytics_events (
  id, event_type, properties, user_id, session_id,
  created_at
)
```

## Data Access Patterns

### Service Result Pattern
All database operations return a consistent result structure:
```typescript
interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
  code?: number;
}
```

### Transaction Management
```typescript
// Automatic transaction handling
const result = await db.transaction(async (trx) => {
  const contact = await trx.prepare('INSERT INTO contacts...').run(data);
  await trx.prepare('INSERT INTO contact_methods...').run(methodData);
  return contact;
});
```

### Prepared Statements
```typescript
// Efficient prepared statements
const stmt = db.prepare('SELECT * FROM contacts WHERE email = ?');
const contact = stmt.get(email);
```

## Performance Optimization

### Indexing Strategy
```sql
-- Optimized indexes for common queries
CREATE INDEX idx_contacts_email ON contacts(email);
CREATE INDEX idx_contacts_company ON contacts(company);
CREATE INDEX idx_contacts_created_at ON contacts(created_at);
CREATE INDEX idx_contact_methods_contact_id ON contact_methods(contact_id);
CREATE INDEX idx_contact_methods_type ON contact_methods(method_type);
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_observations_entity_id ON observations(entity_id);
```

### Query Optimization
- **Prepared Statements**: All queries use prepared statements for performance
- **Index Usage**: Strategic indexing for common query patterns
- **Query Planning**: EXPLAIN QUERY PLAN analysis for optimization
- **Pagination**: Efficient LIMIT/OFFSET for large result sets
- **Batch Operations**: Bulk inserts and updates for better performance

### Connection Management
- **Singleton Pattern**: Single connection instance prevents connection overhead
- **WAL Mode**: Write-Ahead Logging for better concurrent performance
- **Pragmas**: Optimized SQLite settings for performance
- **Memory Management**: Efficient memory usage with proper cleanup

## Security and Encryption

### Data Protection
- **Encryption at Rest**: AES-256 database encryption using SQLCipher integration
- **PII Handling**: Automatic sanitization of personally identifiable information
- **Access Control**: User-based access control and data isolation
- **Audit Trail**: Comprehensive logging of data access and modifications

### Secure Practices
```typescript
// Automatic PII sanitization in logs
const sanitizedData = sanitizeForLog(contactData);
logger.info('Contact created', sanitizedData);

// Secure credential storage
const encryptedToken = await encrypt(oauthToken, userKey);
```

## Migration Management

### Running Migrations
```typescript
// Automatic migration on startup
await DatabaseService.getInstance().initialize();

// Manual migration control
const migrator = new DatabaseMigrator(db);
await migrator.runPendingMigrations();
await migrator.rollback(targetVersion);
```

### Creating New Migrations
```bash
# Generate new migration file
npm run migration:create add_new_feature
```

### Migration Best Practices
1. **Atomic Operations**: Each migration should be atomic and reversible
2. **Data Preservation**: Always preserve existing data during schema changes
3. **Testing**: Test migrations thoroughly on copies of production data
4. **Rollback Planning**: Always provide down migration for rollback capability
5. **Performance**: Consider performance impact of large data migrations

## Development and Testing

### Test Database
```typescript
// Separate test database for testing
const testDb = new DatabaseService(':memory:');
await testDb.initialize();
```

### Database Fixtures
```typescript
// Load test data for development
import { loadDevelopmentFixtures } from './fixtures/development';
await loadDevelopmentFixtures(db);
```

### Database Utilities
```typescript
// Database health check
const healthCheck = await db.healthCheck();

// Database backup
await db.backup('/path/to/backup.db');

// Database statistics
const stats = await db.getStatistics();
```

## Configuration

### Database Configuration
```typescript
const config = {
  filename: 'personalflow.db',
  encryption: {
    enabled: true,
    algorithm: 'AES-256'
  },
  performance: {
    walMode: true,
    cacheSize: 10000,
    synchronous: 'NORMAL'
  },
  backup: {
    enabled: true,
    interval: '24h',
    retention: '30d'
  }
};
```

### Environment-Specific Settings
- **Development**: In-memory database option for rapid testing
- **Production**: Encrypted file-based database with backup
- **Testing**: Isolated test databases with fixtures

## Monitoring and Maintenance

### Performance Monitoring
- **Query Performance**: Track slow queries and optimization opportunities
- **Connection Health**: Monitor connection status and recovery
- **Resource Usage**: Track memory and disk usage
- **Error Rates**: Monitor database errors and recovery patterns

### Maintenance Tasks
```typescript
// Regular maintenance operations
await db.vacuum();           // Rebuild database and reclaim space
await db.analyze();          // Update query planner statistics
await db.checkIntegrity();   // Verify database integrity
```

### Backup and Recovery
```typescript
// Automated backup system
const backup = new DatabaseBackup(db);
await backup.createBackup();
await backup.restoreFromBackup(backupPath);
```

## Error Handling and Recovery

### Error Categories
1. **Connection Errors**: Database connectivity issues
2. **Constraint Violations**: Foreign key, unique constraint violations
3. **Data Integrity**: Data corruption or integrity check failures
4. **Transaction Errors**: Transaction rollback and recovery
5. **Migration Errors**: Schema migration failures

### Recovery Strategies
```typescript
// Automatic recovery mechanisms
try {
  await db.operation();
} catch (error) {
  if (error.code === 'SQLITE_BUSY') {
    await retryWithBackoff(operation);
  } else if (error.code === 'SQLITE_CORRUPT') {
    await db.recover();
  }
}
```

## Future Enhancements

### Planned Features
1. **Distributed Database**: Support for database clustering
2. **Real-time Sync**: Real-time synchronization between instances
3. **Advanced Analytics**: Built-in analytics and reporting
4. **Data Lake Integration**: Connection to external data lakes
5. **Machine Learning**: ML model storage and versioning

### Scalability Considerations
- **Sharding**: Database sharding for large datasets
- **Read Replicas**: Read-only replicas for query distribution
- **Caching Layer**: Redis integration for high-performance caching
- **Connection Pooling**: Advanced connection pooling for high concurrency

## Best Practices

### Development Guidelines
1. **Use Transactions**: Always use transactions for multi-operation workflows
2. **Prepared Statements**: Use prepared statements for all queries
3. **Error Handling**: Implement comprehensive error handling with recovery
4. **Data Validation**: Validate all data before database operations
5. **Performance Testing**: Test performance with realistic data volumes

### Security Guidelines
1. **Encrypt Sensitive Data**: Use encryption for PII and credentials
2. **Sanitize Logs**: Never log sensitive information
3. **Access Control**: Implement proper access control and authorization
4. **Regular Backups**: Maintain regular, tested backups
5. **Security Audits**: Regular security audits and vulnerability assessments

This database module provides a robust, scalable foundation for PersonalFlow CRM's data management needs while maintaining flexibility for future enhancements and integrations.