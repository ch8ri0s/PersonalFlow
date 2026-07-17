# Repositories

- **Every repository class needs a test** — `npm run check:repo-coverage` fails CI without one. Create the test in the same PR as the repository.
- New repositories: extend `BaseRepository`, register in `RepositoryManager.ts`, export from `index.ts`.
- Columns are `snake_case`; soft delete = `is_current` + `valid_to` (never hard-delete entities/relations).
- The db handle is `IDatabaseAccess` — there is no `.get()`; use `.all(...)[0]` for single-row reads. `prepare` already LRU-caches; multi-statement DDL needs `exec`.
- Transaction-participating repos must not swallow errors in try/catch — let them propagate so the transaction rolls back.
