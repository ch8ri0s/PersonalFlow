# ContactRelationService Extraction Plan (Next Sprint)

## Context

This document outlines the plan to extract relationship management logic from `ContactWorkflowService.ts` into a dedicated `ContactRelationService.ts` following the SOLID principle of Single Responsibility.

**Current State**: ContactWorkflowService.ts is 1,634 lines (exceeds 500 line recommendation)
**Goal**: Reduce file to ~800 lines by extracting ~800 lines of relationship logic

## References

- Primary analysis: `/CONTACTWORKFLOWSERVICE_DECOMPOSITION_ANALYSIS.md`
- Company fix implementation: `/docs/05-implementation/contact-workflow-company-creation.md`
- Service architecture: `/docs/04-specification/01-service-architecture.md`

## Extraction Strategy: Option 1 (Recommended)

Extract relationship management into dedicated service following existing patterns from:

- `EntityMergeService.ts`
- `BulkImportService.ts`
- `WorkflowExecutionService.ts`

## Files to Create

### 1. ContactRelationService.ts (~500 lines)

**Location**: `src/services/kg/workflows/ContactRelationService.ts`

**Methods to Extract** (from ContactWorkflowService.ts):

```typescript
// Core relationship creation (lines 405-820, ~415 lines)
- createContactRelations(contact: Entity, userId?: string): Promise<Relation[]>

// Company relationship methods (lines 826-982, ~157 lines)
- createCompanyRelation(contact, companyData, userId): Promise<Relation | null>
- findOrCreateCompany(companyName, industry, userId): Promise<Entity | null>
- createWorksAtRelation(contact, company, jobTitle, startDate, userId): Promise<Relation | null>

// Entity creation helpers (lines 1291-1396, ~106 lines)
- createEmailEntity(emailData, userId): Promise<Entity>
- createPhoneEntity(phoneData, userId): Promise<Entity>
- createVideoAccountEntity(videoData, userId): Promise<Entity>

// Relationship helpers (lines 1401-1608, ~208 lines)
- createContactRelation(fromId, toId, type, properties, userId): Promise<Relation>
- removeContactRelation(fromId, toId, type): Promise<void>
- isEntityOrphaned(entityId): Promise<boolean>
- updateContactRelationProperties(fromId, toId, type, properties): Promise<Relation>

// Utility methods (lines 1613-1630, ~18 lines)
- generateTagColor(tagName): string
```

**Total Lines to Extract**: ~904 lines
**Net Result**: ContactWorkflowService reduces from 1,634 to ~730 lines

## Implementation Plan

### Phase 1: Create ContactRelationService (4 hours)

1. **Create new service file**

   ```bash
   touch src/services/kg/workflows/ContactRelationService.ts
   ```

2. **Set up service structure**

   ```typescript
   export class ContactRelationService extends BaseService {
     constructor(
       db: DatabaseService,
       private entityService: EntityService,
       private relationshipService: RelationshipService,
       private searchService: SearchService
     ) {
       super('ContactRelationService', db);
     }
   }
   ```

3. **Copy methods** from ContactWorkflowService:
   - Start with helper methods (bottom-up approach)
   - Then copy createContactRelations()
   - Then copy company-specific methods
   - Maintain all TypeScript types and interfaces

4. **Add JSDoc documentation** for all public methods

### Phase 2: Update ContactWorkflowService (2 hours)

1. **Add ContactRelationService dependency**

   ```typescript
   constructor(
     db: DatabaseService,
     entityService: any,
     relationshipService: any,
     searchService: any,
     validationService: ValidationService,
     transactionManager: TransactionManager,
     private contactRelationService: ContactRelationService, // NEW
     opikService?: OpikService
   ) {
     // ...
   }
   ```

2. **Replace direct calls** with service calls:

   ```typescript
   // OLD:
   const relations = await this.createContactRelations(result.contact, user_id);

   // NEW:
   const relations = await this.contactRelationService.createContactRelations(
     result.contact,
     user_id
   );
   ```

3. **Remove extracted methods** from ContactWorkflowService

### Phase 3: Update Service Initialization (1 hour)

1. **Update handler registration** (`src/electron/handlers/registerHandlers.ts`):

   ```typescript
   const contactRelationService = new ContactRelationService(
     dbService,
     entityService,
     relationshipService,
     searchService
   );

   const contactWorkflowService = new ContactWorkflowService(
     dbService,
     entityService,
     relationshipService,
     searchService,
     validationService,
     transactionManager,
     contactRelationService, // Pass in as dependency
     opikService
   );
   ```

2. **Update exports** in `src/services/kg/workflows/index.ts`:
   ```typescript
   export { ContactRelationService } from './ContactRelationService';
   ```

