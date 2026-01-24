# Feature Specification: Service Layer Refactoring

**Feature Branch**: `011-service-refactor`
**Created**: 2026-01-23
**Status**: Draft
**Input**: User description: "refactor properly IntelligenceService.ts, RelationshipService.ts, and EntityRepository.ts"

## Overview

This refactoring initiative addresses code quality issues in three core service files that currently exceed acceptable complexity thresholds. The goal is to improve maintainability, testability, and adherence to SOLID principles while preserving all existing functionality.

### Current State
- **IntelligenceService.ts**: 1,250 lines (limit: 500), has complexity, max-params, and max-depth violations
- **RelationshipService.ts**: 2,386 lines (limit: 500), has complexity violations
- **EntityRepository.ts**: 762 lines (limit: 500), exceeds line limit
- **CompanyDeduplicationService.ts**: Has cognitive complexity violation (48 vs limit 15) and duplicate branch logic - blocking ESLint (SC-005)
- **RelationRepository.ts**: 533 lines (limit: 500), exceeds line limit - blocking ESLint (SC-005)

### Target State
- All three files comply with ESLint rules (500 line limit, complexity < 15)
- Extracted helper services follow Single Responsibility Principle
- 100% backward compatibility with existing APIs
- All existing tests continue to pass

## User Scenarios & Testing *(mandatory)*

### User Story 0 - Fix All Related Tests First (Priority: P0)

As a developer beginning the refactoring effort, I want all existing tests for the target services to be passing before any code modifications so that I have a reliable baseline to validate changes against.

**Why this priority**: This is a prerequisite for all other work. Without a passing test suite, we cannot verify that refactoring preserves existing behavior. Fixing broken tests first establishes the safety net needed for confident refactoring.

**Independent Test**: Run the test suite for IntelligenceService, RelationshipService, and EntityRepository and verify all tests pass.

**Acceptance Scenarios**:

1. **Given** the test suite for IntelligenceService, **When** running tests before any refactoring begins, **Then** all tests pass (fix any failing tests first)
2. **Given** the test suite for RelationshipService, **When** running tests before any refactoring begins, **Then** all tests pass (fix any failing tests first)
3. **Given** the test suite for EntityRepository, **When** running tests before any refactoring begins, **Then** all tests pass (fix any failing tests first)
4. **Given** any flaky or intermittently failing tests, **When** identified during pre-refactoring validation, **Then** they are fixed or stabilized before proceeding with refactoring

**Implementation Constraint**: NO code modifications to the service files themselves are permitted until all related tests are green. Test fixes may modify test files only.

---

### User Story 1 - Maintain Existing Functionality (Priority: P1)

As a developer working on PersonalFlow, I want the refactored services to behave identically to the original implementation so that no features break during the refactoring process.

**Why this priority**: This is the fundamental requirement - any refactoring that breaks existing functionality is unacceptable. All current behavior must be preserved.

**Independent Test**: Can be fully tested by running the complete existing test suite and verifying all tests pass without modification.

**Acceptance Scenarios**:

1. **Given** the existing test suite for IntelligenceService, **When** running tests after refactoring, **Then** all existing tests pass without modification
2. **Given** the existing test suite for RelationshipService, **When** running tests after refactoring, **Then** all existing tests pass without modification
3. **Given** the existing test suite for EntityRepository, **When** running tests after refactoring, **Then** all existing tests pass without modification
4. **Given** any code that imports these services, **When** the refactored code is deployed, **Then** no import changes are required in consuming code

---

### User Story 2 - Improve Code Maintainability (Priority: P2)

As a developer maintaining PersonalFlow, I want service files to be smaller and focused so that I can understand, modify, and debug them more easily.

**Why this priority**: Improved maintainability directly impacts developer productivity and reduces the risk of introducing bugs during future changes.

**Independent Test**: Can be verified by checking that all files comply with ESLint rules without requiring eslint-disable comments for complexity/line-count rules.

**Acceptance Scenarios**:

1. **Given** the refactored IntelligenceService, **When** running ESLint, **Then** no max-lines, max-lines-per-function, max-params, complexity, max-depth, or cognitive-complexity violations occur
2. **Given** the refactored RelationshipService, **When** running ESLint, **Then** no max-lines, complexity, or cognitive-complexity violations occur
3. **Given** the refactored EntityRepository, **When** running ESLint, **Then** no max-lines violations occur
4. **Given** any extracted helper service, **When** reviewing its responsibilities, **Then** it has a single, well-defined purpose

---

### User Story 3 - Improve Testability (Priority: P3)

As a developer writing tests for PersonalFlow, I want smaller, focused service components so that I can write more targeted unit tests with simpler mocking requirements.

