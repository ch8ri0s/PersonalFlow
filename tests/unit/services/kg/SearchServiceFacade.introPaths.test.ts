// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.4: the facade's `findAllPaths` / `findPath` (`kg:search:*`) wire
 * `IntroPathService` to a real `IntroPathRepository` and wrap the answer in
 * a ServiceResult. The migrated-database matrix and the 10,000-contact
 * budget live in tests/integration/intro-paths.integration.test.ts.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { SearchServiceFacade } from '../../../../src/services/kg/SearchServiceFacade';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
} from '../../../helpers/gapRollupTestDb';

describe('SearchServiceFacade intro paths (Story 95.4)', () => {
  let rawDb: Database.Database;
  let facade: SearchServiceFacade;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    facade = new SearchServiceFacade(gapRollupDbAccess(rawDb));
    const seed = gapRollupSeeder(rawDb);
    seed.entity('me', 'User');
    seed.entity('ana', 'Contact');
    seed.entity('ben', 'Contact');
    seed.relation('m-ana', 'me', 'ana', 'knows');
    seed.relation('r-1', 'ana', 'ben', 'colleague_of');
  });

  afterEach(() => rawDb.close());

  it('findAllPaths returns the ranked intro paths', async () => {
    const result = await facade.findAllPaths({ to_entity_id: 'ben' });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      found: true,
      ask_first_id: 'ana',
      already_known: false,
      no_origins: false,
      totalPathsFound: 1,
    });
    expect(result.data!.paths[0]).toMatchObject({
      path: ['ana', 'ben'],
      introductions: 1,
      weight: 1,
    });
  });

  it('findPath returns the best path in the PathResult shape', async () => {
    const result = await facade.findPath({ to_entity_id: 'ben' });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ found: true, path: ['ana', 'ben'] });
    expect(result.data!.relations.map((r) => r.id)).toEqual(['r-1']);
  });

  it('reports a failed read instead of an empty answer', async () => {
    rawDb.exec('DROP TABLE relations');

    const all = await facade.findAllPaths({ to_entity_id: 'ben' });
    const best = await facade.findPath({ to_entity_id: 'ben' });

    expect(all.success).toBe(false);
    expect(best.success).toBe(false);
  });
});
