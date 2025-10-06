-- Test the fixed query with proper parameter binding

CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT,
  name TEXT,
  properties JSON,
  is_current INTEGER DEFAULT 1
);

-- Insert test data
INSERT INTO entities (id, type, name, properties) VALUES
('contact-1', 'Contact', 'Alice',
 '{"emails":[{"address":"test@example.com"}]}');

INSERT INTO entities (id, type, name, properties) VALUES
('email-1', 'Email', 'test@example.com',
 '{"address":"test@example.com"}');

-- Test the fixed query
SELECT '--- Fixed Query (with full path parameter) ---' as test;
SELECT id, type, name
FROM entities
WHERE type = 'Email'
  AND json_extract(properties, '$.address') = 'test@example.com'
  AND is_current = 1;

-- What if json_extract returns something unexpected?
SELECT '--- Debug json_extract results ---' as test;
SELECT type, name,
       json_extract(properties, '$.address') as extracted,
       typeof(json_extract(properties, '$.address')) as extract_type
FROM entities;

-- Test if the type filter is working
SELECT '--- Type filter test ---' as test;
SELECT id, type FROM entities WHERE type = 'Email';

-- Combined test
SELECT '--- Combined WHERE clause ---' as test;
SELECT id, type,
       (type = 'Email') as type_matches,
       json_extract(properties, '$.address') as extracted,
       (json_extract(properties, '$.address') = 'test@example.com') as value_matches
FROM entities;