# Schema Migration Report - PersonalFlow CRM

## Executive Summary

The database was migrated from a traditional relational model to a graph-first architecture via migration `20250624000000-refactor-to-graph-schema.ts`. However, significant portions of the codebase still reference the old table structure, creating a mixed state that causes errors.

## Tables Affected by Migration

### 1. **Dropped Tables**
- `people_companies` → migrated to `relations` table with type='employment'
- `companies` → migrated to `entities` table with type='Company'
- `contact_emails` → migrated to `contact_methods` table with method_type='email'
- `contact_phones` → migrated to `contact_methods` table with method_type='phone'
- `contact_meeting_ids` → migrated to `contact_methods` table with method_type='meeting'
- `contact_addresses` → migrated to `contact_methods` table with method_type='address'

### 2. **New Graph Tables**
- `entities` - stores all entities (companies, etc.)
- `relations` - stores relationships between entities
- `contact_methods` - unified table for all contact methods
- `observations` - entity attributes

## Services Still Using Old Schema

### 1. **CompanyService** (`src/services/company/CompanyService.ts`)
- ✅ Partially updated to use `relations` table for employment
- ❌ Still creates companies in both `companies` and `entities` tables (duplication)
- Lines affected: 183, 240, 251, 281, 307, 331, 415, 421

### 2. **CompanyEnhancementService** (`src/services/company/CompanyEnhancementService.ts`)
- ❌ All operations use old `companies` table
- ❌ References `people_companies` for employee queries
- Lines affected: 142, 203, 209, 237, 264, 298, 323, 342, 404

### 3. **CompanyIntelligenceService** (`src/services/company/CompanyIntelligenceService.ts`)
- ❌ All operations use old `companies` table
- ❌ Updates `people_companies` table for merges
- Lines affected: 73, 86, 116-117, 140-141, 162, 174, 178, 477, 484, 493, 499

### 4. **CompanyExtractionService** (`src/services/company/CompanyExtractionService.ts`)
- ❌ All company operations use old `companies` table
- ❌ Creates employment in old `people_companies` table
- ❌ References `contact_emails` for email extraction
- Lines affected: 211, 351, 360, 376, 383, 405, 439, 479, 539, 550, 567

### 5. **CompanyValidationService** (`src/services/company/CompanyValidationService.ts`)
- ❌ All validation uses old `companies` table
- Lines affected: 191, 251, 273, 512, 520

### 6. **CompanyAnalyticsService** (`src/services/company/CompanyAnalyticsService.ts`)
- ❌ All analytics queries use old `companies` table
- Lines affected: 128, 140, 187, 269, 309, 362, 386, 454, 506, 559, 581

### 7. **EntityService** (`src/services/EntityService.ts`)
- ❌ Still references `people_companies` for relationships
- Lines affected: 63, 90, 92

### 8. **Main IPC Handlers** (`src/main/ipc/handlers.ts`)
- ❌ Analytics queries use old `companies` and `people_companies` tables
- Lines affected: 185-186, 189

### 9. **Database Views** (`src/utils/dbSchema.ts`)
- ❌ All views reference old tables:
  - `contact_details` - references `people_companies`, `companies`, `contact_emails`, `contact_phones`
  - `company_summary` - references `companies`, `people_companies`
  - `company_contacts` - references `companies`, `people_companies`, `contact_emails`
  - `activity_timeline` - references `companies`

### 10. **Electron Handlers** (`src/electron/handlers/companyServiceHandlers.ts`)
- ❌ Stats query uses old `people_companies` table
- Line affected: 282

## Critical Issues

1. **Data Duplication**: Companies are being stored in both `companies` and `entities` tables
2. **Inconsistent Queries**: Some parts use new graph structure, others use old relational structure
3. **View Failures**: Database views will fail as they reference dropped tables
4. **Missing Confidence Score**: The `people_companies` table no longer exists but code tries to insert `confidence_score` column

## Recommended Actions

### Option 1: Complete the Migration (Recommended)
1. Update all services to use the new graph structure
2. Remove references to old tables
3. Update database views to use new tables
4. Remove the temporary sync migration

### Option 2: Rollback to Original Schema
1. Restore the original tables
2. Migrate data back from graph structure
3. Remove graph-related code

### Immediate Fixes Needed

1. **CompanyExtractionService**: Update line 211 to use `contact_methods` instead of `contact_emails`
2. **All Company Services**: Update to query `entities` table for companies
3. **Database Views**: Recreate using new table structure
4. **Remove Duplication**: Stop creating companies in both tables

## Migration Status by Component

| Component | Migration Status | Priority |
|-----------|-----------------|----------|
| CompanyService | 30% Complete | HIGH |
| CompanyEnhancementService | 0% Complete | HIGH |
| CompanyIntelligenceService | 0% Complete | HIGH |
| CompanyExtractionService | 0% Complete | CRITICAL |
| CompanyValidationService | 0% Complete | MEDIUM |
| CompanyAnalyticsService | 0% Complete | MEDIUM |
| Database Views | 0% Complete | HIGH |
| EntityService | 0% Complete | LOW |

## Next Steps

1. Decide on migration strategy (complete or rollback)
2. Create a migration plan with proper testing
3. Update all affected services systematically
4. Ensure data consistency throughout the process