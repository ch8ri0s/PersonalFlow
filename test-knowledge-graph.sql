-- Knowledge Graph Test Data
-- This script adds sample data to test the knowledge graph functionality

-- Test Entities
INSERT INTO entities (id, name, type, confidence_score, source) VALUES 
('person-1', 'John Smith', 'person', 1.0, 'manual'),
('person-2', 'Sarah Johnson', 'person', 1.0, 'manual'),
('company-1', 'Acme Corp', 'company', 1.0, 'manual'),
('company-2', 'TechStart Inc', 'company', 1.0, 'manual'),
('skill-1', 'JavaScript', 'skill', 1.0, 'manual'),
('skill-2', 'Project Management', 'skill', 1.0, 'manual');

-- Test Observations
INSERT INTO observations (id, entity_id, content, observation_type, category, confidence_score, source) VALUES 
('obs-1', 'person-1', 'john.smith@acme.com', 'identity', 'email', 1.0, 'manual'),
('obs-2', 'person-1', 'Software Engineer', 'identity', 'job_title', 1.0, 'manual'),
('obs-3', 'person-1', 'Prefers morning meetings', 'preference', 'meeting_time', 0.8, 'ai_inference'),
('obs-4', 'person-2', 'sarah.j@techstart.com', 'identity', 'email', 1.0, 'manual'),
('obs-5', 'person-2', 'Product Manager', 'identity', 'job_title', 1.0, 'manual'),
('obs-6', 'company-1', 'Software Development', 'fact', 'industry', 0.9, 'manual'),
('obs-7', 'company-1', '50-100 employees', 'fact', 'company_size', 0.8, 'manual');

-- Test Relations
INSERT INTO entity_relations (id, from_entity_id, to_entity_id, relation_type, strength, confidence_score, source) VALUES 
('rel-1', 'person-1', 'company-1', 'employee_of', 0.9, 1.0, 'manual'),
('rel-2', 'person-2', 'company-2', 'employee_of', 0.9, 1.0, 'manual'),
('rel-3', 'person-1', 'skill-1', 'expert_in', 0.8, 0.9, 'ai_inference'),
('rel-4', 'person-2', 'skill-2', 'expert_in', 0.9, 0.9, 'ai_inference'),
('rel-5', 'person-1', 'person-2', 'colleagues', 0.6, 0.7, 'ai_inference');

-- Update metadata counters
UPDATE knowledge_graph_metadata SET value = '6' WHERE key = 'entity_count';
UPDATE knowledge_graph_metadata SET value = '7' WHERE key = 'observation_count'; 
UPDATE knowledge_graph_metadata SET value = '5' WHERE key = 'relation_count';

-- Test queries
SELECT 'Test Results:' as status;
SELECT '=============' as divider;

SELECT 'Total Entities: ' || COUNT(*) as entities FROM entities;
SELECT 'Total Observations: ' || COUNT(*) as observations FROM observations;
SELECT 'Total Relations: ' || COUNT(*) as relations FROM entity_relations;

SELECT '--- Entity Types ---' as section;
SELECT type, COUNT(*) as count FROM entities GROUP BY type;

SELECT '--- Observation Types ---' as section;
SELECT observation_type, COUNT(*) as count FROM observations GROUP BY observation_type;

SELECT '--- Relation Types ---' as section;
SELECT relation_type, COUNT(*) as count FROM entity_relations GROUP BY relation_type;

SELECT '--- John Smith Profile ---' as section;
SELECT 
    e.name as entity_name,
    o.observation_type,
    o.category,
    o.content,
    o.confidence_score
FROM entities e
JOIN observations o ON e.id = o.entity_id 
WHERE e.name = 'John Smith'
ORDER BY o.observation_type, o.category;

SELECT '--- John Smith Relationships ---' as section;
SELECT 
    e1.name as from_person,
    er.relation_type,
    e2.name as to_entity,
    e2.type as entity_type,
    er.strength,
    er.confidence_score
FROM entity_relations er
JOIN entities e1 ON er.from_entity_id = e1.id
JOIN entities e2 ON er.to_entity_id = e2.id
WHERE e1.name = 'John Smith'
ORDER BY er.strength DESC;

SELECT 'Knowledge Graph Test Data Created Successfully!' as final_status;
