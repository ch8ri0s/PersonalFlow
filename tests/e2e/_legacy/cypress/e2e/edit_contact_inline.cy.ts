// E2E test: Edit Contact via Inline Table Cell

describe('Edit Contact Inline', () => {
  it('should allow editing a contact email directly in the table', () => {
    cy.visit('http://localhost:3000');
    cy.contains('Contacts').click();

    // Find the row for the contact
    cy.contains('Testy McTestface')
      .parent('tr')
      .within(() => {
        // Double-click the email cell to edit (adjust selector as needed)
        cy.get('td').contains('testy@example.com').dblclick();
      });

    // Now the cell should be editable (input appears)
    cy.get('input[type="email"]').clear().type('testy+edited@example.com');
    // Save/confirm (could be Enter or a save button)
    cy.get('input[type="email"]').type('{enter}');

    // Assert the new email appears
    cy.contains('Testy McTestface')
      .parent('tr')
      .within(() => {
        cy.contains('testy+edited@example.com').should('exist');
      });
  });
});
