import { app } from 'electron';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { ContactTable } from '../../src/renderer/src/components/ContactTable';
import { DatabaseService } from '../../src/services/DatabaseService';
import { ContactService } from '../../src/services/ContactService';

describe('Contact Update Integration Tests', () => {
  let dbService;
  let contactService;
  let testContact;

  beforeAll(async () => {
    // Initialize services with test database
    dbService = new DatabaseService(':memory:');
    await dbService.init();
    contactService = new ContactService(dbService);

    // Create test contact
    testContact = await contactService.saveContact({
      full_name: 'Integration Test',
      email: 'integration@test.com',
      phone: '555-0000',
    });
  });

  afterAll(async () => {
    await dbService.close();
  });

  it('should update contact through UI and persist to database', async () => {
    // Render the component
    const { getByText, getByRole } = render(<ContactTable contacts={[testContact]} />);

    // Find and click the edit cell
    const emailCell = getByText('integration@test.com');
    fireEvent.doubleClick(emailCell);

    // Update the email
    const input = getByRole('textbox');
    fireEvent.change(input, { target: { value: 'updated@test.com' } });
    fireEvent.keyPress(input, { key: 'Enter', code: 13, charCode: 13 });

    // Wait for update to complete
    await waitFor(async () => {
      // Verify UI update
      expect(getByText('updated@test.com')).toBeInTheDocument();

      // Verify database update
      const updatedContact = await contactService.getById(testContact.id);
      expect(updatedContact.email).toBe('updated@test.com');
    });
  });

  it('should handle validation errors through the entire stack', async () => {
    const { getByText, getByRole } = render(<ContactTable contacts={[testContact]} />);

    // Try to update with invalid email
    const emailCell = getByText('updated@test.com');
    fireEvent.doubleClick(emailCell);

    const input = getByRole('textbox');
    fireEvent.change(input, { target: { value: 'invalid-email' } });
    fireEvent.keyPress(input, { key: 'Enter', code: 13, charCode: 13 });

    // Verify error is displayed
    await waitFor(() => {
      expect(getByText(/Invalid email format/i)).toBeInTheDocument();
    });

    // Verify database was not updated
    const contact = await contactService.getById(testContact.id);
    expect(contact.email).toBe('updated@test.com');
  });

  it('should handle concurrent updates correctly', async () => {
    // Render two instances of the table (simulating two users)
    const { getByText: getByText1, getByRole: getByRole1 } = render(
      <ContactTable contacts={[testContact]} />
    );
    const { getByText: getByText2, getByRole: getByRole2 } = render(
      <ContactTable contacts={[testContact]} />
    );

    // Start editing in both instances
    const emailCell1 = getByText1('updated@test.com');
    const emailCell2 = getByText2('updated@test.com');
    
    fireEvent.doubleClick(emailCell1);
    fireEvent.doubleClick(emailCell2);

    // Update in first instance
    const input1 = getByRole1('textbox');
    fireEvent.change(input1, { target: { value: 'first@test.com' } });
    fireEvent.keyPress(input1, { key: 'Enter', code: 13, charCode: 13 });

    // Wait for first update
    await waitFor(() => {
      expect(getByText1('first@test.com')).toBeInTheDocument();
    });

    // Try to update in second instance
    const input2 = getByRole2('textbox');
    fireEvent.change(input2, { target: { value: 'second@test.com' } });
    fireEvent.keyPress(input2, { key: 'Enter', code: 13, charCode: 13 });

    // Verify concurrent update error
    await waitFor(() => {
      expect(getByText2(/Concurrent update detected/i)).toBeInTheDocument();
    });

    // Verify database has first update
    const contact = await contactService.getById(testContact.id);
    expect(contact.email).toBe('first@test.com');
  });

  it('should handle network/IPC errors gracefully', async () => {
    // Mock IPC failure
    window.api.invoke = jest.fn().mockRejectedValue(new Error('IPC Failed'));

    const { getByText, getByRole } = render(<ContactTable contacts={[testContact]} />);

    // Try to update
    const emailCell = getByText('first@test.com');
    fireEvent.doubleClick(emailCell);

    const input = getByRole('textbox');
    fireEvent.change(input, { target: { value: 'new@test.com' } });
    fireEvent.keyPress(input, { key: 'Enter', code: 13, charCode: 13 });

    // Verify error handling
    await waitFor(() => {
      expect(getByText(/Communication error/i)).toBeInTheDocument();
    });

    // Verify database unchanged
    const contact = await contactService.getById(testContact.id);
    expect(contact.email).toBe('first@test.com');
  });
}); 