# Implementation Plan for PersonalFlow CRM

This plan is organized into five phases: Environment Setup, Frontend Development, Backend Development, Integration, and Deployment. Each step is described with a single, clear action and includes document references.

---

## Phase 1: Environment Setup ✅

1. **Set Up Development Environment:** ✅
   - Install and configure Xcode for macOS development (for Desktop native app) as specified in the Tech Stack (frontend_native_mac).
   - Reference: PRD Overview / Tech Stack Document.

2. **Install React Native CLI:** ✅
   - Install React Native CLI to support mobile app development.
   - Reference: Tech Stack Document (react_native).

3. **Initialize Repository and Directory Structure:** ✅
   - Create main project directories: `/desktop`, `/mobile`, `/backend`, and `/shared` for common modules.
   - Initialize a Git repository with `main` and `dev` branches and set up branch protection.
   - Reference: PRD Section "Project Overview".

4. **Validation:** ✅
   - Run `xcodebuild -version` and `npx react-native --version` to confirm environment setup.

---

## Phase 2: Frontend Development

### A. Desktop (macOS and Windows)

5. **Create macOS Native App Project:** ✅
   - In `/desktop`, use Xcode to create a new SwiftUI project named `MacPersonalFlow.xcodeproj`.
   - Reference: PRD Section "Home Screen and Dashboard".

6. **Set Up Windows Desktop Application:** ✅
   - In `/desktop/WindowsPersonalFlow`, create a native/cross-platform project using your chosen toolkit for Windows (e.g., WinUI or a similar native framework).
   - Reference: Tech Stack Document (frontend_native_windows).

7. **Design Home Screen UI:** ✅
   - Develop the Home Screen with sections for recent contacts, follow-up reminders, and sync options. Create main UI file (`HomeView.swift` for macOS and equivalent for Windows).
   - Reference: App Flow Document: Home Screen.

8. **Implement Contact Listing Page:** ✅
   - Create a component for the contact listing view (e.g., `ContactsListView.swift` for macOS and its counterpart for Windows) with sorting and filtering capabilities.
   - Reference: PRD Section "Contacts Listing and Detailed Views".

8.1 **Implement Organization Feature:** 
   - Add an Organization tab next to Contacts in the main navigation.
   - Create UI components for organization listing, creation, editing, and viewing.
   - Implement a toggle in the creation modal to switch between contact and organization types.
   - Update contact creation/editing to allow association with organizations.
   - Reference: PRD Section "Contacts Listing and Detailed Views" and "Organization Management".

### B. Mobile (React Native)

9. **Initialize React Native Project:** ✅
   - Run `npx react-native init PersonalFlowMobile` in the `/mobile` directory.
   - Reference: Tech Stack Document (react_native).

10. **Create Mobile Home Screen:** ✅
    - In `/mobile/App.js` or an equivalent entry file, design a Home Screen displaying recent contacts, reminder alerts, and a sync shortcut.
    - Reference: PRD Section "Home Screen and Dashboard".

11. **Develop Contact Detail View:** ✅
    - Build a React Native component in `/mobile/components/ContactDetail.js` that shows detailed contact info and options to edit, add notes, or trigger LinkedIn enrichment.
    - Reference: PRD Section "Contacts Listing and Detailed Views".

11.1 **Develop Organization Feature for Mobile:**
    - Create React Native components for organization management (listing, detail view, creation, editing).
    - Update contact components to display organization information and allow selection during creation/editing.
    - Implement a toggle in creation forms to switch between contact and organization types.
    - Reference: PRD Section "Organization Management".

12. **Validation (Mobile and Desktop):** ✅
    - Build and run the desktop applications on respective simulators and run the mobile app using `npx react-native run-ios` and `npx react-native run-android` to check UI integrity.

---

## Phase 3: Backend Development

13. **Initialize Backend Project:** ✅
    - Create a new backend project folder `/backend` (language agnostic, e.g., Python).
    - Reference: PRD Section "Secure Contact Management & Unlimited Notes".

14. **Set Up Encrypted Local Database:** ✅
    - Configure and integrate DuckDB with AES-256 encryption. Create `src/services/DatabaseService.js` to manage the connection and automatic key management.
    - Implemented functions for encrypting/decrypting data, initializing schema, and CRUD operations.
    - Reference: PRD Section "Encrypted Data Storage and Secure Access".

