# Code Generation Quick Reference

## Quick Commands

```bash
# Service
npm run generate service TaskService

# Entity (generates types, schema, transformer)
npm run generate entity Task

# Migration
npm run generate migration add-task-priority

# IPC Handler
npm run generate handler taskHandlers

# Test
npm run generate test src/services/kg/TaskService.ts
```

## Common Patterns

### New Feature Checklist
```bash
# 1. Entity
npm run generate entity Feature

# 2. Service
npm run generate service FeatureService

# 3. Migration
npm run generate migration add-feature-entity

# 4. Handlers
npm run generate handler featureHandlers

# 5. Tests
npm run generate test src/services/kg/FeatureService.ts
```

### Add Database Field
```bash
# 1. Generate migration
npm run generate migration add-entity-field-name

# 2. Update schema in src/schemas/entities/
# 3. Update transformer in src/lib/transformers/
# 4. Run migration: npm run migration:up
```

## Generator Options

| Generator | Command | Output |
|-----------|---------|--------|
| Service | `generate service <Name>` | `src/services/kg/<Name>.ts` |
| Entity | `generate entity <Type>` | Types, Schema, Transformer |
| Migration | `generate migration <desc>` | `src/database/migrations/<timestamp>-<desc>.ts` |
| Handler | `generate handler <name>` | `src/electron/handlers/migrated/<name>.ts` |
| Test | `generate test <path>` | `<path>.test.ts` |

## File Locations

```
src/
├── services/kg/          # Generated services
├── types/entities/       # Generated entity types
├── schemas/entities/     # Generated Zod schemas
├── lib/transformers/     # Generated transformers
├── electron/handlers/    # Generated IPC handlers
└── database/migrations/  # Generated migrations
```

## Naming Conventions

- **Services**: `<Feature>Service` (e.g., TaskService)
- **Entities**: `PascalCase` (e.g., Task, Meeting)
- **Handlers**: `<feature>Handlers` (e.g., taskHandlers)
- **Migrations**: `<action>-<target>` (e.g., add-task-entity)

## Next Steps After Generation

### Service
1. Implement methods
2. Add to DI container
3. Generate handlers
4. Generate tests

### Entity
1. Add to EntityType union
2. Update ValidationService
3. Export transformer
4. Create migration

### Migration
1. Implement up() method
2. Implement down() method
3. Test with `migration:up`
4. Test rollback with `migration:down`

### Handler
1. Implement logic
2. Register in registerHandlers.ts
3. Add validation
4. Test in renderer

### Test
1. Implement test cases
2. Run `npm test`
3. Achieve >90% coverage
4. Add edge cases

## Tips

- Always test generated code before committing
- Run `npm run typecheck` after generation
- Follow PersonalFlow architecture patterns
- Add comprehensive documentation
- Include error handling

## Help

```bash
npm run generate --help
```
