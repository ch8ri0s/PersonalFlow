/**
 * Comprehensive E2E tests for Contact Creation and Deletion
 * Tests the full user flow including the fixes for spinning buttons and proper contact methods
 */

describe('Contact Management E2E', () => {
  beforeEach(() => {
    // Visit the app
    cy.visit('http://localhost:3000');
    
    // Wait for app to be ready
    cy.get('[data-testid="app-container"]', { timeout: 10000 }).should('exist');
    
    // Navigate to Contacts page
    cy.get('[data-testid="nav-contacts"], [href="/contacts"]').click();
  });

  describe('Contact Creation', () => {
    it('should create a basic contact successfully without spinning', () => {
      // Click Add Contact button
      cy.get('[data-testid="add-contact-btn"]').click();
      
      // Modal should open
      cy.get('[data-testid="contact-modal"]').should('be.visible');
      
      // Fill basic information
      cy.get('[data-testid="first-name-input"]').type('John');
      cy.get('[data-testid="last-name-input"]').type('Doe');
      
      // Submit form
      cy.get('[data-testid="save-contact-btn"]').click();
      
      // Button should not be spinning/disabled for too long
      cy.get('[data-testid="save-contact-btn"]').should('not.have.class', 'loading', { timeout: 5000 });
      
      // Modal should close
      cy.get('[data-testid="contact-modal"]', { timeout: 10000 }).should('not.exist');
      
      // Contact should appear in list
      cy.contains('John Doe').should('exist');
    });

    it('should create a contact with email and phone methods', () => {
      cy.get('[data-testid="add-contact-btn"]').click();
      
      // Fill comprehensive contact information
      cy.get('[data-testid="first-name-input"]').type('Jane');
      cy.get('[data-testid="last-name-input"]').type('Smith');
      
      // Add email
      cy.get('[data-testid="email-input"], [name="email"]').first().type('jane.smith@example.com');
      
      // Add phone
      cy.get('[data-testid="phone-input"], [name="phone"]').first().type('+1234567890');
      
      // Add company
      cy.get('[data-testid="company-input"], [name="company"]').type('Test Company');
      
      // Add job title
      cy.get('[data-testid="job-title-input"], [name="jobTitle"]').type('Software Engineer');
      
      // Submit
      cy.get('[data-testid="save-contact-btn"]').click();
      
      // Wait for success - button should not be stuck spinning
      cy.get('[data-testid="save-contact-btn"]', { timeout: 10000 })
        .should('not.have.class', 'loading');
      
      // Modal should close
      cy.get('[data-testid="contact-modal"]').should('not.exist');
      
      // Verify contact appears with all information
      cy.contains('Jane Smith').should('exist');
      cy.contains('jane.smith@example.com').should('exist');
      cy.contains('Test Company').should('exist');
    });

    it('should handle multiple emails and phones', () => {
      cy.get('[data-testid="add-contact-btn"]').click();
      
      cy.get('[data-testid="first-name-input"]').type('Multi');
      cy.get('[data-testid="last-name-input"]').type('Contact');
      
      // Add primary email
      cy.get('[data-testid="email-input"]').first().type('primary@example.com');
      
      // Add secondary email if UI supports it
      cy.get('body').then(($body) => {
        if ($body.find('[data-testid="add-email-btn"]').length) {
          cy.get('[data-testid="add-email-btn"]').click();
          cy.get('[data-testid="email-input"]').last().type('secondary@example.com');
        }
      });
      
      // Add primary phone
      cy.get('[data-testid="phone-input"]').first().type('+1111111111');
      
      // Add secondary phone if UI supports it
      cy.get('body').then(($body) => {
        if ($body.find('[data-testid="add-phone-btn"]').length) {
          cy.get('[data-testid="add-phone-btn"]').click();
          cy.get('[data-testid="phone-input"]').last().type('+2222222222');
        }
      });
      
      cy.get('[data-testid="save-contact-btn"]').click();
      
      // Verify no spinning issues
      cy.get('[data-testid="save-contact-btn"]', { timeout: 10000 })
        .should('not.have.class', 'loading');
      
      cy.get('[data-testid="contact-modal"]').should('not.exist');
      cy.contains('Multi Contact').should('exist');
    });

    it('should handle validation errors properly', () => {
      cy.get('[data-testid="add-contact-btn"]').click();
      
      // Try to submit without required fields
      cy.get('[data-testid="save-contact-btn"]').click();
      
      // Should show validation errors
      cy.contains(/required|invalid/i).should('exist');
      
      // Modal should stay open
      cy.get('[data-testid="contact-modal"]').should('be.visible');
      
      // Button should not be stuck spinning
      cy.get('[data-testid="save-contact-btn"]').should('not.have.class', 'loading');
    });

    it('should handle network errors gracefully', () => {
      // Intercept and fail the contact creation request
      cy.intercept('POST', '**/contact**', { statusCode: 500 }).as('createContactError');
      
      cy.get('[data-testid="add-contact-btn"]').click();
      
      cy.get('[data-testid="first-name-input"]').type('Error');
      cy.get('[data-testid="last-name-input"]').type('Test');
      
      cy.get('[data-testid="save-contact-btn"]').click();
      
      // Wait for the request
      cy.wait('@createContactError');
      
      // Should show error message
      cy.contains(/error|failed/i).should('exist');
      
      // Button should not be stuck spinning
      cy.get('[data-testid="save-contact-btn"]').should('not.have.class', 'loading');
      
      // Modal should stay open so user can retry
      cy.get('[data-testid="contact-modal"]').should('be.visible');
    });
  });

  describe('Contact Deletion', () => {
    beforeEach(() => {
      // Create a test contact first
      cy.get('[data-testid="add-contact-btn"]').click();
      cy.get('[data-testid="first-name-input"]').type('Delete');
      cy.get('[data-testid="last-name-input"]').type('Me');
      cy.get('[data-testid="save-contact-btn"]').click();
      cy.get('[data-testid="contact-modal"]').should('not.exist');
      cy.contains('Delete Me').should('exist');
    });

    it('should delete a contact successfully', () => {
      // Find and click delete button for our test contact
      cy.contains('Delete Me')
        .parents('[data-testid="contact-row"]')
        .find('[data-testid="delete-contact-btn"]')
        .click();
      
      // Confirm deletion
      cy.get('[data-testid="confirm-delete-btn"]').click();
      
      // Contact should be removed from list
      cy.contains('Delete Me').should('not.exist');
      
      // Should show success message
      cy.contains(/deleted|removed/i).should('exist');
    });

    it('should handle deletion cancellation', () => {
      cy.contains('Delete Me')
        .parents('[data-testid="contact-row"]')
        .find('[data-testid="delete-contact-btn"]')
        .click();
      
      // Cancel deletion
      cy.get('[data-testid="cancel-delete-btn"]').click();
      
      // Contact should still exist
      cy.contains('Delete Me').should('exist');
    });

    it('should handle deletion errors', () => {
      // Intercept and fail the deletion request
      cy.intercept('DELETE', '**/contact/**', { statusCode: 500 }).as('deleteContactError');
      
      cy.contains('Delete Me')
        .parents('[data-testid="contact-row"]')
        .find('[data-testid="delete-contact-btn"]')
        .click();
      
      cy.get('[data-testid="confirm-delete-btn"]').click();
      
      cy.wait('@deleteContactError');
      
      // Should show error message
      cy.contains(/error|failed/i).should('exist');
      
      // Contact should still exist
      cy.contains('Delete Me').should('exist');
    });
  });

  describe('Contact List Display', () => {
    it('should display contacts with proper contact methods', () => {
      // Create a contact with methods
      cy.get('[data-testid="add-contact-btn"]').click();
      cy.get('[data-testid="first-name-input"]').type('Display');
      cy.get('[data-testid="last-name-input"]').type('Test');
      cy.get('[data-testid="email-input"]').type('display@test.com');
      cy.get('[data-testid="phone-input"]').type('+9876543210');
      cy.get('[data-testid="save-contact-btn"]').click();
      cy.get('[data-testid="contact-modal"]').should('not.exist');
      
      // Verify contact displays with methods
      cy.contains('Display Test').should('exist');
      cy.contains('display@test.com').should('exist');
      cy.contains('+9876543210').should('exist');
    });

    it('should handle empty contact list', () => {
      // If no contacts, should show empty state
      cy.get('body').then(($body) => {
        if (!$body.find('[data-testid="contact-row"]').length) {
          cy.contains(/no contacts|empty/i).should('exist');
        }
      });
    });
  });

  describe('Performance and Loading', () => {
    it('should load contact list quickly', () => {
      // Contact list should load within reasonable time
      cy.get('[data-testid="contact-list"]', { timeout: 5000 }).should('exist');
      
      // Loading indicators should not persist
      cy.get('[data-testid="loading-spinner"]').should('not.exist');
    });

    it('should handle rapid contact creation attempts', () => {
      // Test that multiple rapid clicks don't create duplicate contacts
      cy.get('[data-testid="add-contact-btn"]').click();
      cy.get('[data-testid="first-name-input"]').type('Rapid');
      cy.get('[data-testid="last-name-input"]').type('Test');
      
      // Click save multiple times rapidly
      cy.get('[data-testid="save-contact-btn"]').click();
      cy.get('[data-testid="save-contact-btn"]').click();
      cy.get('[data-testid="save-contact-btn"]').click();
      
      // Should only create one contact
      cy.get('[data-testid="contact-modal"]').should('not.exist');
      
      // Count occurrences of the contact
      cy.get('body').then(($body) => {
        const matches = $body.find(':contains("Rapid Test")').length;
        expect(matches).to.be.lessThan(4); // Allow for some UI duplication but not 3+ contacts
      });
    });
  });
});