15. **Implement Cloud Sync Service Module:** ✅
    - Created `src/services/SyncService.js` that supports secure data synchronization.
    - Implemented two-way sync with conflict resolution using last-write-wins strategy.
    - Added manual and configurable auto-sync options, sync status tracking, and device identification.
    - Implemented methods to handle secure upload and download of data with encryption/decryption handling.
    - Added subscription status checking and lock mechanism to prevent concurrent sync operations.
    - Reference: PRD Section "Syncing, Offline Mode, and Settings".

16. **Implement Settings Service:** ✅
    - Created `src/services/SettingsService.js` to manage application preferences.
    - Implemented functionality to load settings from database or file with fallback mechanisms.
    - Added support for storing encrypted sensitive settings and plaintext non-sensitive settings.
    - Provided methods to access, update, and reset user settings.
    - Reference: PRD Section "Syncing, Offline Mode, and Settings".

17. **Implement AI Integration Service:** ✅
    - Created `src/services/AIService.js` to handle AI integrations.
    - Implemented support for multiple AI providers: local Mistral, OpenAI, and Anthropic Claude.
    - Added methods for generating outreach templates and summarizing contact notes.
    - Provided fallback mechanisms in case of API failures.
    - Reference: PRD Section "Intelligent AI Assistance" and Q&A (AI Integration).

18. **Develop API for User Onboarding and Profile Management:**
    - Create endpoint `POST /api/v1/onboard` in `/backend/routes/onboard.py` to handle profile creation and biometric verification hint (integration with native biometric tools on client side).
    - Reference: PRD Section "Welcome and Onboarding".

19. **Develop API Endpoints for Contact Management:**
    - Create REST endpoints under `/backend/routes/contacts.py` for CRUD operations on contacts and unlimited notes.
    - Reference: PRD Section "Contacts Listing and Detailed Views".

19.1 **Implement Organization Service:**
    - Create `src/services/OrganizationService.js` to manage organizations in the database.
    - Implement CRUD operations for organizations.
    - Add methods to associate/disassociate contacts with organizations.
    - Update database schema to include organizations and contact-organization relationships.
    - Reference: PRD Section "Organization Management".

19.2 **Develop API Endpoints for Organization Management:**
    - Create REST endpoints under `/backend/routes/organizations.py` for CRUD operations on organizations.
    - Implement endpoints to retrieve contacts associated with a specific organization.
    - Add functionality to handle organization-contact relationships.
    - Reference: PRD Section "Organization Management".

20. **Implement LinkedIn Enrichment Endpoint:**
    - Create a manual trigger endpoint `GET /api/v1/enrich/:contactID` in `/backend/routes/enrichment.py` to perform scraping for designated profile details.
    - Reference: Q&A (LinkedIn Data Enrichment).

20.1 **Extend LinkedIn Enrichment for Organizations:**
    - Add functionality to enrich organization data from LinkedIn Company pages.
    - Create endpoint `GET /api/v1/enrich/organization/:organizationID` for organization enrichment.
    - Reference: Q&A (LinkedIn Data Enrichment).

21. **Integrate Stripe for Payment Processing:**
    - In `/backend/services/stripe_service.py`, integrate Stripe API for subscription-based cloud sync management.
    - Reference: Q&A (Subscription-Based Cloud Sync Service).

22. **Implement Reporting Dashboard API:**
    - Develop endpoint `GET /api/v1/reports` in `/backend/routes/reports.py` that aggregates metrics like communication frequency, time since last contact, and follow-up effectiveness.
    - Reference: Q&A (Reporting Dashboard Expectations).

22.1 **Extend Reporting Dashboard for Organizations:**
    - Add organization-specific metrics to the reporting endpoints.
    - Implement functionality to analyze contact engagement by organization.
    - Reference: Q&A (Reporting Dashboard Expectations).

23. **Validation (Backend):** ✅
    - Use Postman or curl to test endpoints (e.g., `curl -X POST http://localhost:5000/api/v1/onboard`) ensuring all API endpoints return expected results.

---

## Phase 4: Integration

24. **Integrate Frontend with Backend APIs (Desktop):**
    - In the desktop projects, add networking libraries (e.g., URLSession for macOS) and create services (e.g., `/shared/services/apiClient.swift`) to connect UI actions with backend endpoints (onboarding, contact CRUD, sync, AI assistance).
    - Reference: App Flow Document: Integrated AI Assistance.

24.1 **Integrate Organization APIs with Frontend (Desktop):**
    - Connect organization UI components with backend APIs for organization management.
    - Implement data flow for organization-contact relationships.
    - Reference: App Flow Document: Organization Management.

25. **Integrate Frontend with Backend APIs (Mobile):**
    - In the React Native project, use `fetch` or Axios in `/mobile/services/apiClient.js` to call endpoints for contacts, sync, enrichment, and AI features.
    - Reference: App Flow Document: Syncing and AI Integration.

