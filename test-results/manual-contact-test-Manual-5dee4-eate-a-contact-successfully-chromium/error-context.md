# Test info

- Name: Manual Contact CRUD Test >> should create a contact successfully
- Location: /Users/olivier/Projects/PersonalFlow/tests/e2e/manual-contact-test.spec.ts:64:3

# Error details

```
Error: Timed out 5000ms waiting for expect(locator).toBeVisible()

Locator: locator('text=Test1750683648554 Contact5')
Expected: visible
Received: <element(s) not found>
Call log:
  - expect.toBeVisible with timeout 5000ms
  - waiting for locator('text=Test1750683648554 Contact5')

    at /Users/olivier/Projects/PersonalFlow/tests/e2e/manual-contact-test.spec.ts:228:57
```

# Test source

```ts
  128 |       console.log('App loaded with mock API');
  129 |       
  130 |       // Navigate to contacts
  131 |       await page.goto('http://localhost:3003/contacts');
  132 |       await page.waitForSelector('h1:has-text("Contacts")', { timeout: 10000 });
  133 |       console.log('Contacts page loaded');
  134 |       
  135 |       // Create contact
  136 |       const testContact = {
  137 |         firstName: `Test${Date.now()}`,
  138 |         lastName: `Contact${Math.floor(Math.random() * 1000)}`
  139 |       };
  140 |       
  141 |       console.log('Creating contact:', testContact);
  142 |       
  143 |       // Take screenshot before opening modal
  144 |       await page.screenshot({ path: 'test-results/before-modal.png' });
  145 |       
  146 |       await page.click('button:has-text("Add Contact")');
  147 |       await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
  148 |       console.log('Modal opened');
  149 |       
  150 |       // Take screenshot of modal
  151 |       await page.screenshot({ path: 'test-results/modal-opened.png' });
  152 |       
  153 |       await page.fill('#firstName', testContact.firstName);
  154 |       await page.fill('#lastName', testContact.lastName);
  155 |       console.log('Form filled');
  156 |       
  157 |       // Take screenshot of filled form
  158 |       await page.screenshot({ path: 'test-results/form-filled.png' });
  159 |       
  160 |       // Wait a bit to ensure form is ready
  161 |       await page.waitForTimeout(1000);
  162 |       
  163 |       // Click submit and wait for response
  164 |       await page.click('[role="dialog"] button[type="submit"]');
  165 |       console.log('Submit clicked');
  166 |       
  167 |       // Wait for either modal to close or error to appear
  168 |       try {
  169 |         await page.waitForSelector('[role="dialog"]', { state: 'hidden', timeout: 8000 });
  170 |         console.log('Modal closed successfully');
  171 |       } catch (error) {
  172 |         console.log('Modal did not close, checking for errors...');
  173 |         await page.screenshot({ path: 'test-results/submit-error.png' });
  174 |         
  175 |         // Check if there are any error messages
  176 |         const errorMessages = await page.locator('.error, [role="alert"], .text-red-500').count();
  177 |         console.log('Error messages found:', errorMessages);
  178 |         
  179 |         if (errorMessages > 0) {
  180 |           const errorText = await page.locator('.error, [role="alert"], .text-red-500').first().textContent();
  181 |           console.log('Error message:', errorText);
  182 |         }
  183 |         
  184 |         // Try to close the modal manually and continue
  185 |         await page.click('[role="dialog"] button:has-text("Cancel"), [role="dialog"] .close-button, [role="dialog"] [aria-label="Close"]').catch(() => {});
  186 |       }
  187 |       
  188 |       // Take screenshot after submission
  189 |       await page.screenshot({ path: 'test-results/after-submit.png' });
  190 |       
  191 |       // Wait a bit for the UI to update
  192 |       await page.waitForTimeout(2000);
  193 |       
  194 |       // Force a page refresh to trigger contact reload
  195 |       console.log('Refreshing contacts list...');
  196 |       await page.reload();
  197 |       await page.waitForSelector('h1:has-text("Contacts")', { timeout: 10000 });
  198 |       
  199 |       // Wait a bit more for data to load
  200 |       await page.waitForTimeout(1000);
  201 |       
  202 |       // Take screenshot after reload
  203 |       await page.screenshot({ path: 'test-results/after-reload.png' });
  204 |       
  205 |       // Check the contacts list
  206 |       const contactName = `${testContact.firstName} ${testContact.lastName}`;
  207 |       console.log('Looking for contact:', contactName);
  208 |       
  209 |       // Take final screenshot
  210 |       await page.screenshot({ path: 'test-results/final-contacts-list.png' });
  211 |       
  212 |       // Try multiple ways to find the contact
  213 |       const contactFound = await page.locator(`text=${contactName}`).count() > 0;
  214 |       console.log('Contact found in list:', contactFound);
  215 |       
  216 |       if (!contactFound) {
  217 |         // Check if we can find it by first name or last name separately
  218 |         const firstNameFound = await page.locator(`text=${testContact.firstName}`).count() > 0;
  219 |         const lastNameFound = await page.locator(`text=${testContact.lastName}`).count() > 0;
  220 |         console.log('First name found:', firstNameFound, 'Last name found:', lastNameFound);
  221 |         
  222 |         // Get all text content on the page to debug
  223 |         const pageText = await page.locator('body').textContent();
  224 |         console.log('Page contains firstName?', pageText?.includes(testContact.firstName));
  225 |         console.log('Page contains lastName?', pageText?.includes(testContact.lastName));
  226 |       }
  227 |       
> 228 |       await expect(page.locator(`text=${contactName}`)).toBeVisible();
      |                                                         ^ Error: Timed out 5000ms waiting for expect(locator).toBeVisible()
  229 |       console.log('Contact created successfully:', contactName);
  230 |       
  231 |     } finally {
  232 |       await browser.close();
  233 |     }
  234 |   });
  235 | });
```