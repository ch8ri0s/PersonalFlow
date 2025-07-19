# Settings Panel - BDD Specification

## Overview
The Settings panel provides centralized configuration for PersonalFlow CRM with auto-save functionality and persistent storage in the production SQLite database.

## Feature: Settings Panel Management

### Background
```gherkin
Background:
  Given I am logged into PersonalFlow CRM
  And I navigate to the Settings page
```

## General Settings

### Feature: Language Selection

```gherkin
Scenario: Viewing current language setting
  Given I am in the General settings section
  Then I should see the current language displayed in a dropdown
  And the available options should be "English" and "Français"

Scenario: Changing application language
  Given I am in the General settings section
  And the current language is "English"
  When I select "Français" from the language dropdown
  Then the entire application interface should immediately switch to French
  And the change should be persisted to the database
  And I should not need to restart the application

Scenario: Language persistence across sessions
  Given I have previously set the language to "Français"
  When I close and reopen the application
  Then the interface should still be in French
```

### Feature: Pagination Settings

```gherkin
Scenario: Setting contacts per page
  Given I am in the General settings section
  When I select "20" from the "Contacts per page" dropdown
  Then the Contacts page should display 20 contacts per page
  And this preference should be saved automatically
  And the options should be: 5, 10, 20, 50, 100

Scenario: Setting companies per page
  Given I am in the General settings section
  When I select "50" from the "Companies per page" dropdown
  Then the Companies page should display 50 companies per page
  And this preference should be saved automatically
  And the options should be: 5, 10, 20, 50, 100
```

### Feature: Theme Selection

```gherkin
Scenario: Selecting light theme
  Given I am in the General settings section
  When I select "Light" from the Theme dropdown
  Then the application should immediately switch to light theme
  And the preference should be saved automatically

Scenario: Selecting dark theme
  Given I am in the General settings section
  When I select "Dark" from the Theme dropdown
  Then the application should immediately switch to dark theme
  And the preference should be saved automatically

Scenario: Selecting system theme
  Given I am in the General settings section
  When I select "System" from the Theme dropdown
  Then the application should follow the operating system's theme preference
  And the preference should be saved automatically
  And the theme should change when the system theme changes
```

## Sync Settings

### Feature: Cloud Synchronization (Future)

```gherkin
Scenario: Viewing cloud sync placeholder
  Given I am in the Sync settings section
  Then I should see "Cloud synchronization" marked as "Coming soon"
  And the feature should be disabled
```

## AI Settings

### Feature: AI Model Selection

```gherkin
Scenario: Selecting embedded AI model
  Given I am in the AI settings section
  When I select "Embedded" from the Model dropdown
  Then the local AI model should be activated
  And no API key field should be visible
  And the preference should be saved automatically

Scenario: Selecting OpenAI model
  Given I am in the AI settings section
  When I select "OpenAI" from the Model dropdown
  Then an API key input field should appear
  And I should see a placeholder "Enter your OpenAI API key"
  And the Save button should be disabled until a key is entered

Scenario: Saving OpenAI API key
  Given I have selected "OpenAI" as the AI model
  When I enter a valid API key "sk-..."
  And I click the "Save" button
  Then the API key should be securely stored in the encrypted database
  And the key should be masked as "sk-...****" in the UI
  And I should see a success message "API key saved successfully"

Scenario: Testing OpenAI connection
  Given I have entered an OpenAI API key
  When I click the "Test Connection" button
  Then the system should validate the API key
  And show either "Connection successful" or an error message
```

### Feature: Prompt Management

```gherkin
Scenario: Viewing AI prompts
  Given I am in the AI settings section
  When I click on "View/Edit Prompts"
  Then I should see a list of available AI prompts
  And each prompt should show its name and description
  And prompts should be categorized by function

Scenario: Editing an AI prompt
  Given I am viewing the AI prompts
  When I click "Edit" on a specific prompt
  Then a modal should open with the prompt template
  And I should be able to modify the prompt text
  And I should see a "Save" and "Cancel" button

Scenario: Saving prompt changes
  Given I am editing an AI prompt
  When I modify the prompt text
  And click "Save"
  Then the changes should be persisted
  And I should see a success message
  And the AI should use the updated prompt going forward

Scenario: Resetting prompts to defaults
  Given I have modified some prompts
  When I click "Reset to Defaults"
  And confirm the action
  Then all prompts should revert to their original templates
  And I should see a confirmation message
```

## Integration Settings

### Feature: Gmail Integration