25.1 **Integrate Organization APIs with Frontend (Mobile):**
    - Connect organization UI components in React Native with organization backend APIs.
    - Implement mobile-specific UI flows for organization management.
    - Reference: App Flow Document: Organization Management.

26. **Implement Conflict Resolution Notifications:**
    - In both desktop and mobile apps, add UI alerts that listen for conflict notifications from the sync API. Display user notifications for manual review when last-write-wins triggers a conflict.
    - Reference: PRD Section "Syncing, Offline Mode, and Settings".

26.1 **Extend Conflict Resolution for Organizations:**
    - Include organization data in the conflict resolution system.
    - Implement UI for resolving conflicts in organization-contact relationships.
    - Reference: PRD Section "Syncing, Offline Mode, and Settings".

27. **Integrate Biometric Authentication Controls:**
    - In desktop and mobile settings, integrate native biometric APIs to trigger device-supported biometric verification for secure access.
    - Reference: Q&A (Data Encryption and Biometric Verification).

28. **Validation (Integration):**
    - Simulate end-to-end flows: onboard a user, create/edit contact data, trigger LinkedIn enrichment, and verify AI-generated outreach, ensuring UI alerts display correctly for sync conflicts.
    - Test organization creation, contact association, and organization-specific features.

---

## Phase 5: Deployment

29. **Prepare Desktop App Packaging:**
    - Package the macOS app using Xcode Archive and create an installer package for Windows using the chosen native toolchain.
    - Reference: PRD Section "Cross-Platform Native Experience".

30. **Package Mobile Applications:**
    - Use React Native build tools to generate builds for both iOS (using Xcode for iOS) and Android (using Gradle) from the `/mobile` directory.
    - Reference: Tech Stack Document (react_native).

31. **Deploy Cloud Services (Backend and Sync):**
    - Set up server hosting for backend APIs (e.g., on a virtual machine or containerized environment) and configure the Stripe service in production mode. Document the server region and account IDs (if applicable).
    - Reference: Q&A (Subscription-Based Cloud Sync Service).

32. **Validation (Deployment):**
    - Run complete end-to-end tests across all platforms and verify data sync, encryption, AI functionality, and payment processing using Stripe's sandbox environment.
    - Test all organization features in the production environment.

---

## Additional Testing and QA

33. **Conduct Security and Privacy Audits:**
    - Test local encryption (AES-256) and secure key management in `src/services/DatabaseService.js` and verify biometric integration on devices.
    - Reference: PRD Section "Encrypted Data Storage and Secure Access".

34. **Perform User Acceptance Tests (UAT):**
    - Simulate user flows for contact management, organization management, follow-up reminders, reporting dashboard insights, and AI feature activation to ensure the user experience matches the simple and modern design.
    - Reference: PRD Overview and App Flow Document.

---

**Note:**
- For Next.js projects (if applicable in future web adaptations), ensure Next.js 14 is used in accordance with the guidelines from the tech stack. In this native/Cross-Platform implementation, however, we are leveraging Xcode for macOS and React Native for mobile platforms.
- IDE tools such as Cursor, Claude 3.7 Sonnet, and GPT o1 are to be utilized for AI-powered coding assistance during development.

This step-by-step plan addresses the core functionalities outlined in the PRD and Q&A while ensuring that both offline and cloud-based features, as well as AI integrations, are implemented with high data privacy and security.

## Progress Summary

### Completed ✅
1. Backend core services:
   - DatabaseService with encryption/decryption and schema initialization
   - SettingsService for managing user preferences and application settings
   - AIService for integrating with different AI models
   - SyncService for handling cloud synchronization with conflict resolution

### In Progress 🔄
1. Frontend development for desktop and mobile platforms
2. API endpoints for various features
3. Integration between frontend and backend components
4. Organization feature implementation

### Next Steps 🚀
1. Implement Organization feature in frontend and backend
2. Complete remaining API endpoints
3. Finalize the integration between frontend and backend
4. Implement conflict resolution notifications
5. Set up biometric authentication

---

## Phase 6: LLM Agent Capabilities Implementation

This phase focuses on implementing intelligent agent capabilities powered by local LLM models (primarily Mistral) to enhance the application with advanced automation features while maintaining data privacy.

### A. Architecture and Foundation

35. **Set Up Local LLM Infrastructure:**
    - Implement a `src/services/LocalLLMService.js` service to manage local model loading, inference, and resource optimization.
    - Add model download/update capabilities with version control and integrity verification.
    - Implement a tiered approach with model selection based on user hardware capabilities.
    - Reference: PRD Section "Intelligent AI Assistance".

