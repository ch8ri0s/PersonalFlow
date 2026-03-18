# Relationship Verification Flow

## Create Company + Contact Relationship

1. Create a company: "Verify Corp"
2. Create a contact: "Jane Tester"
3. Open Jane's detail view
4. Add employment: link to "Verify Corp", role = "Engineer", is_current = true
5. **Assert**: Employment section shows "Verify Corp - Engineer"
6. **Assert**: Company detail shows Jane under employees

## Verify Bidirectional Navigation

1. From Jane's detail, click "Verify Corp"
2. **Assert**: Navigates to company detail
3. From company detail, click "Jane Tester"
4. **Assert**: Navigates back to contact detail

## Remove Relationship

1. Remove the employment relationship
2. **Assert**: Employment section no longer shows "Verify Corp"
3. **Assert**: Company no longer lists Jane as employee