```gherkin
Scenario: Connecting Gmail account
  Given I am in the Integration settings section
  And Gmail is not connected
  When I click the "Connect Gmail" button
  Then I should be redirected to Google OAuth
  And after successful authentication
  Then I should see "Gmail connected" with my email address
  And the button should change to "Disconnect"

Scenario: Viewing Gmail connection status
  Given Gmail is already connected
  When I view the Integration settings
  Then I should see my connected Gmail address
  And the last sync time
  And a "Disconnect" button

Scenario: Disconnecting Gmail
  Given Gmail is connected
  When I click the "Disconnect" button
  And confirm the disconnection
  Then Gmail should be disconnected
  And all Gmail tokens should be removed from secure storage
  And the button should change back to "Connect Gmail"
```

### Feature: Office365 Integration (Future)

```gherkin
Scenario: Viewing Office365 placeholder
  Given I am in the Integration settings section
  Then I should see "Office365" marked as "Coming soon"
  And the connect button should be disabled
```

## Privacy Settings

### Feature: Debug Trace Management

```gherkin
Scenario: Enabling debug traces
  Given I am in the Privacy settings section
  When I toggle "Send debug traces" to ON
  Then debug information should be included in error reports
  And the preference should be saved automatically
  And I should see a privacy notice about what data is collected

Scenario: Disabling debug traces
  Given debug traces are enabled
  When I toggle "Send debug traces" to OFF
  Then debug information should not be sent
  And the preference should be saved automatically
```

## Auto-save Functionality

### Feature: Automatic Setting Persistence

```gherkin
Scenario: Auto-saving setting changes
  Given I make any change to a setting
  Then the change should be saved automatically within 500ms
  And I should see a brief "Saved" indicator
  And no manual save action should be required

Scenario: Handling save failures
  Given the database is temporarily unavailable
  When I change a setting
  Then I should see an error message "Failed to save settings"
  And the UI should show the attempted change
  And the system should retry saving when the database is available

Scenario: Concurrent setting changes
  Given I rapidly change multiple settings
  Then all changes should be queued and saved
  And the final state should reflect all changes
  And no changes should be lost
```

## Data Persistence

### Feature: Settings Storage

```gherkin
Scenario: Verifying settings persistence
  Given I have customized various settings
  When I close and restart the application
  Then all settings should be restored to their previous values
  Including:
    | Setting Type | Example Value |
    | Language | Français |
    | Theme | Dark |
    | Contacts per page | 20 |
    | AI Model | OpenAI |
    | Debug traces | OFF |

Scenario: Settings encryption
  Given I have saved sensitive settings like API keys
  When I examine the SQLite database directly
  Then API keys should be encrypted
  And other non-sensitive settings should be readable
```

## Validation and Error Handling

### Feature: Input Validation

```gherkin
Scenario: Validating OpenAI API key format
  Given I am entering an OpenAI API key
  When I enter an invalid format key
  Then I should see an error "Invalid API key format"
  And the Save button should remain disabled

Scenario: Handling invalid pagination values
  Given I somehow input a non-standard pagination value
  Then the system should default to the nearest valid option
  And save the corrected value
```

## Settings Export/Import (Future Enhancement)

### Feature: Settings Backup

```gherkin
Scenario: Exporting settings
  Given I am in the Settings page
  When I click "Export Settings"
  Then a JSON file should be downloaded with all my preferences
  Excluding sensitive data like API keys

Scenario: Importing settings
  Given I have a settings export file
  When I click "Import Settings" and select the file
  Then compatible settings should be imported
  And I should see a summary of what was imported
  And incompatible settings should be skipped with warnings
```

## Technical Implementation Notes

### Database Storage
- Settings are stored in the `settings` table with key-value pairs
- Sensitive data (API keys) use the `encrypted` flag
- Auto-save debounced to 500ms to prevent excessive writes

### Setting Keys
```
language: en | fr
theme: light | dark | system
contactsPerPage: 5 | 10 | 20 | 50 | 100
companiesPerPage: 5 | 10 | 20 | 50 | 100
aiModel: embedded | openai
openaiApiKey: [encrypted]
debugTraces: true | false
gmailConnected: true | false
gmailEmail: user@gmail.com
customPrompts: {JSON object}
```

### Integration Points
- SettingsService for persistence
- i18n system for language changes
- ThemeManager for theme switching
- AIService for model selection
- GmailService for OAuth integration

### Error Handling
- Network failures: Queue changes for retry
- Invalid inputs: Client-side validation
- Database errors: User notification with retry option
- API key validation: Test connection before saving