```javascript
// Example implementation in LocalLLMService.js
class LocalLLMService {
  constructor(settingsService) {
    this.settings = settingsService;
    this.modelPath = path.join(app.getPath('userData'), 'models');
    this.modelConfig = {
      mistral7b: {
        fileName: 'mistral-7b-instruct-v0.2.Q4_K_M.gguf',
        url: 'https://huggingface.co/TheBloke/Mistral-7B-Instruct-v0.2-GGUF/resolve/main/mistral-7b-instruct-v0.2.Q4_K_M.gguf',
        contextSize: 4096,
        systemPrompt: 'You are an AI assistant helping with contact management tasks.'
      },
      manusSmall: {
        fileName: 'manus-small.gguf',
        url: '...',
        contextSize: 2048,
        systemPrompt: 'You are a helpful assistant for organizing contact information.'
      }
    };
    this.model = null;
    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;
    
    try {
      // Check available system resources
      const memInfo = await this.getSystemMemory();
      const modelType = this.selectModelBasedOnHardware(memInfo);
      
      // Ensure model file exists
      await this.ensureModelExists(modelType);
      
      // Initialize model using llama.cpp Node bindings
      const llamaCppPath = path.join(__dirname, '..', 'lib', 'llama-node');
      this.model = new LLama(llamaCppPath);
      
      const config = this.modelConfig[modelType];
      await this.model.load(path.join(this.modelPath, config.fileName), {
        contextSize: config.contextSize,
        threads: Math.max(1, require('os').cpus().length - 1),
        batchSize: 512
      });
      
      this.initialized = true;
      return true;
    } catch (error) {
      console.error('Failed to initialize LLM:', error);
      // Set to fallback mode
      this.fallbackMode = true;
      return false;
    }
  }

  async generate(prompt, options = {}) {
    await this.initialize();
    
    if (this.fallbackMode) {
      return this.fallbackGeneration(prompt, options);
    }
    
    const config = {
      maxTokens: options.maxTokens || 1024,
      temperature: options.temperature || 0.7,
      topP: options.topP || 0.95,
      stopSequences: options.stopSequences || ["</response>"]
    };
    
    try {
      const result = await this.model.generate({
        prompt: this.formatPrompt(prompt, options.systemPrompt),
        ...config
      });
      
      return this.parseResponse(result.text);
    } catch (error) {
      console.error('Error generating text with local model:', error);
      return this.fallbackGeneration(prompt, options);
    }
  }
  
  // Additional methods for model management and inference...
}
```

36. **Create Agent Base Architecture:**
    - Develop a `src/agents/AgentBase.js` class with common agent functionality and configuration.
    - Implement agent task definition, execution tracking, event emission, and error handling.
    - Create a registry system for agent capabilities and task routing.
    - Reference: PRD Section "Intelligent AI Assistance".

```javascript
// Example implementation in AgentBase.js
class AgentBase {
  constructor(llmService, dbService, settingsService) {
    this.llm = llmService;
    this.db = dbService;
    this.settings = settingsService;
    this.taskQueue = [];
    this.isProcessing = false;
    this.events = new EventEmitter();
  }
  
  // Register event listener
  on(event, callback) {
    this.events.on(event, callback);
    return this;
  }
  
  // Queue a task for processing
  async queueTask(taskDefinition) {
    const task = {
      id: crypto.randomUUID(),
      status: 'queued',
      created: new Date(),
      definition: taskDefinition,
      result: null,
      error: null
    };
    
    this.taskQueue.push(task);
    this.events.emit('task:queued', task);
    
    // Start processing if not already running
    if (!this.isProcessing) {
      this.processQueue();
    }
    
    return task.id;
  }
  
  // Process the task queue
  async processQueue() {
    if (this.isProcessing || this.taskQueue.length === 0) return;
    
    this.isProcessing = true;
    const task = this.taskQueue.shift();
    
    try {
      task.status = 'processing';
      this.events.emit('task:processing', task);
      
      // Execute the task
      task.result = await this.executeTask(task.definition);
      task.status = 'completed';
      
      this.events.emit('task:completed', task);
    } catch (error) {
      task.status = 'failed';
      task.error = error.message;
      this.events.emit('task:failed', task);
    } finally {
      this.isProcessing = false;
      
      // Continue processing the queue
      if (this.taskQueue.length > 0) {
        this.processQueue();
      }
    }
    
    return task;
  }
  
  // Execute a task (to be implemented by subclasses)
  async executeTask(taskDefinition) {
    throw new Error('Method not implemented');
  }
  
  // Helper function to get capabilities
  getCapabilities() {
    return {
      name: this.constructor.name,
      description: 'Base agent with no specific capabilities',
      supportedTasks: []
    };
  }
}
```