**Why this priority**: Better testability leads to higher test coverage and faster feedback during development.

**Independent Test**: Can be verified by writing new unit tests for extracted helper services that require minimal mocking compared to testing the original monolithic services.

**Acceptance Scenarios**:

1. **Given** an extracted helper service, **When** writing a unit test, **Then** fewer than 3 dependencies need to be mocked
2. **Given** the refactored architecture, **When** testing a specific capability, **Then** only the relevant helper service needs to be tested in isolation
3. **Given** new unit tests for extracted services, **When** running coverage analysis, **Then** test coverage for the refactored code meets or exceeds the original coverage

---

### Edge Cases

- What happens when extracted services have circular dependencies? They must be designed to avoid this through careful interface design and dependency injection.
- How does the system handle partial refactoring? Each file should be refactored independently while maintaining compatibility with the others.
- What happens if an extracted service throws an error? Error handling behavior must match the original implementation exactly.
- What if extracted code is called from multiple entry points? All call sites must continue to work without modification.

## Requirements *(mandatory)*

### Functional Requirements

**IntelligenceService Refactoring:**

- **FR-001**: System MUST extract entity extraction logic into a dedicated EntityExtractionService
- **FR-002**: System MUST extract embedding generation logic into a dedicated EmbeddingService (if not already separate)
- **FR-003**: System MUST extract duplicate detection logic into a dedicated DuplicateDetectionService
- **FR-004**: System MUST reduce the IntelligenceService constructor to 5 or fewer parameters by using a configuration object pattern or dependency container
- **FR-005**: System MUST ensure the main IntelligenceService acts as a facade coordinating the extracted services

**RelationshipService Refactoring:**

- **FR-006**: System MUST extract relationship traversal algorithms into dedicated helper services
- **FR-007**: System MUST extract relationship validation logic into a dedicated RelationshipValidationService
- **FR-008**: System MUST extract complex query building logic into helper functions or a QueryBuilderService
- **FR-009**: System MUST ensure all extracted services follow the existing BaseService pattern where appropriate

**EntityRepository Refactoring:**

- **FR-010**: System MUST extract entity-type-specific operations into dedicated sub-repositories or helper classes
- **FR-011**: System MUST extract common query patterns into reusable helper methods
- **FR-012**: System MUST maintain the IRepository interface contract

**General Requirements:**

- **FR-013**: System MUST maintain 100% backward compatibility with existing public APIs
- **FR-014**: System MUST preserve all existing error handling behavior
- **FR-015**: System MUST maintain existing logging patterns and log levels
- **FR-016**: System MUST NOT require changes to any consuming code outside the refactored files
- **FR-017**: All extracted services MUST be located in the appropriate directory following existing project structure
- **FR-018**: Extracted services MUST be exported from appropriate index files for clean imports

### Key Entities

- **Service**: A class that encapsulates business logic, typically follows BaseService pattern, has defined lifecycle (initialize, shutdown)
- **Repository**: A data access layer class implementing IRepository interface, handles database operations
- **Facade**: A service that coordinates multiple specialized services, presenting a unified interface to consumers
- **Helper Service**: A focused service extracted to handle a specific responsibility, may or may not extend BaseService depending on whether it needs lifecycle management

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-000**: All existing tests for IntelligenceService, RelationshipService, and EntityRepository pass BEFORE any refactoring begins (prerequisite gate)
- **SC-001**: All three target files are under 500 lines after refactoring
- **SC-002**: No eslint-disable comments for complexity-related rules (max-lines, max-lines-per-function, complexity, cognitive-complexity, max-depth, max-params) are required in refactored code
- **SC-003**: All existing tests pass without modification (100% backward compatibility verified)
- **SC-004**: Build process completes successfully with no new errors or warnings
- **SC-005**: Code quality check passes with zero errors
- **SC-006**: Each extracted service has fewer than 5 constructor dependencies
- **SC-007**: Each function in refactored code has complexity score below 15
- **SC-008**: Code review confirms Single Responsibility Principle is followed in extracted services

## Assumptions

- The existing test suite provides adequate coverage to validate backward compatibility
- The project's existing service patterns (BaseService, ServiceResult) should be followed for new services
- Extracted services can be added as new files without architectural approval
- No database schema changes are required
- No changes to IPC handlers or frontend code are required
- The refactoring can be done incrementally, one file at a time

## Out of Scope

- Performance optimization beyond what is necessary for refactoring
- Adding new features or capabilities
- Changing the external API contract of any service
- Refactoring other services not explicitly mentioned
- Modifying the existing test suite (tests should pass as-is)
- Database migrations or schema changes
- Frontend/UI changes
