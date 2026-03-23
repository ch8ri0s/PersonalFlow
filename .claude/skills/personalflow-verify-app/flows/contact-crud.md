# Contact CRUD Verification Flow

## Create Contact

1. Click "New Contact" button (or use keyboard shortcut)
2. Fill in: First Name = "Test", Last Name = "Verification"
3. Add email contact method: "test@verify.com"
4. Submit the form
5. **Assert**: Contact appears in contact list
6. **Assert**: No console errors

## Read Contact

1. Click on "Test Verification" in the list
2. **Assert**: Detail view shows correct first_name, last_name
3. **Assert**: Email "test@verify.com" is displayed

## Update Contact

1. Click Edit on the contact
2. Change Last Name to "Updated"
3. Save
4. **Assert**: List shows "Test Updated"
5. **Assert**: Detail view reflects change

## Delete Contact

1. Click Delete on the contact
2. Confirm deletion
3. **Assert**: Contact removed from list (soft delete)
4. **Assert**: Undo toast appears briefly

## Cleanup

- If undo toast is still visible, let it expire
- The soft-deleted contact will not appear in normal queries