### B. CSV/VCF Contact Import Agent

37. **Implement Contact Import Agent:**
    - Create a `src/agents/ContactImportAgent.js` class that extends AgentBase for processing contact files.
    - Implement file detection, parsing, and intelligent field mapping for CSV and VCF formats.
    - Add data normalization, validation, and duplicate detection capabilities.
    - Reference: PRD Section "Secure Contact Management & Unlimited Notes".

```javascript
// Example implementation in ContactImportAgent.js
class ContactImportAgent extends AgentBase {
  constructor(llmService, dbService, contactService) {
    super(llmService, dbService);
    this.contactService = contactService;
  }
  
  getCapabilities() {
    return {
      name: 'ContactImportAgent',
      description: 'Imports and processes contact files in CSV and VCF formats',
      supportedTasks: ['process_csv', 'process_vcf', 'detect_format']
    };
  }
  
  async executeTask(task) {
    switch (task.type) {
      case 'process_csv':
        return this.processCSV(task.filePath, task.options);
      case 'process_vcf':
        return this.processVCF(task.filePath, task.options);
      case 'detect_format':
        return this.detectFileFormat(task.filePath);
      default:
        throw new Error(`Unsupported task type: ${task.type}`);
    }
  }
  
  async detectFileFormat(filePath) {
    // Read the first few lines to detect format
    const fileExtension = path.extname(filePath).toLowerCase();
    const fileContent = await fs.readFile(filePath, 'utf8', { maxBytes: 1024 });
    
    // Check for VCF signature
    if (fileContent.trimStart().startsWith('BEGIN:VCARD') || fileExtension === '.vcf') {
      return { format: 'vcf', confidence: 0.99 };
    }
    
    // Check for CSV-like structure
    if (fileContent.includes(',') && fileContent.includes('\n') || fileExtension === '.csv') {
      return { format: 'csv', confidence: 0.95, delimiter: this.detectDelimiter(fileContent) };
    }
    
    // Use LLM for more complex detection
    const formatAnalysis = await this.llm.generate({
      task: 'analyze_file_format',
      content: fileContent.slice(0, 500),
      options: {
        temperature: 0.1,
        maxTokens: 100
      }
    });
    
    return formatAnalysis;
  }
  
  async processCSV(filePath, options = {}) {
    // Read and parse CSV file
    const fileContent = await fs.readFile(filePath, 'utf8');
    const delimiter = options.delimiter || this.detectDelimiter(fileContent);
    const rows = this.parseCSV(fileContent, delimiter);
    
    if (rows.length === 0) {
      throw new Error('No data found in CSV file');
    }
    
    // Use LLM to analyze headers and map to our schema
    const headerMapping = await this.llm.generate({
      task: 'map_csv_headers',
      content: JSON.stringify(rows[0]),
      targetSchema: JSON.stringify(this.contactService.getContactSchema()),
      options: {
        temperature: 0.1,
        maxTokens: 500
      }
    });
    
    // Process header mapping
    const mapping = JSON.parse(headerMapping);
    
    // Transform data using the mapping
    const contacts = [];
    let skippedRows = 0;
    
    for (let i = 1; i < rows.length; i++) {
      try {
        const contact = this.transformRowToContact(rows[i], rows[0], mapping);
        
        // Validate essential fields
        if (this.validateContact(contact)) {
          contacts.push(contact);
        } else {
          skippedRows++;
        }
      } catch (error) {
        console.error(`Error processing row ${i}:`, error);
        skippedRows++;
      }
    }
    
    return {
      total: rows.length - 1,
      imported: contacts.length,
      skipped: skippedRows,
      contacts: contacts
    };
  }
  
  async processVCF(filePath, options = {}) {
    // Read VCF file
    const fileContent = await fs.readFile(filePath, 'utf8');
    const vcards = this.parseVCF(fileContent);
    
    if (vcards.length === 0) {
      throw new Error('No contact cards found in VCF file');
    }
    
    // Process each vCard
    const contacts = [];
    let skippedCards = 0;
    
    for (const vcard of vcards) {
      try {
        // Use LLM to extract structured data
        const contactData = await this.llm.generate({
          task: 'extract_contact_from_vcf',
          content: vcard,
          targetSchema: JSON.stringify(this.contactService.getContactSchema()),
          options: {
            temperature: 0.1,
            maxTokens: 500
          }
        });
        
        const contact = JSON.parse(contactData);
        
        // Validate essential fields
        if (this.validateContact(contact)) {
          contacts.push(contact);
        } else {
          skippedCards++;
        }
      } catch (error) {
        console.error('Error processing vCard:', error);
        skippedCards++;
      }
    }
    
    return {
      total: vcards.length,
      imported: contacts.length,
      skipped: skippedCards,
      contacts: contacts
    };
  }
  
  // Additional helper methods for parsing, validation, and transformation...
}
```

