Authorize Gmail access
If you authorize Personal CRM to access your Gmail messages and Calendar, Personal CRM may:

Use the data to respond to your prompts, when appropriate (e.g. summarize my inbox)
You retain control of your Gmail data at all times:

We do not share your Gmail data with anyone
You can delete your conversations with Claude, which will also delete any Gmail data Claude used in that conversation
More details in our Help Center. If you click continue below, you’ll be redirected to Google to authorize your Gmail integration.

## Gmail Contact Suggestions - Gherkin Scenarios

### Scenario: Refreshing Gmail Suggestions

Scenario: Refresh suggestions to show new contacts
  Given I am on the Gmail Suggestions tab
  When I click the "Refresh" button
  Then the system scans Gmail and Calendar for recent or frequent senders
    And excludes contacts already added or blacklisted
    And shows up to 10 new suggestions sorted by relevance
    And each suggestion displays name, email, number of emails, and last interaction

### Scenario: Viewing contact details

Scenario: Open prefilled modal by clicking on a contact name
  Given I see a contact suggestion in the list
  When I click on the contact name
  Then the Add Contact modal opens
    And it is prefilled with the contact's available data

### Scenario: Adding a suggested contact

Scenario: Add a contact from the Gmail suggestion list
  Given I see a suggested contact
  When I click the "Add" button
  Then the Add Contact modal opens with the contact's data prefilled

Scenario: Confirm adding a contact
  Given the Add Contact modal is open
  When I confirm and save the contact
  Then the contact is added to my contact list
    And it is removed from the Gmail suggestion list
    And I see a prompt: "Contact added! Was this suggestion helpful?" with thumbs up/down

### Scenario: Rejecting a suggested contact

Scenario: Reject and blacklist a contact suggestion
  Given I see a suggested contact
  When I click the ❌ icon
  Then the contact is removed from the suggestion list
    And it is added to my local blacklist

Scenario: Undo rejection shortly after action
  Given I have just rejected a contact
  Then I see an "Undo" option for 5 seconds

### Scenario: Loading more Gmail suggestions

Scenario: Load more Gmail contact suggestions
  Given I have scrolled to the bottom of the suggestion list
  When I click "Load more"
  Then up to 10 additional suggestions are loaded and appended
    And my scroll position remains unchanged

### Scenario: Resetting the Gmail blacklist

Scenario: Reset the Gmail suggestion blacklist
  Given I have previously rejected one or more contacts
  When I click the "Reset Blacklist" button and confirm
  Then the blacklist is cleared
    And previously blacklisted contacts may appear again after the next refresh
    And I see a message: "Blacklist cleared. You may see previously dismissed suggestions."