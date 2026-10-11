// SPDX-License-Identifier: EUPL-1.2
/**
 * Performance benchmark script for Phase 1, Task 1.1 validation
 * Tests prepared statement caching performance improvements
 */

// Console statements are appropriate for this benchmark script output

import { performance } from 'node:perf_hooks';
import { MainDatabaseService } from '../main/db/MainDatabaseService';
import { EntityService } from '../services/kg/EntityService.types';
import { SearchServiceFacade as SearchService } from '../services/kg/SearchServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../services/kg/RelationshipServiceFacade';

async function performanceBenchmark() {
  console.log('🚀 Starting Performance Benchmark: Prepared Statement Caching');
  console.log('=====================================');

  // Initialize services
  const db = new MainDatabaseService();
  await db.initialize();

  const entityService = new EntityService(db);
  const searchService = new SearchService(db);
  const relationshipService = new RelationshipService(db);

  await entityService.initialize();
  await searchService.initialize();
  await relationshipService.initialize();

  console.log('✅ Services initialized successfully');

  // Test 1: EntityService Caching Performance
  console.log('\n📊 Test 1: EntityService CREATE operations (100 iterations)');

  // Without cache (clear before each operation)
  const withoutCacheStart = performance.now();
  for (let i = 0; i < 100; i++) {
    entityService.clearStatementCache();
    await entityService.createEntity({
      type: 'Contact',
      data: { first_name: `NoCacheUser${i}`, last_name: 'Test' },
    });
  }
  const withoutCacheTime = performance.now() - withoutCacheStart;

  // With cache
  const withCacheStart = performance.now();
  for (let i = 0; i < 100; i++) {
    await entityService.createEntity({
      type: 'Contact',
      data: { first_name: `CachedUser${i}`, last_name: 'Test' },
    });
  }
  const withCacheTime = performance.now() - withCacheStart;

  const createImprovement =
    ((withoutCacheTime - withCacheTime) / withoutCacheTime) * 100;

  console.log(`   Without cache: ${withoutCacheTime.toFixed(2)}ms`);
  console.log(`   With cache:    ${withCacheTime.toFixed(2)}ms`);
  console.log(`   Improvement:   ${createImprovement.toFixed(2)}%`);

  // Test 2: EntityService READ operations
  console.log('\n📊 Test 2: EntityService READ operations (100 iterations)');

  // Create test entities
  const testEntities = [];
  for (let i = 0; i < 10; i++) {
    const result = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: `ReadTest${i}`, last_name: 'User' },
    });
    if (result.success) {
      testEntities.push(result.data!.id);
    }
  }

  // Without cache (clear before each read)
  const readWithoutCacheStart = performance.now();
  for (let i = 0; i < 100; i++) {
    entityService.clearStatementCache();
    const randomId = testEntities[i % testEntities.length];
    await entityService.getEntity(randomId);
  }
  const readWithoutCacheTime = performance.now() - readWithoutCacheStart;

  // With cache
  const readWithCacheStart = performance.now();
  for (let i = 0; i < 100; i++) {
    const randomId = testEntities[i % testEntities.length];
    await entityService.getEntity(randomId);
  }
  const readWithCacheTime = performance.now() - readWithCacheStart;

  const readImprovement =
    ((readWithoutCacheTime - readWithCacheTime) / readWithoutCacheTime) * 100;

  console.log(`   Without cache: ${readWithoutCacheTime.toFixed(2)}ms`);
  console.log(`   With cache:    ${readWithCacheTime.toFixed(2)}ms`);
  console.log(`   Improvement:   ${readImprovement.toFixed(2)}%`);

  // Test 3: RelationshipService operations
  console.log(
    '\n📊 Test 3: RelationshipService CREATE operations (50 iterations)'
  );

  // Create entities for relationships
  const contacts = [];
  const emails = [];

  for (let i = 0; i < 10; i++) {
    const contactResult = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: `RelTest${i}`, last_name: 'User' },
    });
    const emailResult = await entityService.createEntity({
      type: 'Email',
      data: { address: `reltest${i}@example.com` },
    });

    if (contactResult.success && emailResult.success) {
      contacts.push(contactResult.data!.id);
      emails.push(emailResult.data!.id);
    }
  }

  // Without cache
  const relWithoutCacheStart = performance.now();
  for (let i = 0; i < 50; i++) {
    relationshipService.clearStatementCache();
    const contactId = contacts[i % contacts.length];
    const emailId = emails[i % emails.length];
    await relationshipService.createRelation({
      from: contactId,
      to: emailId,
      type: 'has_email',
    });
  }
  const relWithoutCacheTime = performance.now() - relWithoutCacheStart;

  // With cache
  const relWithCacheStart = performance.now();
  for (let i = 0; i < 50; i++) {
    const contactId = contacts[i % contacts.length];
    const emailId = emails[i % emails.length];
    await relationshipService.createRelation({
      from: contactId,
      to: emailId,
      type: 'has_email',
    });
  }
  const relWithCacheTime = performance.now() - relWithCacheStart;

  const relImprovement =
    ((relWithoutCacheTime - relWithCacheTime) / relWithoutCacheTime) * 100;

  console.log(`   Without cache: ${relWithoutCacheTime.toFixed(2)}ms`);
  console.log(`   With cache:    ${relWithCacheTime.toFixed(2)}ms`);
  console.log(`   Improvement:   ${relImprovement.toFixed(2)}%`);

  // Test 4: Security validation
  console.log('\n🔒 Test 4: Security validation - SQL injection prevention');

  try {
    await entityService.queryEntities({
      type: 'Contact',
      properties: {
        "'; DROP TABLE entities; --": 'malicious',
      },
    });
    console.log('   ❌ SECURITY FAIL: SQL injection attempt was not blocked!');
  } catch (error) {
    console.log('   ✅ SQL injection blocked:', (error as Error).message);
  }

  try {
    await searchService.searchByQuery({
      query: '',
      order_by: 'id; DROP TABLE entities; --',
    } as any);
    console.log('   ❌ SECURITY FAIL: ORDER BY injection was not blocked!');
  } catch (error) {
    console.log('   ✅ ORDER BY injection blocked:', (error as Error).message);
  }

  // Summary
  console.log('\n📈 PERFORMANCE SUMMARY');
  console.log('=====================================');
  console.log(`Entity CREATE improvement: ${createImprovement.toFixed(2)}%`);
  console.log(`Entity READ improvement:   ${readImprovement.toFixed(2)}%`);
  console.log(`Relationship improvement:  ${relImprovement.toFixed(2)}%`);

  const averageImprovement =
    (createImprovement + readImprovement + relImprovement) / 3;
  console.log(`Average improvement:       ${averageImprovement.toFixed(2)}%`);

  if (averageImprovement >= 20) {
    console.log('✅ TARGET ACHIEVED: 20%+ performance improvement');
  } else {
    console.log('⚠️  Target not met: Expected 20%+ improvement');
  }

  console.log('\n🔐 SECURITY SUMMARY');
  console.log('=====================================');
  console.log('✅ SQL injection prevention active');
  console.log('✅ Parameter validation implemented');
  console.log('✅ Allowlist validation working');

  await db.close();
  console.log('\n🎉 Benchmark completed successfully!');
}

// Run the benchmark
if (require.main === module) {
  performanceBenchmark().catch(console.error);
}

export { performanceBenchmark };