38. **Create UI Components for Import Workflow:**
    - Develop `public/components/ImportWizard.js` with multi-step UI for file selection, field mapping, validation, and confirmation.
    - Add drag-and-drop functionality and progress indicators.
    - Implement preview functionality to display sample data before import.
    - Reference: PRD Section "User Flow".

39. **Integrate Import Agent with Frontend:**
    - Connect import wizard UI with the ContactImportAgent.
    - Implement real-time feedback for mapping quality and validation issues.
    - Add options for handling duplicates and merging strategies.
    - Reference: App Flow Document: Contact Management.

### C. LinkedIn Profile Enrichment Agent

40. **Implement LinkedIn Enrichment Agent:**
    - Create a `src/agents/LinkedInEnrichmentAgent.js` class for intelligent profile enrichment.
    - Add search generation, profile identification, and data extraction capabilities.
    - Implement privacy-focused scraping with rate limiting and data validation.
    - Reference: PRD Section "LinkedIn Enrichment".

```javascript
// Example implementation in LinkedInEnrichmentAgent.js
class LinkedInEnrichmentAgent extends AgentBase {
  constructor(llmService, dbService, contactService) {
    super(llmService, dbService);
    this.contactService = contactService;
    this.scraperConfig = {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      delay: 2000, // ms between requests
      maxRetries: 3,
      timeout: 30000
    };
  }
  
  getCapabilities() {
    return {
      name: 'LinkedInEnrichmentAgent',
      description: 'Enhances contact profiles with data from LinkedIn',
      supportedTasks: ['enrich_contact', 'find_profile', 'extract_profile_data']
    };
  }
  
  async executeTask(task) {
    switch (task.type) {
      case 'enrich_contact':
        return this.enrichContact(task.contactId, task.options);
      case 'find_profile':
        return this.findLinkedInProfile(task.contact);
      case 'extract_profile_data':
        return this.extractProfileData(task.profileUrl, task.contact);
      default:
        throw new Error(`Unsupported task type: ${task.type}`);
    }
  }
  
  async enrichContact(contactId, options = {}) {
    // Retrieve contact from database
    const contact = await this.contactService.getContactById(contactId);
    if (!contact) {
      throw new Error(`Contact not found: ${contactId}`);
    }
    
    // Skip if we already have LinkedIn data and it's recent
    if (contact.linkedin_url && contact.linkedin_scraped_at) {
      const lastScraped = new Date(contact.linkedin_scraped_at);
      const daysSinceLastScrape = (Date.now() - lastScraped.getTime()) / (1000 * 60 * 60 * 24);
      
      if (daysSinceLastScrape < (options.refreshThreshold || 30)) {
        return { status: 'skipped', reason: 'recently_scraped', contact };
      }
    }
    
    // Generate optimal search query for LinkedIn
    const searchQuery = await this.llm.generate({
      task: 'create_linkedin_search',
      content: JSON.stringify({
        name: contact.full_name,
        company: contact.company,
        jobTitle: contact.job_title,
        email: contact.email
      }),
      options: {
        temperature: 0.3,
        maxTokens: 200
      }
    });
    
    // Find LinkedIn profile
    const profileResults = await this.searchLinkedIn(searchQuery.trim());
    
    // Use LLM to identify the correct profile from results
    const profileSelection = await this.llm.generate({
      task: 'identify_correct_profile',
      content: JSON.stringify({
        contact: {
          name: contact.full_name,
          company: contact.company,
          jobTitle: contact.job_title,
          email: contact.email
        },
        searchResults: profileResults
      }),
      options: {
        temperature: 0.1,
        maxTokens: 300
      }
    });
    
    const profileUrl = JSON.parse(profileSelection).profileUrl;
    if (!profileUrl) {
      return { status: 'failed', reason: 'no_profile_found', contact };
    }
    
    // Extract data from profile
    const profileData = await this.extractProfileData(profileUrl, contact);
    
    // Update contact with new information
    const updatedContact = await this.contactService.saveContact({
      ...contact,
      ...profileData,
      linkedin_url: profileUrl,
      linkedin_scraped_at: new Date().toISOString()
    });
    
    return {
      status: 'success',
      contact: updatedContact,
      changes: this.identifyChanges(contact, updatedContact)
    };
  }
  
  async searchLinkedIn(query) {
    // Implement search with appropriate headers and delays to avoid detection
    // This is a simplified implementation - real implementation would need more robust anti-detection measures
    
    // Apply rate limiting
    await this.applyRateLimit();
    
    try {
      const searchUrl = `https://www.google.com/search?q=site:linkedin.com/in/ ${encodeURIComponent(query)}`;
      const response = await fetch(searchUrl, {
        headers: {
          'User-Agent': this.scraperConfig.userAgent
        },
        timeout: this.scraperConfig.timeout
      });
      
      const html = await response.text();
      
      // Extract LinkedIn profile URLs from search results
      const profileUrls = this.extractLinkedInUrls(html);
      
      return profileUrls.map(url => ({
        url,
        title: this.extractTitleFromSearchResult(html, url)
      }));
    } catch (error) {
      console.error('Error searching LinkedIn profiles:', error);
      throw new Error(`LinkedIn search failed: ${error.message}`);
    }
  }
  
  async extractProfileData(profileUrl, contact) {
    // Apply rate limiting
    await this.applyRateLimit();
    
    try {
      // Fetch profile page with appropriate headers
      const response = await fetch(profileUrl, {
        headers: {
          'User-Agent': this.scraperConfig.userAgent
        },
        timeout: this.scraperConfig.timeout
      });
      
      const html = await response.text();
      
      // Use LLM to extract structured information from profile HTML
      const extractionResult = await this.llm.generate({
        task: 'extract_linkedin_data',
        content: JSON.stringify({
          profileHtml: html.substring(0, 15000), // First 15k chars to avoid token limits
          currentContact: contact
        }),
        options: {
          temperature: 0.1,
          maxTokens: 1000
        }
      });
      
      // Parse and validate extracted data
      const extractedData = JSON.parse(extractionResult);
      return this.validateExtractedData(extractedData);
    } catch (error) {
      console.error('Error extracting LinkedIn profile data:', error);
      throw new Error(`LinkedIn data extraction failed: ${error.message}`);
    }
  }
  
  // Additional helper methods for rate limiting, data extraction, etc.
}
```

41. **Create Enrichment UI Components:**
    - Develop `public/components/EnrichmentPanel.js` to display enrichment controls and progress.
    - Add visual indicators for data differences and update confirmations.
    - Implement batch enrichment capabilities for processing multiple contacts.
    - Reference: App Flow Document: Contact Management.

42. **Integrate Enrichment Agent with Frontend:**
    - Connect contact detail view with LinkedInEnrichmentAgent.
    - Add enrichment history and diff visualization for showing what changed.
    - Implement manual correction capabilities for enriched data.
    - Reference: App Flow Document: Contact Management.

### D. Organization Generation Agent

43. **Implement Organization Generation Agent:**
    - Create a `src/agents/OrganizationAgent.js` class for deriving organization data from email domains.
    - Add business intelligence capabilities to identify company details from domain names.
    - Implement batch processing for identifying organization patterns across contacts.
    - Reference: PRD Section "Organization Management".

```javascript
// Example implementation in OrganizationAgent.js
class OrganizationAgent extends AgentBase {
  constructor(llmService, dbService, organizationService, contactService) {
    super(llmService, dbService);
    this.organizationService = organizationService;
    this.contactService = contactService;
  }
  
