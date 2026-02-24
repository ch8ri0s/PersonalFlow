#!/bin/bash

# Simple test script to check company extraction directly in the database

DB_PATH="/Users/olivier/Library/Application Support/personalflow/database-dev.db"

echo "🔍 Testing Company Extraction - Database Analysis"
echo "=================================================="
echo "📁 Database: $DB_PATH"
echo ""

# Check if database exists
if [ ! -f "$DB_PATH" ]; then
    echo "❌ Database file not found!"
    exit 1
fi

# 1. Check contacts with emails
echo "1️⃣ Contacts with email addresses (first 5):"
sqlite3 "$DB_PATH" <<EOF
SELECT id, first_name || ' ' || last_name as name, email
FROM contacts
WHERE email IS NOT NULL AND email != ''
LIMIT 5;
EOF
echo ""

# 2. Count total contacts
echo "2️⃣ Total contacts in database:"
sqlite3 "$DB_PATH" "SELECT COUNT(*) FROM contacts;"
echo ""

# 3. Check companies in database
echo "3️⃣ Companies in database (first 10):"
sqlite3 "$DB_PATH" <<EOF
SELECT e.id, e.name,
       (SELECT property_value FROM entity_properties
        WHERE entity_id = e.id AND property_key = 'domain' LIMIT 1) as domain
FROM entities e
WHERE e.type = 'company'
LIMIT 10;
EOF
echo ""

# 4. Count total companies
echo "4️⃣ Total companies in database:"
sqlite3 "$DB_PATH" "SELECT COUNT(*) FROM entities WHERE type = 'company';"
echo ""

# 5. Check for company extraction jobs
echo "5️⃣ Recent company extraction jobs:"
sqlite3 "$DB_PATH" <<EOF
SELECT id, type, status, created_at, updated_at
FROM company_enrichment_jobs
ORDER BY created_at DESC
LIMIT 5;
EOF
echo ""

# 6. Check company intelligence operations
echo "6️⃣ Recent company intelligence operations:"
sqlite3 "$DB_PATH" <<EOF
SELECT id, type, status, created_at
FROM company_intelligence_operations
ORDER BY created_at DESC
LIMIT 5;
EOF
echo ""

# 7. Check for contacts without associated companies
echo "7️⃣ Contacts with email but no company association (candidates for extraction):"
sqlite3 "$DB_PATH" <<EOF
SELECT COUNT(*) as count
FROM contacts c
WHERE c.email IS NOT NULL
  AND c.email != ''
  AND NOT EXISTS (
    SELECT 1 FROM entity_relationships er
    WHERE er.source_id = c.id
      AND er.relationship_type IN ('employed_by', 'works_at')
  );
EOF
echo ""

# 8. Check entity relationships for employment
echo "8️⃣ Employment relationships (first 5):"
sqlite3 "$DB_PATH" <<EOF
SELECT
  c.first_name || ' ' || c.last_name as contact_name,
  e.name as company_name,
  er.relationship_type
FROM entity_relationships er
JOIN contacts c ON er.source_id = c.id
JOIN entities e ON er.target_id = e.id
WHERE er.relationship_type IN ('employed_by', 'works_at')
  AND e.type = 'company'
LIMIT 5;
EOF
echo ""

echo "✅ Database analysis complete!"