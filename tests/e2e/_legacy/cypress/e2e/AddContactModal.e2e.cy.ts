/**
 * Add Contact Modal - End-to-End Tests
 * Based on BDD specification: add-contact-modal-bdd-spec.md
 *
 * Tests complete user workflows across the entire application
 */

describe('Add Contact Modal - End-to-End Workflows', () => {
  beforeEach(() => {
    // Visit the app and ensure it's ready
    cy.visit('http://localhost:3000');
    cy.get('[data-testid="app-container"]', { timeout: 10000 }).should('exist');

    // Navigate to contacts page
    cy.get('[data-testid="nav-contacts"], [href="/contacts"]').click();
    cy.url().should('include', '/contacts');
  });

  describe('Modal Access and Opening', () => {
    it('should open modal from main navigation', () => {
      // BDD: Opening modal from main navigation
      cy.get('[data-testid="main-nav-add-button"]').click();
      cy.get('[data-testid="add-contact-option"]').click();

      cy.get('[data-testid="add-contact-modal"]').should('be.visible');
      cy.get('[data-testid="modal-title"]').should(
        'contain.text',
        'Add New Contact'
      );
      cy.get('[data-testid="create-contact-btn"]').should(
        'contain.text',
        'Create Contact'
      );

      // All fields should be empty
      cy.get('[data-testid="first-name-input"]').should('have.value', '');
      cy.get('[data-testid="last-name-input"]').should('have.value', '');
    });

    it('should open modal from contact list with proper focus', () => {
      // BDD: Quick add from contact list
      cy.get('[data-testid="add-contact-btn"]').click();

      cy.get('[data-testid="add-contact-modal"]')
        .should('be.visible')
        .should('have.class', 'animate-slide-up');

      // Background should be dimmed
      cy.get('[data-testid="modal-backdrop"]')
        .should('be.visible')
        .should('have.class', 'backdrop-blur-sm');

      // Focus should be on first name field
      cy.get('[data-testid="first-name-input"]').should('be.focused');
    });

    it('should open modal with prefilled data from Gmail suggestion', () => {
      // Mock Gmail suggestion data
      cy.window().then((win) => {
        win.localStorage.setItem(
          'gmail-suggestion',
          JSON.stringify({
            firstName: 'Sarah',
            lastName: 'Chen',
            email: 'sarah.chen@techcorp.com',
            company: 'TechCorp',
          })
        );
      });

      cy.get('[data-testid="gmail-suggestion-card"]')
        .first()
        .within(() => {
          cy.get('[data-testid="add-to-contacts-btn"]').click();
        });

      cy.get('[data-testid="add-contact-modal"]').should('be.visible');
      cy.get('[data-testid="gmail-badge"]').should('contain.text', 'Via Gmail');

      // Fields should be prefilled
      cy.get('[data-testid="first-name-input"]').should('have.value', 'Sarah');
      cy.get('[data-testid="last-name-input"]').should('have.value', 'Chen');
      cy.get('[data-testid="email-input"]')
        .first()
        .should('have.value', 'sarah.chen@techcorp.com');
      cy.get('[data-testid="company-input"]').should('have.value', 'TechCorp');

      // Email should be marked as verified
      cy.get('[data-testid="email-verified-badge"]').should('be.visible');
    });
  });

  describe('Core Contact Fields Interaction', () => {
    beforeEach(() => {
      cy.get('[data-testid="add-contact-btn"]').click();
    });

    it('should validate required fields and enable/disable create button', () => {
      // BDD: Fill in required contact information
      const createButton = cy.get('[data-testid="create-contact-btn"]');
      createButton.should('be.disabled');

      // Type first name - button should remain disabled
      cy.get('[data-testid="first-name-input"]').type('John');
      createButton.should('be.disabled');

      // Type last name - button should be enabled
      cy.get('[data-testid="last-name-input"]').type('Smith');
      createButton.should('be.enabled');

      // Required field indicators should turn green
      cy.get('[data-testid="first-name-required"]').should(
        'have.class',
        'text-green-500'
      );
      cy.get('[data-testid="last-name-required"]').should(
        'have.class',
        'text-green-500'
      );
    });

    it('should perform real-time email validation with visual feedback', () => {
      // BDD: Validate fields as user types
      const emailInput = cy.get('[data-testid="email-input"]').first();

      // Type partial email - no error should show
      emailInput.type('john@');
      cy.get('[data-testid="email-error"]').should('not.exist');

      // Complete with invalid email - error should appear
      emailInput.type('invalid');
      cy.get('[data-testid="email-error"]')
        .should('be.visible')
        .should('contain.text', 'Please enter a valid email address');
      cy.get('[data-testid="email-input"]')
        .first()
        .should('have.class', 'border-red-500');

      // Correct to valid email - error should disappear, success indicator should appear
      emailInput.clear().type('john@example.com');
      cy.get('[data-testid="email-error"]').should('not.exist');
      cy.get('[data-testid="email-success-icon"]').should('be.visible');
      cy.get('[data-testid="email-input"]')
        .first()
        .should('have.class', 'border-green-500');
    });

    it('should extract domain from email for company suggestion', () => {
      cy.get('[data-testid="email-input"]').first().type('sarah@techcorp.com');

      cy.get('[data-testid="company-input"]')
        .should('have.attr', 'placeholder')
        .and('include', 'TechCorp suggested from email');
    });

    it('should show proper field labeling and placeholder behavior', () => {
      const firstNameInput = cy.get('[data-testid="first-name-input"]');

      // Initially should show placeholder
      firstNameInput.should('have.attr', 'placeholder', 'First name');

      // When typing, placeholder should move to label
      firstNameInput.type('John');
      cy.get('[data-testid="first-name-label"]')
        .should('be.visible')
        .should('contain.text', 'First name');

      // Field should be highlighted
      firstNameInput.should('have.class', 'border-blue-500');
    });
  });

  describe('Multi-Value Fields Management', () => {
    beforeEach(() => {
      cy.get('[data-testid="add-contact-btn"]').click();
    });

    it('should manage multiple phone numbers with drag-and-drop reordering', function () {
      // BDD: Manage multiple phone numbers with drag-and-drop

      // Add first phone number
      cy.get('[data-testid="phone-input"]').first().type('+1-555-0123');

      // Add second phone number
      cy.get('[data-testid="add-phone-btn"]').click();
      cy.get('[data-testid="phone-input"]').should('have.length', 2);
      cy.get('[data-testid="phone-input"]').eq(1).type('+44 20 7946 0958');

      // Check formatting
      cy.get('[data-testid="phone-input"]')
        .first()
        .should('have.value', '+1 (555) 012-3123');
      cy.get('[data-testid="phone-input"]')
        .eq(1)
        .should('have.value', '+44 20 7946 0958');

      // First phone should be marked as primary
      cy.get('[data-testid="phone-primary-badge"]').should('have.length', 1);
      cy.get('[data-testid="phone-field"]')
        .first()
        .within(() => {
          cy.get('[data-testid="primary-badge"]').should('exist');
        });

      // Should see drag handles
      cy.get('[data-testid="phone-drag-handle"]').should('have.length', 2);

      // Perform drag and drop (simulate reordering)
      cy.get('[data-testid="phone-field"]').eq(1).trigger('dragstart');
      cy.get('[data-testid="phone-field"]')
        .first()
        .trigger('dragover')
        .trigger('drop');

      // Second phone should now be primary
      cy.get('[data-testid="phone-field"]')
        .first()
        .within(() => {
          cy.get('[data-testid="primary-badge"]').should('exist');
          cy.get('input').should('have.value', '+44 20 7946 0958');
        });
    });

    it('should manage email reordering with primary designation', () => {
      // BDD: Set primary email through reordering

      // Add multiple emails
      cy.get('[data-testid="email-input"]').first().type('work@company.com');
      cy.get('[data-testid="add-email-btn"]').click();
      cy.get('[data-testid="email-input"]').eq(1).type('personal@gmail.com');
      cy.get('[data-testid="add-email-btn"]').click();
      cy.get('[data-testid="email-input"]').eq(2).type('alternate@yahoo.com');

      // First email should be primary initially
      cy.get('[data-testid="email-field"]')
        .first()
        .within(() => {
          cy.get('[data-testid="primary-badge"]').should('exist');
        });

      // Drag second email to first position
      cy.get('[data-testid="email-field"]').eq(1).trigger('dragstart');
      cy.get('[data-testid="email-field"]')
        .first()
        .trigger('dragover')
        .trigger('drop');

      // personal@gmail.com should now be primary
      cy.get('[data-testid="email-field"]')
        .first()
        .within(() => {
          cy.get('input').should('have.value', 'personal@gmail.com');
          cy.get('[data-testid="primary-badge"]').should('exist');
        });

      // Should show toast notification
      cy.get('[data-testid="toast-notification"]')
        .should('be.visible')
        .should('contain.text', 'personal@gmail.com set as primary');
    });

    it('should manage meeting IDs with platform selection', () => {
      // BDD: Manage video conferencing IDs

      cy.get('[data-testid="add-meeting-id-btn"]').click();

      // Should show platform dropdown and ID field
      cy.get('[data-testid="meeting-platform-select"]').should('be.visible');
      cy.get('[data-testid="meeting-id-input"]').should('be.visible');
      cy.get('[data-testid="meeting-drag-handle"]').should('be.visible');

      // Select Zoom platform
      cy.get('[data-testid="meeting-platform-select"]').select('zoom');
      cy.get('[data-testid="meeting-id-input"]').type('123-456-7890');

      // ID should be validated for Zoom format
      cy.get('[data-testid="meeting-id-input"]').should(
        'have.class',
        'border-green-500'
      );

      // Add another meeting ID
      cy.get('[data-testid="add-meeting-id-btn"]').click();
      cy.get('[data-testid="meeting-platform-select"]')
        .eq(1)
        .select('google-meet');
      cy.get('[data-testid="meeting-id-input"]').eq(1).type('abc-defg-hij');

      // Should have two meeting IDs
      cy.get('[data-testid="meeting-id-field"]').should('have.length', 2);

      // First one should be marked as primary
      cy.get('[data-testid="meeting-id-field"]')
        .first()
        .within(() => {
          cy.get('[data-testid="primary-badge"]').should('exist');
        });
    });
  });

  describe('Company Autocomplete and Relationships', () => {
    beforeEach(() => {
      cy.get('[data-testid="add-contact-btn"]').click();

      // Mock company data
      cy.intercept('GET', '/api/companies/search*', {
        fixture: 'companies.json',
      }).as('searchCompanies');
    });

    it('should show company autocomplete with rich information', () => {
      // BDD: Select existing company with autocomplete

      const companyInput = cy.get('[data-testid="company-input"]');
      companyInput.type('Ac');

      cy.wait('@searchCompanies');

      // Should show autocomplete dropdown
      cy.get('[data-testid="company-autocomplete"]').should('be.visible');
      cy.get('[data-testid="company-option"]').should(
        'have.length.at.least',
        2
      );

      // Check rich preview information
      cy.get('[data-testid="company-option"]')
        .first()
        .within(() => {
          cy.get('[data-testid="company-name"]').should(
            'contain.text',
            'Acme Corp'
          );
          cy.get('[data-testid="company-preview"]').should(
            'contain.text',
            'acme.com • 500 employees'
          );
        });

      // Select company
      cy.get('[data-testid="company-option"]').first().click();
      companyInput.should('have.value', 'Acme Corp');
    });

    it('should allow creating new company inline', () => {
      // BDD: Add new company while creating contact

      // Mock empty search results
      cy.intercept('GET', '/api/companies/search*', []).as(
        'searchCompaniesEmpty'
      );

      const companyInput = cy.get('[data-testid="company-input"]');
      companyInput.type('NewStartup Inc');

      cy.wait('@searchCompaniesEmpty');

      // Should show create option
      cy.get('[data-testid="company-create-option"]').should('be.visible');
      cy.get('[data-testid="company-create-option"]').within(() => {
        cy.should('contain.text', 'Create company "NewStartup Inc"');
        cy.get('[data-testid="add-company-icon"]').should('exist');
      });

      // Select create option
      cy.get('[data-testid="company-create-option"]').click();

      // Should show title field
      cy.get('[data-testid="job-title-input"]')
        .should('be.visible')
        .should('have.attr', 'placeholder', 'Title at NewStartup Inc');

      cy.get('[data-testid="job-title-input"]').type('CTO');
      companyInput.should('have.value', 'NewStartup Inc');
    });
  });

  describe('LLM-Based Deduplication Workflows', () => {
    beforeEach(() => {
      cy.get('[data-testid="add-contact-btn"]').click();
    });

    it('should detect exact duplicate and show prevention modal', () => {
      // BDD: Prevent exact duplicate contact

      // Mock duplicate detection response
      cy.intercept('POST', '/api/contacts/check-duplicate', {
        isDuplicate: true,
        confidence: 100,
        matches: [
          {
            id: 'existing-contact',
            firstName: 'Jane',
            lastName: 'Doe',
            email: 'jane.doe@example.com',
            matchType: 'exact',
          },
        ],
      }).as('checkDuplicate');

      // Fill form with duplicate data
      cy.get('[data-testid="first-name-input"]').type('Jane');
      cy.get('[data-testid="last-name-input"]').type('Doe');
      cy.get('[data-testid="email-input"]')
        .first()
        .type('jane.doe@example.com');

      cy.get('[data-testid="create-contact-btn"]').click();

      cy.wait('@checkDuplicate');

      // Should show duplicate prevention modal
      cy.get('[data-testid="duplicate-modal"]').should('be.visible');
      cy.get('[data-testid="duplicate-modal-title"]').should(
        'contain.text',
        'Duplicate Contact Detected'
      );
      cy.get('[data-testid="duplicate-description"]').should(
        'contain.text',
        'This contact already exists:'
      );

      // Should show existing contact info
      cy.get('[data-testid="existing-contact-info"]').within(() => {
        cy.should('contain.text', 'Jane Doe');
        cy.should('contain.text', 'jane.doe@example.com');
      });

      // Should have action buttons
      cy.get('[data-testid="view-existing-btn"]').should('be.visible');
      cy.get('[data-testid="cancel-btn"]').should('be.visible');

      // Click view existing - should navigate to contact
      cy.get('[data-testid="view-existing-btn"]').click();
      cy.url().should('include', '/contacts/existing-contact');
    });

    it('should detect near duplicate and offer merge options', () => {
      // BDD: Intelligent near-duplicate detection

      // Mock similar contact detection
      cy.intercept('POST', '/api/contacts/check-duplicate', {
        isDuplicate: true,
        confidence: 85,
        matches: [
          {
            id: 'similar-contact',
            firstName: 'Jonathan',
            lastName: 'Smith',
            email: 'jon@company.com',
            phone: '+1-555-0100',
            matchType: 'similar',
          },
        ],
      }).as('checkDuplicateSimilar');

      // Fill form with similar data
      cy.get('[data-testid="first-name-input"]').type('Jon');
      cy.get('[data-testid="last-name-input"]').type('Smith');
      cy.get('[data-testid="email-input"]')
        .first()
        .type('jonathan.smith@company.com');
      cy.get('[data-testid="phone-input"]').first().type('555.0100');

      cy.get('[data-testid="create-contact-btn"]').click();

      cy.wait('@checkDuplicateSimilar');

      // Should show merge suggestion modal
      cy.get('[data-testid="merge-modal"]').should('be.visible');
      cy.get('[data-testid="merge-modal-title"]').should(
        'contain.text',
        'Possible Duplicate Detected'
      );

      // Should show similar contact info
      cy.get('[data-testid="similar-contact-info"]').should(
        'contain.text',
        'Jonathan Smith (jon@company.com)'
      );

      // Should show new information to add
      cy.get('[data-testid="new-information"]').within(() => {
        cy.should('contain.text', 'New information to add:');
        cy.should('contain.text', '• Email: jonathan.smith@company.com');
      });

      // Should have merge options
      cy.get('[data-testid="merge-contacts-btn"]').should('be.visible');
      cy.get('[data-testid="create-separate-btn"]').should('be.visible');
      cy.get('[data-testid="cancel-btn"]').should('be.visible');
    });

    it('should allow configuration of deduplication sensitivity', () => {
      // This would be tested in settings, but we can verify the prompt is configurable
      cy.get('[data-testid="modal-close-btn"]').click();

      // Navigate to settings
      cy.get('[data-testid="nav-settings"]').click();
      cy.get('[data-testid="contact-management-section"]').click();
      cy.get('[data-testid="configure-duplicate-detection-btn"]').click();

      // Should show LLM prompt editor
      cy.get('[data-testid="llm-prompt-editor"]').should('be.visible');
      cy.get('[data-testid="current-prompt"]').should(
        'contain.text',
        'Analyze these contacts for duplicates'
      );

      // Should allow editing
      cy.get('[data-testid="prompt-textarea"]').type(
        '\n- Consider middle names and initials'
      );
      cy.get('[data-testid="save-test-btn"]').click();

      // Should allow testing
      cy.get('[data-testid="test-section"]').should('be.visible');
    });
  });

  describe('Responsive Design and Accessibility', () => {
    it('should adapt layout to different screen sizes', () => {
      // BDD: Modal adapts to screen size

      cy.get('[data-testid="add-contact-btn"]').click();

      // Desktop (1920px) - should show 3-column layout
      cy.viewport(1920, 1080);
      cy.get('[data-testid="modal-layout"]').should(
        'have.class',
        'grid-cols-3'
      );
      cy.get('[data-testid="basic-info-column"]').should('be.visible');
      cy.get('[data-testid="contact-methods-column"]').should('be.visible');
      cy.get('[data-testid="professional-column"]').should('be.visible');

      // Tablet (768px) - should show 2-column layout
      cy.viewport(768, 1024);
      cy.get('[data-testid="modal-layout"]').should(
        'have.class',
        'grid-cols-2'
      );

      // Mobile (375px) - should show single column
      cy.viewport(375, 667);
      cy.get('[data-testid="modal-layout"]').should(
        'have.class',
        'grid-cols-1'
      );
      cy.get('[data-testid="modal-actions"]').should(
        'have.class',
        'sticky bottom-0'
      );

      // Should be scrollable
      cy.get('[data-testid="modal-content"]').should(
        'have.css',
        'overflow-y',
        'auto'
      );
    });

    it('should support keyboard navigation and screen readers', () => {
      cy.get('[data-testid="add-contact-btn"]').click();

      // Should be able to navigate with Tab
      cy.get('body').tab();
      cy.focused().should('have.attr', 'data-testid', 'first-name-input');

      cy.focused().tab();
      cy.focused().should('have.attr', 'data-testid', 'last-name-input');

      // Should have proper ARIA labels
      cy.get('[data-testid="first-name-input"]').should(
        'have.attr',
        'aria-label',
        'First name, required field'
      );

      cy.get('[data-testid="add-contact-modal"]')
        .should('have.attr', 'role', 'dialog')
        .should('have.attr', 'aria-labelledby', 'modal-title');

      // Should support Escape key to close
      cy.get('body').type('{esc}');
      cy.get('[data-testid="add-contact-modal"]').should('not.exist');
    });

    it('should maintain dark mode consistency', () => {
      // Switch to dark mode
      cy.get('[data-testid="theme-toggle"]').click();
      cy.get('html').should('have.class', 'dark');

      cy.get('[data-testid="add-contact-btn"]').click();

      // Check dark mode styling
      cy.get('[data-testid="modal-backdrop"]')
        .should('have.css', 'background-color')
        .and('match', /rgba?\(26, 26, 26/); // #1a1a1a

      cy.get('[data-testid="add-contact-modal"]')
        .should('have.css', 'background-color')
        .and('match', /rgba?\(45, 45, 45/); // #2d2d2d

      cy.get('[data-testid="first-name-input"]')
        .should('have.css', 'background-color')
        .and('match', /rgba?\(58, 58, 58/); // #3a3a3a

      // Text should be white
      cy.get('[data-testid="modal-title"]')
        .should('have.css', 'color')
        .and('match', /rgba?\(255, 255, 255/);

      // Transitions should be smooth
      cy.get('[data-testid="add-contact-modal"]').should(
        'have.css',
        'transition-duration',
        '0.3s'
      );
    });
  });

  describe('Success Workflows and Performance', () => {
    beforeEach(() => {
      cy.get('[data-testid="add-contact-btn"]').click();
    });

    it('should complete successful contact creation with proper feedback', () => {
      // BDD: Create contact with success feedback

      // Mock successful creation
      cy.intercept('POST', '/api/contacts', {
        success: true,
        data: { id: 'new-contact-id', firstName: 'John', lastName: 'Smith' },
      }).as('createContact');

      // Fill required fields
      cy.get('[data-testid="first-name-input"]').type('John');
      cy.get('[data-testid="last-name-input"]').type('Smith');

      const createButton = cy.get('[data-testid="create-contact-btn"]');
      createButton.click();

      // Should show loading state
      createButton.should('have.class', 'loading');

      cy.wait('@createContact');

      // Should show success toast
      cy.get('[data-testid="success-toast"]')
        .should('be.visible')
        .should('contain.text', '✓ Contact created successfully')
        .should('contain.text', 'John Smith added to contacts');

      // Modal should close with animation
      cy.get('[data-testid="add-contact-modal"]').should(
        'have.class',
        'animate-fade-out'
      );

      // Should return to contacts list
      cy.url().should('include', '/contacts');

      // New contact should appear at top
      cy.get('[data-testid="contact-row"]')
        .first()
        .should('contain.text', 'John Smith');
    });

    it('should support batch contact creation workflow', () => {
      // BDD: Keep modal open for multiple entries

      // Fill first contact
      cy.get('[data-testid="first-name-input"]').type('John');
      cy.get('[data-testid="last-name-input"]').type('Smith');

      // Check "Add another contact"
      cy.get('[data-testid="add-another-checkbox"]').check();

      // Mock successful creation
      cy.intercept('POST', '/api/contacts', {
        success: true,
        data: { id: 'contact-1', firstName: 'John', lastName: 'Smith' },
      }).as('createContact1');

      cy.get('[data-testid="create-contact-btn"]').click();

      cy.wait('@createContact1');

      // Should show success message briefly
      cy.get('[data-testid="success-toast"]').should('be.visible');

      // Modal should remain open but cleared
      cy.get('[data-testid="add-contact-modal"]').should('be.visible');
      cy.get('[data-testid="first-name-input"]').should('have.value', '');
      cy.get('[data-testid="last-name-input"]').should('have.value', '');

      // Should show batch indicator
      cy.get('[data-testid="batch-indicator"]').should(
        'contain.text',
        'Contact 2 of batch'
      );

      // Checkbox should remain checked
      cy.get('[data-testid="add-another-checkbox"]').should('be.checked');

      // Focus should return to first name
      cy.get('[data-testid="first-name-input"]').should('be.focused');
    });

    it('should measure and maintain performance benchmarks', () => {
      // Performance: Modal load time under 200ms
      const startTime = Date.now();

      cy.get('[data-testid="add-contact-modal"]').should('be.visible');

      cy.then(() => {
        const loadTime = Date.now() - startTime;
        expect(loadTime).to.be.lessThan(200);
      });

      // Performance: Field validation under 100ms
      const validationStart = Date.now();
      cy.get('[data-testid="email-input"]').first().type('test@example.com');

      cy.get('[data-testid="email-success-icon"]').should('be.visible');

      cy.then(() => {
        const validationTime = Date.now() - validationStart;
        expect(validationTime).to.be.lessThan(100);
      });
    });
  });

  describe('Integration with External Services', () => {
    beforeEach(() => {
      cy.get('[data-testid="add-contact-btn"]').click();
    });

    it('should integrate with Gmail for contact enhancement', () => {
      // BDD: Enhance contact from Gmail data

      // Mock Gmail enhancement data
      cy.intercept('GET', '/api/gmail/enhance-contact*', {
        fullName: 'John CEO Smith',
        phone: '+1-555-0200',
        recentEmailCount: 15,
      }).as('gmailEnhance');

      // Fill contact with Gmail email
      cy.get('[data-testid="first-name-input"]').type('John');
      cy.get('[data-testid="last-name-input"]').type('Smith');
      cy.get('[data-testid="email-input"]').first().type('ceo@techstartup.com');

      // Trigger Gmail enhancement
      cy.get('[data-testid="email-input"]').first().blur();

      cy.wait('@gmailEnhance');

      // Should show enhancement suggestion
      cy.get('[data-testid="enhancement-suggestion"]').should('be.visible');
      cy.get('[data-testid="enhancement-suggestion"]').within(() => {
        cy.should('contain.text', 'Additional information found from Gmail:');
        cy.should('contain.text', '• Phone: +1-555-0200');
        cy.should('contain.text', '• Recent activity: 15 emails');
      });

      // Should have action buttons
      cy.get('[data-testid="apply-all-btn"]').should('be.visible');
      cy.get('[data-testid="review-each-btn"]').should('be.visible');
      cy.get('[data-testid="dismiss-btn"]').should('be.visible');
    });

    it('should integrate with LinkedIn for profile enrichment', () => {
      // BDD: Enrich via LinkedIn URL

      // Mock LinkedIn data
      cy.intercept('GET', '/api/linkedin/profile*', {
        company: 'LinkedIn Current Company',
        title: 'Software Engineer',
        profilePhoto: 'https://linkedin.com/photo.jpg',
      }).as('linkedinEnrich');

      const linkedinInput = cy.get('[data-testid="linkedin-input"]');
      linkedinInput.type('https://linkedin.com/in/john-smith');
      linkedinInput.blur();

      // Should show fetch tooltip
      cy.get('[data-testid="linkedin-fetch-tooltip"]')
        .should('be.visible')
        .should('contain.text', 'Fetch LinkedIn data?');

      cy.get('[data-testid="linkedin-fetch-btn"]').click();

      // Should show loading indicator
      cy.get('[data-testid="linkedin-loading"]').should('be.visible');

      cy.wait('@linkedinEnrich');

      // Fields should be enriched with badges
      cy.get('[data-testid="company-input"]').should(
        'have.value',
        'LinkedIn Current Company'
      );
      cy.get('[data-testid="company-linkedin-badge"]')
        .should('be.visible')
        .should('contain.text', 'From LinkedIn');

      cy.get('[data-testid="job-title-input"]').should(
        'have.value',
        'Software Engineer'
      );
      cy.get('[data-testid="title-linkedin-badge"]')
        .should('be.visible')
        .should('contain.text', 'From LinkedIn');

      // Should show profile photo
      cy.get('[data-testid="profile-photo"]')
        .should('be.visible')
        .should('have.attr', 'src', 'https://linkedin.com/photo.jpg');
    });
  });

  describe('Error Handling and Edge Cases', () => {
    beforeEach(() => {
      cy.get('[data-testid="add-contact-btn"]').click();
    });

    it('should handle network errors gracefully with recovery options', () => {
      // BDD: Handle save failure gracefully

      // Mock network failure
      cy.intercept('POST', '/api/contacts', { forceNetworkError: true }).as(
        'networkError'
      );

      cy.get('[data-testid="first-name-input"]').type('John');
      cy.get('[data-testid="last-name-input"]').type('Smith');

      cy.get('[data-testid="create-contact-btn"]').click();

      cy.wait('@networkError');

      // Should show error modal
      cy.get('[data-testid="error-modal"]').should('be.visible');
      cy.get('[data-testid="error-title"]').should(
        'contain.text',
        'Unable to save contact'
      );
      cy.get('[data-testid="error-message"]').should(
        'contain.text',
        'Please check your connection and try again'
      );

      // Should have recovery options
      cy.get('[data-testid="retry-btn"]').should('be.visible');
      cy.get('[data-testid="save-draft-btn"]').should('be.visible');
      cy.get('[data-testid="cancel-btn"]').should('be.visible');

      // Test save draft functionality
      cy.get('[data-testid="save-draft-btn"]').click();

      cy.get('[data-testid="draft-saved-toast"]')
        .should('be.visible')
        .should('contain.text', 'Draft saved locally');

      // Modal should close
      cy.get('[data-testid="add-contact-modal"]').should('not.exist');

      // Should show draft indicator in contact list
      cy.get('[data-testid="draft-indicator"]').should('be.visible');
    });

    it('should show comprehensive validation summary for multiple errors', () => {
      // BDD: Show validation summary

      // Fill with invalid data
      cy.get('[data-testid="email-input"]').first().type('invalid-email');
      cy.get('[data-testid="phone-input"]').first().type('123');
      cy.get('[data-testid="linkedin-input"]').type('not-a-linkedin-url');

      cy.get('[data-testid="create-contact-btn"]').click();

      // Should scroll to first error
      cy.get('[data-testid="first-name-input"]').should('be.visible');

      // Should show all field errors
      cy.get('[data-testid="first-name-error"]').should(
        'contain.text',
        'First name is required'
      );
      cy.get('[data-testid="last-name-error"]').should(
        'contain.text',
        'Last name is required'
      );
      cy.get('[data-testid="email-error"]').should(
        'contain.text',
        'Invalid email format'
      );
      cy.get('[data-testid="phone-error"]').should(
        'contain.text',
        'Invalid phone number'
      );
      cy.get('[data-testid="linkedin-error"]').should(
        'contain.text',
        'Invalid LinkedIn URL format'
      );

      // Should show summary
      cy.get('[data-testid="validation-summary"]')
        .should('be.visible')
        .should('contain.text', 'Please fix 5 errors before saving');

      // Button should animate (shake)
      cy.get('[data-testid="create-contact-btn"]').should(
        'have.class',
        'animate-shake'
      );
    });

    it('should handle large datasets efficiently', () => {
      // Performance test with many fields

      // Add many emails (up to UI limit)
      for (let i = 0; i < 10; i++) {
        if (i > 0) cy.get('[data-testid="add-email-btn"]').click();
        cy.get('[data-testid="email-input"]')
          .eq(i)
          .type(`email${i}@example.com`);
      }

      // Add many phones
      for (let i = 0; i < 5; i++) {
        if (i > 0) cy.get('[data-testid="add-phone-btn"]').click();
        cy.get('[data-testid="phone-input"]').eq(i).type(`+155501234${i}`);
      }

      // Should remain responsive
      cy.get('[data-testid="first-name-input"]').type('John');
      cy.get('[data-testid="last-name-input"]').type('Smith');

      // Should handle large company autocomplete efficiently
      cy.intercept('GET', '/api/companies/search*', {
        fixture: 'large-companies.json', // 10k+ companies
      }).as('largeCompanySearch');

      cy.get('[data-testid="company-input"]').type('A');
      cy.wait('@largeCompanySearch');

      // Should use virtual scrolling for large lists
      cy.get('[data-testid="company-autocomplete"]')
        .should('be.visible')
        .should('have.attr', 'data-virtualized', 'true');

      const startTime = Date.now();
      cy.get('[data-testid="create-contact-btn"]').click();

      // Should complete validation within reasonable time even with many fields
      cy.get('[data-testid="success-toast"]', { timeout: 2000 }).should(
        'be.visible'
      );

      cy.then(() => {
        const totalTime = Date.now() - startTime;
        expect(totalTime).to.be.lessThan(1000); // Should complete under 1 second
      });
    });
  });
});