  getCapabilities() {
    return {
      name: 'OrganizationAgent',
      description: 'Creates and manages organizations based on contact information',
      supportedTasks: ['create_from_email', 'batch_process', 'detect_duplicates']
    };
  }
  
  async executeTask(task) {
    switch (task.type) {
      case 'create_from_email':
        return this.createFromEmail(task.email, task.options);
      case 'batch_process':
        return this.batchProcessContacts(task.options);
      case 'detect_duplicates':
        return this.detectDuplicateOrganizations(task.options);
      default:
        throw new Error(`Unsupported task type: ${task.type}`);
    }
  }
  
  async createFromEmail(email, options = {}) {
    if (!email || !email.includes('@')) {
      throw new Error('Invalid email format');
    }
    
    const domain = email.split('@')[1];
    
    // Check if organization already exists for this domain
    const existingOrg = await this.organizationService.findByDomain(domain);
    if (existingOrg) {
      return { status: 'exists', organization: existingOrg };
    }
    
    // Gather additional context about the domain
    const domainContext = await this.gatherDomainContext(domain);
    
    // Generate organization profile from domain
    const orgProfileGeneration = await this.llm.generate({
      task: 'generate_organization_profile',
      content: JSON.stringify({
        domain,
        domainContext,
        options
      }),
      options: {
        temperature: 0.4,
        maxTokens: 800
      }
    });
    
    const orgProfile = JSON.parse(orgProfileGeneration);
    
    // Validate and enhance with additional data if available
    const validatedProfile = await this.validateOrganizationProfile(orgProfile, domain);
    
    // Generate a unique ID for the organization
    validatedProfile.id = validatedProfile.id || crypto.randomUUID();
    validatedProfile.domain = domain;
    validatedProfile.created_at = new Date().toISOString();
    validatedProfile.updated_at = new Date().toISOString();
    
    // Save new organization
    const savedOrg = await this.organizationService.saveOrganization(validatedProfile);
    
    return { status: 'created', organization: savedOrg };
  }
  