### Phase 4: Testing (4 hours)

1. **Create unit tests** (`tests/unit/services/kg/workflows/ContactRelationService.test.ts`):
   - Test email relationship creation
   - Test phone relationship creation
   - Test company relationship creation with priority logic
   - Test video account relationships
   - Test tag relationships
   - Test orphan detection
   - Test relation property updates

2. **Update existing tests**:
   - `tests/unit/services/kg/workflows/ContactWorkflowService.test.ts`
   - `tests/integration/ContactWorkflowService.company-creation.test.ts`
   - `tests/integration/ContactModal.company-surgical-fix-validation.test.ts`

3. **Run full test suite**:
   ```bash
   npm test -- ContactWorkflowService
   npm test -- ContactRelationService
   npm run test:integration
   ```

### Phase 5: Documentation (1 hour)

1. **Update CLAUDE.md**:
   - Add ContactRelationService to workflow services section
   - Document relationship patterns
   - Update architecture diagrams

2. **Update service architecture docs**:
   - `/docs/04-specification/01-service-architecture.md`
   - Add ContactRelationService description
   - Update service interaction diagrams

3. **Create migration guide** (for other developers):
   - Document why extraction was done
   - Show before/after examples
   - Highlight breaking changes (if any)

## Estimated Effort

| Phase                                  | Time    | Complexity    |
| -------------------------------------- | ------- | ------------- |
| Phase 1: Create ContactRelationService | 4h      | Medium        |
| Phase 2: Update ContactWorkflowService | 2h      | Low           |
| Phase 3: Update Service Initialization | 1h      | Low           |
| Phase 4: Testing                       | 4h      | Medium        |
| Phase 5: Documentation                 | 1h      | Low           |
| **Total**                              | **12h** | **~1.5 days** |

## Benefits

### Code Quality

- ✅ ContactWorkflowService reduced to recommended size (~730 lines)
- ✅ Single Responsibility: Each service has one clear purpose
- ✅ Better testability: Smaller, focused services are easier to test
- ✅ Improved maintainability: Changes to one workflow type don't affect others

### Architecture

- ✅ Follows SOLID principles
- ✅ Consistent with other workflow services (EntityMergeService, BulkImportService)
- ✅ Clear service boundaries
- ✅ Easier dependency injection

### Developer Experience

- ✅ Faster file navigation
- ✅ Easier code reviews (smaller diffs)
- ✅ Clearer ownership of functionality
- ✅ Better IDE performance

## Risks and Mitigation

### Risk 1: Breaking Existing Tests

**Mitigation**: Run full test suite after each phase. Update tests incrementally.

### Risk 2: Complex Dependencies

**Mitigation**: Use dependency injection pattern already established. Keep constructor simple.

### Risk 3: Integration Issues

**Mitigation**: Test with real Electron app after extraction. Use manual testing checklist.

## Success Criteria

- [ ] ContactWorkflowService.ts is < 800 lines
- [ ] ContactRelationService.ts is < 600 lines
- [ ] All existing tests pass (26/26 integration tests)
- [ ] No regression in functionality
- [ ] TypeScript compilation passes
- [ ] ESLint passes with --max-warnings=0
- [ ] Documentation updated
- [ ] Code review approved

## Manual Testing Checklist

After extraction, verify:

- [ ] Create contact with email (single)
- [ ] Create contact with multiple emails
- [ ] Create contact with phone (single)
- [ ] Create contact with multiple phones
- [ ] Create contact with company_id (user selected)
- [ ] Create contact with company name (search + create)
- [ ] Create contact with tags
- [ ] Create contact with video accounts
- [ ] Update contact (add/remove emails)
- [ ] Update contact (add/remove phones)
- [ ] Update contact (add/remove video accounts)
- [ ] Update company name (change work relationship)
- [ ] Company deduplication with 0.9 threshold works
- [ ] Orphaned entities are cleaned up

## Future Enhancements (Out of Scope)

These are NOT part of this extraction but could be future improvements:

- Extract email/phone/video helpers into separate utility class
- Create RelationshipConfig for all threshold values
- Add caching for frequently accessed relationships
- Implement batch relationship creation
- Add relationship validation middleware

## References

- SOLID Principles: https://en.wikipedia.org/wiki/SOLID
- Service Pattern: https://martinfowler.com/eaaCatalog/serviceLayer.html
- PersonalFLOW Architecture: `/docs/02-epics/00-overview.md`

---

**Status**: Planned for next sprint
**Owner**: TBD
**Priority**: P2 (Technical Debt)
**Estimated Start**: After company workflow deployment to production
