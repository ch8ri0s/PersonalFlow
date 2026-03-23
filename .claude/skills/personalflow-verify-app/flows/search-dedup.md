# Search & Deduplication Verification Flow

## Full-Text Search

1. Create contacts: "Alice Smith", "Bob Smith", "Charlie Jones"
2. Use search bar: type "Smith"
3. **Assert**: Results include Alice and Bob, not Charlie
4. Clear search, type "Jones"
5. **Assert**: Results include Charlie only

## Duplicate Detection

1. Create contact: "John Doe", email "john@example.com"
2. Create contact: "Jon Doe", email "john@example.com"
3. Navigate to Duplicates section (if available)
4. **Assert**: The two Johns are flagged as potential duplicates
5. **Assert**: Matching reasons include email match and name similarity

## Merge Flow (if implemented)

1. Select a duplicate group
2. Choose primary record
3. Execute merge
4. **Assert**: Single merged record remains
5. **Assert**: All contact methods from both records preserved
6. **Assert**: Relationships transferred to surviving entity
