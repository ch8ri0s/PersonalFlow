#!/bin/bash

# Fix all direct SQL queries with WHERE type = ? to use the helper function

FILE="tests/unit/services/kg/workflows/ContactWorkflowService.test.ts"

# Backup
cp "$FILE" "$FILE.backup"

# Replace Email queries
sed -i '' 's/const emailRows = db\.prepare('\''SELECT \* FROM entities WHERE type = ?'\'')\.all('\''Email'\'') as any\[\];/const emailRows = await getEntitiesByType('\''Email'\'');/g' "$FILE"

# Replace Phone queries  
sed -i '' 's/const phoneRows = db\.prepare('\''SELECT \* FROM entities WHERE type = ?'\'')\.all('\''Phone'\'') as any\[\];/const phoneRows = await getEntitiesByType('\''Phone'\'');/g' "$FILE"

# Replace Tag queries
sed -i '' 's/const tagRows = db\.prepare('\''SELECT \* FROM entities WHERE type = ?'\'')\.all('\''Tag'\'') as any\[\];/const tagRows = await getEntitiesByType('\''Tag'\'');/g' "$FILE"

# Replace Company queries
sed -i '' 's/const companyRows = db\.prepare('\''SELECT \* FROM entities WHERE type = ?'\'')\.all('\''Company'\'') as any\[\];/const companyRows = await getEntitiesByType('\''Company'\'');/g' "$FILE"

# Replace Contact queries
sed -i '' 's/const contactRows = db\.prepare('\''SELECT \* FROM entities WHERE type = ?'\'')\.all('\''Contact'\'') as any\[\];/const contactRows = await getEntitiesByType('\''Contact'\'');/g' "$FILE"

# Fix property access from database rows to entity objects
sed -i '' 's/JSON\.parse(emailRows\[0\]\.properties)/emailRows[0].properties/g' "$FILE"
sed -i '' 's/JSON\.parse(phoneRows\[0\]\.properties)/phoneRows[0].properties/g' "$FILE"
sed -i '' 's/JSON\.parse(tagRows\[.*\]\.properties)/tagRows[\1].properties/g' "$FILE"
sed -i '' 's/JSON\.parse(companyRows\[.*\]\.properties)/companyRows[\1].properties/g' "$FILE"

# Fix .map((row: any) => JSON.parse(row.properties) patterns
sed -i '' 's/\.map((row: any) => JSON\.parse(row\.properties)/.map((entity: any) => entity.properties/g' "$FILE"

echo "Fixed test queries in $FILE"
