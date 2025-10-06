-- SQL Bug Analysis: SearchService.findByProperty() returning wrong entity type
-- Bug: Query filtering for type='Email' returns Contact entities

-- Create test database structure
CREATE TABLE IF NOT EXISTS entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  properties JSON,
  is_current INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Insert test data
-- 1. Contact entity with emails array in properties
INSERT INTO entities (id, type, name, properties) VALUES
('contact-1', 'Contact', 'Alice Johnson',
 '{"first_name":"Alice","last_name":"Johnson","emails":[{"address":"alice.work@example.com","is_primary":true},{"address":"alice.personal@gmail.com","is_primary":false}]}');

-- 2. Email entities (separate entities in KG architecture)
INSERT INTO entities (id, type, name, properties) VALUES
('email-1', 'Email', 'alice.work@example.com',
 '{"address":"alice.work@example.com","type":"work"}');

INSERT INTO entities (id, type, name, properties) VALUES
('email-2', 'Email', 'alice.personal@gmail.com',
 '{"address":"alice.personal@gmail.com","type":"personal"}');

-- 3. Another contact for testing
INSERT INTO entities (id, type, name, properties) VALUES
('contact-2', 'Contact', 'Bob Smith',
 '{"first_name":"Bob","last_name":"Smith","emails":[]}');

-- Show all entities
SELECT '=== ALL ENTITIES ===' as test;
SELECT id, type, name FROM entities;

-- TEST 1: The problematic query from SearchService.findByProperty()
SELECT '=== TEST 1: Original Query (Buggy) ===' as test;
SELECT '-- Query: WHERE type = "Email" AND json_extract(properties, "$." || "address") = "alice.work@example.com"' as note;

SELECT id, type, name,
       json_extract(properties, '$.address') as extracted_address
FROM entities
WHERE type = 'Email'
  AND json_extract(properties, '$.' || 'address') = 'alice.work@example.com'
  AND is_current = 1
ORDER BY created_at DESC;

-- TEST 2: Check json_extract behavior
SELECT '=== TEST 2: json_extract Analysis ===' as test;
SELECT type, name,
       json_extract(properties, '$.address') as address_field,
       json_extract(properties, '$.emails') as emails_array,
       json_extract(properties, '$.emails[0].address') as first_email
FROM entities;

-- TEST 3: Debug - What is json_extract returning?
SELECT '=== TEST 3: Why is Contact matched? ===' as test;
SELECT type, name,
       json_extract(properties, '$.address') as extracted,
       CASE
         WHEN json_extract(properties, '$.address') = 'alice.work@example.com' THEN 'MATCHES!'
         ELSE 'no match'
       END as match_status
FROM entities;

-- TEST 4: Check if it's a string concatenation issue
SELECT '=== TEST 4: String Concatenation Test ===' as test;
SELECT type, name,
       '$.' || 'address' as concatenated_path,
       json_extract(properties, '$.' || 'address') as using_concat,
       json_extract(properties, '$.address') as using_literal
FROM entities
WHERE type = 'Email';

-- TEST 5: The correct query - using parameterized path
SELECT '=== TEST 5: Fixed Query (Recommended) ===' as test;
SELECT '-- Use json_extract(properties, ?) with "$.address" as parameter' as note;
SELECT id, type, name
FROM entities
WHERE type = 'Email'
  AND json_extract(properties, '$.address') = 'alice.work@example.com'
  AND is_current = 1
ORDER BY created_at DESC;

-- TEST 6: Alternative - Use json_each for array search (if needed for Contact emails)
SELECT '=== TEST 6: Searching Contact emails array ===' as test;
SELECT DISTINCT e.id, e.type, e.name
FROM entities e, json_each(e.properties, '$.emails') AS email
WHERE e.type = 'Contact'
  AND json_extract(email.value, '$.address') = 'alice.work@example.com';

-- TEST 7: Query plan analysis
SELECT '=== TEST 7: Query Plan ===' as test;
EXPLAIN QUERY PLAN
SELECT * FROM entities
WHERE type = 'Email'
  AND json_extract(properties, '$.address') = 'alice.work@example.com'
  AND is_current = 1;