#!/bin/bash

# Add test companies to database to verify company intelligence features

DB_PATH="/Users/olivier/Library/Application Support/personalflow/database-dev.db"

echo "🏢 Adding Test Companies to Database"
echo "===================================="
echo ""

# Add some test companies based on the email domains we found
sqlite3 "$DB_PATH" <<EOF
-- Insert test companies
INSERT OR IGNORE INTO companies (id, name, domain, industry, created_at, updated_at)
VALUES
  ('comp-' || hex(randomblob(16)), 'Logitech', 'logitech.com', 'Technology', datetime('now'), datetime('now')),
  ('comp-' || hex(randomblob(16)), 'Rolex', 'rollex.com', 'Luxury Goods', datetime('now'), datetime('now')),
  ('comp-' || hex(randomblob(16)), 'Example Corp', 'example.com', 'Software', datetime('now'), datetime('now'));
EOF

echo "✅ Test companies added!"
echo ""

# Show the companies
echo "📋 Companies in database:"
sqlite3 "$DB_PATH" <<EOF
.mode column
.headers on
SELECT id, name, domain, industry
FROM companies;
EOF
echo ""

# Now link contacts to companies based on email domain
echo "🔗 Creating employment relationships based on email domains..."
sqlite3 "$DB_PATH" <<EOF
-- Create employment relationships for contacts with matching domains
INSERT OR IGNORE INTO employments (id, contact_id, company_id, created_at, updated_at)
SELECT
  'emp-' || hex(randomblob(16)),
  c.id,
  comp.id,
  datetime('now'),
  datetime('now')
FROM contacts c
JOIN contact_methods cm ON c.id = cm.contact_id
JOIN companies comp ON substr(cm.value, instr(cm.value, '@') + 1) = comp.domain
WHERE cm.method_type = 'email'
  AND NOT EXISTS (
    SELECT 1 FROM employments e
    WHERE e.contact_id = c.id AND e.company_id = comp.id
  );
EOF

echo "✅ Employment relationships created!"
echo ""

# Show the relationships
echo "👥 Employment relationships:"
sqlite3 "$DB_PATH" <<EOF
.mode column
.headers on
SELECT
  c.first_name || ' ' || c.last_name as contact_name,
  comp.name as company_name,
  comp.domain
FROM employments e
JOIN contacts c ON e.contact_id = c.id
JOIN companies comp ON e.company_id = comp.id;
EOF
echo ""

echo "🎉 Test data setup complete!"
echo ""
echo "You can now test the Company Intelligence Panel features:"
echo "1. The companies should appear in the Company Intelligence sidebar"
echo "2. The 'Update Companies' button should enrich these companies"
echo "3. The employment relationships should be visible"