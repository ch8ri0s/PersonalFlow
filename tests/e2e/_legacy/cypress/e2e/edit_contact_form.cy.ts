// E2E test: Edit Contact via Edit Button

describe('Edit Contact via Edit Button', () => {
  it('should allow editing a contact via the edit form', () => {
    cy.visit('http://localhost:3000');
    cy.contains('Contacts').click();

    // Find the row for the contact and click the Edit button/icon (adjust selector as needed)
    cy.contains('Testy McTestface')
      .parent('tr')
      .within(() => {
        cy.contains(/edit/i).click();
      });

    // Change the last name in the form
    cy.get('input[name="last_name"]').clear().type('McTested');

    // Save the form
    cy.contains(/save|update/i).click();

    // Assert the updated name appears in the table
    cy.contains('Testy McTested').should('exist');
  });
});
