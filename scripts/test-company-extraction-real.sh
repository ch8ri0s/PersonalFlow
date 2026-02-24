#!/bin/bash

# Test script for company extraction with actual database schema

DB_PATH="/Users/olivier/Library/Application Support/personalflow/database-dev.db"

echo "🔍 Testing Company Extraction - Real Database Analysis"
echo "======================================================"
echo "📁 Database: $DB_PATH"
echo ""

# 1. Check contacts with email addresses
echo "1️⃣ Contacts with email addresses (first 5):"
sqlite3 "$DB_PATH" <<EOF
SELECT
  c.id,
  c.first_name || ' ' || c.last_name as name,
  cm.value as email
FROM contacts c
JOIN contact_methods cm ON c.id = cm.contact_id
WHERE cm.method_type = 'email'
LIMIT 5;
EOF
echo ""

# 2. Count total contacts
echo "2️⃣ Total contacts in database:"
sqlite3 "$DB_PATH" "SELECT COUNT(*) FROM contacts;"
echo ""

# 3. Count contacts with emails
echo "3️⃣ Contacts with email addresses:"
sqlite3 "$DB_PATH" <<EOF
SELECT COUNT(DISTINCT c.id)
FROM contacts c
JOIN contact_methods cm ON c.id = cm.contact_id
WHERE cm.method_type = 'email';
EOF
echo ""

# 4. Check companies in database
echo "4️⃣ Companies in database (first 10):"
sqlite3 "$DB_PATH" <<EOF
SELECT id, name, domain, industry
FROM companies
LIMIT 10;
EOF
echo ""

# 5. Count total companies
echo "5️⃣ Total companies in database:"
sqlite3 "$DB_PATH" "SELECT COUNT(*) FROM companies;"
echo ""

# 6. Check employment relationships
echo "6️⃣ Employment relationships (first 5):"
sqlite3 "$DB_PATH" <<EOF
SELECT
  c.first_name || ' ' || c.last_name as contact_name,
  comp.name as company_name,
  e.position
FROM employments e
JOIN contacts c ON e.contact_id = c.id
JOIN companies comp ON e.company_id = comp.id
LIMIT 5;
EOF
echo ""

# 7. Contacts with email but no company
echo "7️⃣ Contacts with email but no employment (candidates for extraction):"
sqlite3 "$DB_PATH" <<EOF
SELECT COUNT(DISTINCT c.id)
FROM contacts c
JOIN contact_methods cm ON c.id = cm.contact_id
WHERE cm.method_type = 'email'
  AND NOT EXISTS (
    SELECT 1 FROM employments e
    WHERE e.contact_id = c.id
  );
EOF
echo ""

# 8. Sample emails that could be used for company extraction
echo "8️⃣ Sample email addresses for company extraction:"
sqlite3 "$DB_PATH" <<EOF
SELECT
  cm.value as email,
  substr(cm.value, instr(cm.value, '@') + 1) as domain
FROM contact_methods cm
WHERE cm.method_type = 'email'
  AND cm.value LIKE '%@%'
  AND NOT EXISTS (
    SELECT 1 FROM employments e
    WHERE e.contact_id = cm.contact_id
  )
LIMIT 10;
EOF
echo ""

# 9. Check entities table (newer schema)
echo "9️⃣ Entities of type 'company' (if using new schema):"
sqlite3 "$DB_PATH" <<EOF
SELECT id, type, name
FROM entities
WHERE type = 'company'
LIMIT 5;
EOF
echo ""

echo "✅ Database analysis complete!"
echo ""
echo "📊 Summary:"
echo "----------"
sqlite3 "$DB_PATH" <<EOF
SELECT
  'Total Contacts: ' || COUNT(DISTINCT c.id) as metric
FROM contacts c
UNION ALL
SELECT
  'Contacts with Email: ' || COUNT(DISTINCT c.id)
FROM contacts c
JOIN contact_methods cm ON c.id = cm.contact_id
WHERE cm.method_type = 'email'
UNION ALL
SELECT
  'Total Companies: ' || COUNT(*)
FROM companies
UNION ALL
SELECT
  'Employment Relationships: ' || COUNT(*)
FROM employments;
EOF