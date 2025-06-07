// E2E test: Create Contact flow

describe('Create Contact Flow', () => {
  it('should allow a user to create a new contact and see it in the list', () => {
    // 1. Visit the app (adjust URL if running Electron or web build)
    cy.visit('http://localhost:3000');

    // 2. Navigate to Contacts page (if not default)
    cy.contains('Contacts').click();

    // 3. Click 'Add Contact' button
    cy.contains(/add contact/i).click();

    // 4. Fill out the form
    cy.get('input[name="first_name"]').type('Testy');
    cy.get('input[name="last_name"]').type('McTestface');
    cy.get('input[name="email"]').type('testy@example.com');
    cy.get('input[name="phone"]').type('123-456-7890');
    // Add more fields as needed

    // 5. Submit the form
    cy.contains(/save|create/i).click();

    // 6. Assert the new contact appears in the list
    cy.contains('Testy McTestface').should('exist');
    cy.contains('testy@example.com').should('exist');
  });
}); 