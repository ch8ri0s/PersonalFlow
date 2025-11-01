/**
 * Deduplication Script: Remove Duplicate Entities in DEV Database
 *
 * Identifies and merges duplicate entities based on type and name,
 * preserving the oldest entity and migrating all relationships.
 */
/* eslint-disable no-console, max-lines-per-function */

import * as Database from 'better-sqlite3';
import { join } from 'path';
import { homedir } from 'os';

const dbPath = process.env.DB_PATH || join(
  homedir(),
  'Library',
  'Application Support',
  'PersonalFlow',
  'database-dev.db'
);

interface DuplicateGroup {
  name: string;
  type: string;
  ids: string[];
  created_ats: string[];
}

async function deduplicateDevEntities() {
  console.log('🔍 Starting entity deduplication in DEV database...\n');
  console.log(`📁 Database path: ${dbPath}\n`);

  const db = new (Database as any)(dbPath);

  try {
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF'); // Disable FK during deduplication

    // Step 1: Find duplicate groups for each entity type
    console.log('📋 Step 1: Finding duplicate entities...');

    const entityTypes = ['Contact', 'Company', 'Email', 'Phone', 'Tag', 'Setting'];
    let totalDuplicates = 0;
    let totalKept = 0;
    let totalRemoved = 0;

    for (const type of entityTypes) {
      const duplicates = db.prepare(`
        SELECT name, type, GROUP_CONCAT(id, '|') as ids, GROUP_CONCAT(created_at, '|') as created_ats, COUNT(*) as count
        FROM entities
        WHERE type = ? AND name IS NOT NULL
        GROUP BY name, type
        HAVING count > 1
      `).all(type) as Array<{name: string, type: string, ids: string, created_ats: string, count: number}>;

      if (duplicates.length === 0) {
        console.log(`  ${type}: No duplicates found`);
        continue;
      }

      console.log(`  ${type}: Found ${duplicates.length} duplicate groups\n`);

      for (const dup of duplicates) {
        const ids = dup.ids.split('|');
        const created_ats = dup.created_ats.split('|');

        // Sort by created_at to keep the oldest
        const sorted = ids.map((id, i) => ({ id, created_at: created_ats[i] }))
          .sort((a, b) => {
            const aTime = new Date(a.created_at).getTime() || parseInt(a.created_at) || 0;
            const bTime = new Date(b.created_at).getTime() || parseInt(b.created_at) || 0;
            return aTime - bTime;
          });

        const keepId = sorted[0].id;
        const removeIds = sorted.slice(1).map(s => s.id);

        console.log(`    Merging "${dup.name}":`);
        console.log(`      Keep: ${keepId} (created: ${sorted[0].created_at})`);
        console.log(`      Remove: ${removeIds.length} duplicates`);

        // Step 2: Update relations to point to kept entity
        for (const removeId of removeIds) {
          // Update relations where duplicate is the FROM entity
          const fromUpdated = db.prepare(`
            UPDATE relations
            SET from_entity_id = ?
            WHERE from_entity_id = ?
          `).run(keepId, removeId);

          // Update relations where duplicate is the TO entity
          const toUpdated = db.prepare(`
            UPDATE relations
            SET to_entity_id = ?
            WHERE to_entity_id = ?
          `).run(keepId, removeId);

          // Update observations
          const obsUpdated = db.prepare(`
            UPDATE observations
            SET entity_id = ?
            WHERE entity_id = ?
          `).run(keepId, removeId);

          console.log(`        Updated ${fromUpdated.changes + toUpdated.changes} relations, ${obsUpdated.changes} observations`);
        }

        // Step 3: Delete duplicate entities
        const deleted = db.prepare(`
          DELETE FROM entities
          WHERE id IN (${removeIds.map(() => '?').join(',')})
        `).run(...removeIds);

        console.log(`        Deleted ${deleted.changes} duplicate entities\n`);

        totalDuplicates += dup.count;
        totalKept += 1;
        totalRemoved += removeIds.length;
      }
    }

    // Step 4: Remove duplicate relations (same from/to/type)
    console.log('📋 Step 2: Removing duplicate relations...');

    const duplicateRelations = db.prepare(`
      SELECT from_entity_id, to_entity_id, relation_type, COUNT(*) as count, GROUP_CONCAT(id, '|') as ids
      FROM relations
      GROUP BY from_entity_id, to_entity_id, relation_type
      HAVING count > 1
    `).all() as Array<{from_entity_id: string, to_entity_id: string, relation_type: string, count: number, ids: string}>;

    let relationsRemoved = 0;
    for (const dup of duplicateRelations) {
      const ids = dup.ids.split('|');
      const keepId = ids[0];
      const removeIds = ids.slice(1);

      db.prepare(`
        DELETE FROM relations
        WHERE id IN (${removeIds.map(() => '?').join(',')})
      `).run(...removeIds);

      relationsRemoved += removeIds.length;
      console.log(`  Removed ${removeIds.length} duplicate relations for ${dup.relation_type}`);
    }

    // Step 5: Re-enable foreign keys and verify
    db.pragma('foreign_keys = ON');

    console.log('\n📋 Step 3: Verifying deduplication...');
    const finalCounts = db.prepare(`
      SELECT type, COUNT(*) as count, COUNT(DISTINCT name) as unique_names
      FROM entities
      WHERE name IS NOT NULL
      GROUP BY type
    `).all() as Array<{type: string, count: number, unique_names: number}>;

    console.log('\n📊 Final entity counts:');
    finalCounts.forEach(({type, count, unique_names}) => {
      const status = count === unique_names ? '✅' : '⚠️';
      console.log(`  ${status} ${type}: ${count} entities (${unique_names} unique names)`);
    });

    const finalRelationCount = db.prepare('SELECT COUNT(*) as count FROM relations').get() as {count: number};
    console.log(`  Relations: ${finalRelationCount.count}\n`);

    console.log('✅ Deduplication complete!\n');
    console.log('📊 Summary:');
    console.log(`  - ${totalDuplicates} total duplicate entities found`);
    console.log(`  - ${totalKept} entities kept`);
    console.log(`  - ${totalRemoved} duplicate entities removed`);
    console.log(`  - ${relationsRemoved} duplicate relations removed\n`);

  } catch (error) {
    console.error('❌ Deduplication failed:', error);
    throw error;
  } finally {
    db.close();
  }
}

// Run deduplication if called directly
if (require.main === module) {
  deduplicateDevEntities().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { deduplicateDevEntities };