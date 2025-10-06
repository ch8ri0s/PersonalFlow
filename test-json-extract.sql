-- Test how json_extract behaves with nested arrays

CREATE TABLE test_entities (
  type TEXT,
  properties JSON
);

-- Contact with emails array
INSERT INTO test_entities VALUES ('Contact',
  '{"emails":[{"address":"test@example.com"}]}');

-- Email entity with direct address
INSERT INTO test_entities VALUES ('Email',
  '{"address":"test@example.com"}');

-- Test json_extract behavior
SELECT type,
       json_extract(properties, '$.address') as direct_address,
       CASE
         WHEN json_extract(properties, '$.address') = 'test@example.com' THEN 'MATCHES!'
         ELSE 'no match'
       END as match_status
FROM test_entities;

-- Test with WHERE clause
SELECT '--- Testing WHERE clause ---' as test;
SELECT type FROM test_entities
WHERE json_extract(properties, '$.address') = 'test@example.com';

-- The real issue: json_extract might return something from nested arrays!
SELECT '--- Debug json_extract on Contact ---' as test;
SELECT
  json_extract('{"emails":[{"address":"test@example.com"}]}', '$.address') as direct,
  json_extract('{"emails":[{"address":"test@example.com"}]}', '$.emails[0].address') as nested;