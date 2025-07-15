# PersonalFlow CRM Architecture Documentation

This directory contains architectural documentation for PersonalFlow CRM, providing guidance for developers and maintainers.

## Documents

### [Service Initialization and Management](./service-initialization-and-management.md)
Comprehensive guide for implementing, debugging, and managing services in PersonalFlow CRM. Created after challenging Gmail service debugging to prevent similar issues.

**Key Topics:**
- Service architecture fundamentals
- Implementation checklists and patterns
- Common initialization pitfalls and solutions
- Debugging strategies and logging best practices
- Handler registration architecture
- Complete troubleshooting guide

**When to Use:**
- Implementing new services
- Debugging service initialization issues
- Understanding service dependencies
- Handler registration problems
- Runtime service failures

## Architecture Principles

PersonalFlow CRM follows these core architectural principles:

### 1. Service-Oriented Architecture
- Clear separation between main process, renderer, and business logic
- Services follow hierarchical initialization with dependency injection
- Graceful degradation for optional services

### 2. Type Safety
- Strict TypeScript typing throughout
- Consistent error handling with `ServiceResult<T>` interface
- Comprehensive type definitions in `src/types/`

### 3. IPC Communication
- Structured IPC pattern with type-safe handlers
- Domain-organized handlers (contact, organization, AI, etc.)
- Error handling at IPC boundaries

### 4. Database Management
- SQLite with better-sqlite3 and AES-256 encryption
- Migration-based schema evolution
- Connection pooling and error recovery

### 5. Security
- Context isolation with secure preload script
- Keychain integration for credentials
- Input validation and sanitization

## Contributing

When adding new architectural documentation:

1. Follow the existing format and structure
2. Include practical examples and code snippets
3. Document both what to do and what not to do
4. Reference real issues and solutions when possible
5. Update this README with new document descriptions

## Related Documentation

- [CLAUDE.md](../../CLAUDE.md) - Development setup and commands
- [Database Schema](../DATABASE_SCHEMA.md) - Database structure and relationships
- [Security Action Plan](../SECURITY_ACTION_PLAN.md) - Security considerations