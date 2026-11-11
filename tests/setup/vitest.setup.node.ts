import { vi } from 'vitest';

// typescript-eslint infers "single run" mode when CI=true and then parses files
// from disk, ignoring the text handed to ESLint#lintText. The architecture guard
// tests lint synthetic snippets under real file paths, so in CI they receive
// the on-disk file's AST and rules crash on out-of-range lines. Tests never
// benefit from single-run caching, so opt out for the whole node project.
process.env.TSESTREE_SINGLE_RUN = 'false';

// ── Phase 7: better-sqlite3 Mock ──────────────────────────────────────────────
// Only needed by node project — backend tests that use DatabaseService mock
// IMPORTANT: vi.mock() calls must appear BEFORE importing vitest.setup.base,
// because Vitest hoists them and the base setup may transitively import modules
// that depend on these mocks.
const createBetterSqliteMock = () => {
  const createMockDatabase = () => {
    const tables: Record<string, any[]> = {};

    const createMockPreparedStatement = (sql: string) => {
      return {
        run: vi.fn().mockImplementation((...params: any[]) => {
          const insertMatch = sql.match(/INSERT INTO (\w+)/i);
          if (insertMatch) {
            const tableName = insertMatch[1];
            if (!tables[tableName]) tables[tableName] = [];
            const row: Record<string, any> = {};
            const valuesMatch = sql.match(/VALUES\s*\(([\s\S]*?)\)/i);
            if (valuesMatch) {
              const columnsMatch = sql.match(/\(([^)]+)\)\s*VALUES/i);
              if (columnsMatch) {
                const columns = columnsMatch[1].split(',').map((c) => c.trim());
                columns.forEach((col, i) => {
                  row[col] = params[i];
                });
                tables[tableName].push(row);
              }
            }
            return { changes: 1, lastInsertRowid: tables[tableName].length };
          }

          const updateMatch = sql.match(/UPDATE (\w+)/i);
          if (updateMatch) {
            const tableName = updateMatch[1];
            if (tables[tableName]) {
              const setMatch = sql.match(/SET\s+([\s\S]+?)\s+WHERE/i);
              const whereMatch = sql.match(/WHERE\s+([\s\S]+)/i);
              if (setMatch && whereMatch) {
                const whereClause = whereMatch[1].trim();
                let changedCount = 0;
                tables[tableName].forEach((row) => {
                  let matches = false;
                  if (whereClause.includes(' OR ')) {
                    const orConditions = whereClause.split(' OR ');
                    matches = orConditions.some((condition) => {
                      const match = condition.match(/(\w+)\s*=\s*\?/);
                      if (match) {
                        const col = match[1];
                        const val =
                          params[
                            params.length -
                              orConditions.length +
                              orConditions.indexOf(condition)
                          ];
                        return row[col] === val;
                      }
                      return false;
                    });
                  } else {
                    const simpleMatch = whereClause.match(/(\w+)\s*=\s*\?/);
                    if (simpleMatch) {
                      const col = simpleMatch[1];
                      const val = params[params.length - 1];
                      matches = row[col] === val;
                    }
                  }
                  if (matches) {
                    const setPairs = setMatch[1].split(',');
                    setPairs.forEach((pair, i) => {
                      const [col] = pair.trim().split('=');
                      row[col.trim()] = params[i];
                    });
                    changedCount++;
                  }
                });
                return { changes: changedCount, lastInsertRowid: 0 };
              }
              return { changes: 1 };
            }
          }

          return { changes: 0, lastInsertRowid: 0 };
        }),
        get: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            if (tables[tableName] && tables[tableName].length > 0) {
              const whereMatch = sql.match(/WHERE\s+(\w+)\s*=\s*\?/i);
              if (whereMatch && params.length > 0) {
                const column = whereMatch[1];
                const value = params[0];
                return (
                  tables[tableName].find((row) => row[column] === value) || null
                );
              }
              return tables[tableName][0];
            }
          }
          return null;
        }),
        all: vi.fn().mockImplementation((...params: any[]) => {
          const selectMatch = sql.match(/SELECT .+ FROM (\w+)/i);
          if (selectMatch) {
            const tableName = selectMatch[1];
            return tables[tableName] || [];
          }
          return [];
        }),
        finalize: vi.fn(),
      };
    };

    const mockDatabase = {
      prepare: vi.fn((sql: string) => createMockPreparedStatement(sql)),
      exec: vi.fn().mockImplementation((sql: string) => {
        const createMatch = sql.match(/CREATE TABLE (\w+)/gi);
        if (createMatch) {
          createMatch.forEach((stmt) => {
            const tableMatch = stmt.match(/CREATE TABLE (\w+)/i);
            if (tableMatch) {
              tables[tableMatch[1]] = [];
            }
          });
        }
      }),
      close: vi.fn(),
      pragma: vi.fn().mockReturnValue([]),
      transaction: vi.fn().mockImplementation((fn: Function) => fn),
    };

    return mockDatabase;
  };

  const DatabaseConstructor = vi.fn(function (this: any, ...args: any[]) {
    return createMockDatabase();
  }) as any;

  return { default: DatabaseConstructor };
};

vi.mock('better-sqlite3', () => createBetterSqliteMock());
vi.mock('better-sqlite3-multiple-ciphers', () => createBetterSqliteMock());

// ── Shared base setup (polyfills, electron mocks, service mocks, lifecycle) ──
import './vitest.setup.base';