  async batchProcessContacts(options = {}) {
    // Get all contacts with email but no organization
    const contacts = await this.contactService.findContactsWithoutOrganization();
    
    if (contacts.length === 0) {
      return { status: 'complete', processed: 0, created: 0, message: 'No contacts found without organizations' };
    }
    
    // Group contacts by email domain
    const domainGroups = this.groupByDomain(contacts);
    
    const results = {
      total: contacts.length,
      processed: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      organizations: []
    };
    
    // Process each domain group
    for (const [domain, domainContacts] of Object.entries(domainGroups)) {
      try {
        // Create or get organization for domain
        const sampleEmail = domainContacts[0].email;
        const orgResult = await this.createFromEmail(sampleEmail, options);
        
        if (orgResult.organization) {
          // Associate contacts with the organization
          const updatePromises = domainContacts.map(contact => 
            this.contactService.updateContact({
              id: contact.id,
              organization_id: orgResult.organization.id,
              company: orgResult.organization.name
            })
          );
          
          await Promise.all(updatePromises);
          
          results.processed += domainContacts.length;
          results.organizations.push(orgResult.organization);
          
          if (orgResult.status === 'created') {
            results.created++;
          } else {
            results.updated++;
          }
        } else {
          results.skipped += domainContacts.length;
        }
      } catch (error) {
        console.error(`Error processing domain ${domain}:`, error);
        results.skipped += domainContacts.length;
      }
    }
    
    return results;
  }
  
  // Group contacts by email domain
  groupByDomain(contacts) {
    const domains = {};
    
    for (const contact of contacts) {
      if (!contact.email || !contact.email.includes('@')) continue;
      
      const domain = contact.email.split('@')[1];
      if (!domains[domain]) {
        domains[domain] = [];
      }
      
      domains[domain].push(contact);
    }
    
    return domains;
  }
  
  // Additional helper methods for domain analysis and validation...
}
```

44. **Create Organization Management UI:**
    - Develop `public/components/OrganizationGenerator.js` for visualizing domain-based organization creation.
    - Add batch processing interface with preview and confirmation steps.
    - Implement manual adjustment capabilities for generated organizations.
    - Reference: App Flow Document: Organization Management.

45. **Integrate Organization Agent with Frontend:**
    - Connect contact management flows with OrganizationAgent.
    - Add automatic suggestions for organization creation when adding new contacts.
    - Implement organization merging and relationship management.
    - Reference: App Flow Document: Organization Management.

### E. Agent System Integration

46. **Create Agent Management Service:**
    - Develop `src/services/AgentManagerService.js` to coordinate agent activities.
    - Implement agent discovery, registration, and capability management.
    - Add centralized logging, performance monitoring, and error reporting.
    - Reference: PRD Section "Intelligent AI Assistance".

47. **Implement System-wide Preferences:**
    - Update settings UI to include LLM agent configurations.
    - Add controls for model selection, privacy thresholds, and resource usage.
    - Implement agent activity dashboards and history views.
    - Reference: PRD Section "User Settings Management".

48. **Add Progressive Enhancement:**
    - Implement tiered functionality based on available hardware:
      - Basic tier: Rule-based processing without LLM
      - Standard tier: Local Mistral 7B (quantized)
      - Advanced tier: Optional cloud API connections
    - Add graceful fallback strategies when local model fails.
    - Reference: PRD Section "Intelligent AI Assistance".

49. **Validation (Agent System):**
    - Test end-to-end workflows for all agent use cases.
    - Benchmark performance on different hardware configurations.
    - Verify privacy protection and data security during agent operations.
    - Reference: "Known Issues & Potential Pitfalls".

---

Happy Coding!
