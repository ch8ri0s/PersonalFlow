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
6. Update application to use Electron as the primary framework
7. Implement LLM agent capabilities using Transformers.js and LangChain.js
8. Add voice interaction with Web Speech API
9. Integrate TipTap for rich text editing in chat interface

---

## Phase 6: LLM Agent Capabilities Implementation

This phase focuses on implementing intelligent agent capabilities powered by local LLM models using Transformers.js and LangChain.js within an Electron environment, adding voice interaction capabilities with the Web Speech API, and providing a rich text interface using TipTap.

### A. Architecture and Foundation

35. **Set Up Electron with LLM Infrastructure:**
    - Refactor current application to use Electron as the primary framework for both UI and backend
    - Implement a `src/services/TransformersService.js` service to manage local model loading, inference, and resource optimization using Transformers.js
    - Add model download/update capabilities with version control and integrity verification
    - Implement a tiered approach with model selection based on user hardware capabilities
    - Reference: PRD Section "Intelligent AI Assistance"

```javascript
// Example implementation in TransformersService.js
const { pipeline, env } = require('@xenova/transformers');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

class TransformersService {
  constructor(settingsService) {
    this.settings = settingsService;
    this.modelPath = path.join(app.getPath('userData'), 'models');
    this.modelConfig = {
      mistral7bInstruct: {
        model: 'Xenova/mistral-7b-instruct-v0.2',
        task: 'text-generation',
        quantized: true
      },
      mistralSmall: {
        model: 'Xenova/mistral-small',
        task: 'text-generation',
        quantized: true
      }
    };
    this.pipeline = null;
    this.initialized = false;
    
    // Create models directory if it doesn't exist
    if (!fs.existsSync(this.modelPath)) {
      fs.mkdirSync(this.modelPath, { recursive: true });
    }
    
    // Set the transformers.js cache directory to our app's models folder
    env.cacheDir = this.modelPath;
  }

  async initialize() {
    if (this.initialized) return true;
    
    try {
      // Check available system memory
      const memInfo = this.getSystemMemory();
      const modelType = this.selectModelBasedOnHardware(memInfo);
      const config = this.modelConfig[modelType];
      
      console.log(`Initializing Transformers.js with model: ${config.model}`);
      
      // Create a text-generation pipeline with the selected model
      this.pipeline = await pipeline(config.task, config.model);
      
      this.initialized = true;
      return true;
    } catch (error) {
      console.error('Failed to initialize Transformers model:', error);
      // Set to fallback mode
      this.fallbackMode = true;
      return false;
    }
  }

  getSystemMemory() {
    // Use node's os module to get system memory info
    const os = require('os');
    const totalMemoryGB = os.totalmem() / (1024 * 1024 * 1024);
    const freeMemoryGB = os.freemem() / (1024 * 1024 * 1024);
    
    return {
      total: totalMemoryGB,
      free: freeMemoryGB,
      usage: (1 - freeMemoryGB / totalMemoryGB) * 100
    };
  }

  selectModelBasedOnHardware(memInfo) {
    // Choose appropriate model based on available memory
    if (memInfo.free > 4) {
      return 'mistral7bInstruct'; // Use larger model if more than 4GB free
    } else {
      return 'mistralSmall'; // Use smaller model for limited resources
    }
  }
  
  async generate(prompt, options = {}) {
    await this.initialize();
    
    if (this.fallbackMode) {
      return this.fallbackGeneration(prompt, options);
    }
    
    try {
      const output = await this.pipeline(prompt, {
        max_new_tokens: options.maxTokens || 1024,
        temperature: options.temperature || 0.7,
        top_p: options.topP || 0.95,
        do_sample: true,
        return_full_text: false
      });
      
      return output[0].generated_text;
    } catch (error) {
      console.error('Error generating text with Transformers.js:', error);
      return this.fallbackGeneration(prompt, options);
    }
  }
  
  async fallbackGeneration(prompt, options = {}) {
    // Implement fallback to cloud API if local generation fails
    console.log('Using fallback generation method');
    // This could use an already-implemented AIService that connects to cloud APIs
    return "I'm sorry, I couldn't process that locally. Please try again later or with a simpler query.";
  }
  
  // Additional methods for model management and inference...
}

module.exports = TransformersService;
```

36. **Create LangChain.js Agent Architecture:**
    - Develop a `src/agents/LangChainAgentService.js` class to manage agent functionality using LangChain.js
    - Implement agent task definition, chain construction, execution tracking, and error handling
    - Create a registry system for agent capabilities and task routing
    - Reference: PRD Section "Intelligent AI Assistance"

```javascript
// Example implementation in LangChainAgentService.js
const { LLMChain, PromptTemplate } = require('langchain/chains');
const { AgentExecutor, ZeroShotAgent } = require('langchain/agents');
const { BaseCallbackHandler } = require('langchain/callbacks');
const { Tool } = require('langchain/tools');
const { ChatOpenAI } = require('langchain/chat_models/openai');
const { initializeAgentExecutorWithOptions } = require('langchain/agents');
const { LLM } = require('langchain/llms/base');
const EventEmitter = require('events');

// Custom LLM class for Transformers.js integration with LangChain
class TransformersLLM extends LLM {
  constructor(transformersService, options = {}) {
    super(options);
    this.transformersService = transformersService;
    this.defaultOptions = options;
  }
  
  async _call(prompt, options) {
    const mergedOptions = {...this.defaultOptions, ...options};
    return this.transformersService.generate(prompt, mergedOptions);
  }
  
  _llmType() {
    return 'transformers_local';
  }
}

class AgentCallbackHandler extends BaseCallbackHandler {
  constructor(eventEmitter) {
    super();
    this.events = eventEmitter;
  }
  
  handleLLMStart(llm, prompts) {
    this.events.emit('llm:start', { llm, prompts });
  }
  
  handleLLMEnd(output) {
    this.events.emit('llm:end', { output });
  }
  
  handleToolStart(tool, input) {
    this.events.emit('tool:start', { tool, input });
  }
  
  handleToolEnd(output) {
    this.events.emit('tool:end', { output });
  }
  
  handleAgentAction(action) {
    this.events.emit('agent:action', { action });
  }
}

class LangChainAgentService {
  constructor(transformersService, databaseService, settingsService) {
    this.transformersService = transformersService;
    this.db = databaseService;
    this.settings = settingsService;
    this.events = new EventEmitter();
    this.tools = new Map();
    this.agents = new Map();
    this.taskQueue = [];
    this.isProcessing = false;
    
    // Set up the LLM from our transformers service
    this.llm = new TransformersLLM(transformersService, {
      temperature: 0.7,
      maxTokens: 1024
    });
    
    // Set up callback handler for events
    this.callbackHandler = new AgentCallbackHandler(this.events);
  }
  
  // Register event listener
  on(event, callback) {
    this.events.on(event, callback);
    return this;
  }
  
  // Register a tool that agents can use
  registerTool(name, description, func) {
    const tool = new Tool({
      name,
      description,
      func: async (input) => {
        try {
          return await func(input);
        } catch (error) {
          console.error(`Error in tool ${name}:`, error);
          return `Error using ${name}: ${error.message}`;
        }
      }
    });
    
    this.tools.set(name, tool);
    return this;
  }
  
  // Create an agent with specific tools
  async createAgent(agentId, description, toolNames = []) {
    // Get the requested tools
    const selectedTools = toolNames
      .map(name => this.tools.get(name))
      .filter(Boolean);
    
    if (selectedTools.length === 0) {
      throw new Error('No valid tools specified for agent');
    }
    
    // Create the agent executor
    const executor = await initializeAgentExecutorWithOptions(
      selectedTools,
      this.llm,
      {
        agentType: "zero-shot-react-description",
        verbose: true,
        maxIterations: 5,
        agentArgs: {
          prefix: `You are an AI assistant helping with a personal CRM system. ${description}`
        }
      }
    );
    
    this.agents.set(agentId, executor);
    return executor;
  }
  
  // Queue a task for execution by an agent
  async queueTask(agentId, task) {
    // Create task object
    const taskObj = {
      id: require('crypto').randomUUID(),
      agentId,
      task,
      status: 'queued',
      result: null,
      error: null,
      created: new Date()
    };
    
    this.taskQueue.push(taskObj);
    this.events.emit('task:queued', taskObj);
    
    // Start processing if not already running
    if (!this.isProcessing) {
      this.processQueue();
    }
    
    return taskObj.id;
  }
  
  // Process the task queue
  async processQueue() {
    if (this.isProcessing || this.taskQueue.length === 0) return;
    
    this.isProcessing = true;
    const task = this.taskQueue.shift();
    
    try {
      // Get the agent
      const agent = this.agents.get(task.agentId);
      if (!agent) {
        throw new Error(`Agent not found: ${task.agentId}`);
      }
      
      task.status = 'processing';
      this.events.emit('task:processing', task);
      
      // Run the agent with the task input
      const result = await agent.call(
        { input: task.task },
        [this.callbackHandler]
      );
      
      task.result = result.output;
      task.status = 'completed';
      this.events.emit('task:completed', task);
    } catch (error) {
      console.error(`Error processing task ${task.id}:`, error);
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
}

module.exports = LangChainAgentService;
```

### B. CSV/VCF Contact Import Agent

37. **Implement Contact Import Agent with LangChain:**
    - Create a `src/agents/ContactImportAgent.js` class that uses LangChain.js for processing contact files
    - Implement file detection, parsing, and intelligent field mapping for CSV and VCF formats
    - Add data normalization, validation, and duplicate detection capabilities
    - Reference: PRD Section "Secure Contact Management & Unlimited Notes"

```javascript
// Example implementation in ContactImportAgent.js
const fs = require('fs').promises;
const path = require('path');
const Papa = require('papaparse');
const { StructuredOutputParser } = require('langchain/output_parsers');
const { PromptTemplate } = require('langchain/prompts');

class ContactImportAgent {
  constructor(langChainService, contactService) {
    this.langChainService = langChainService;
    this.contactService = contactService;
    this.agentId = 'contact-import-agent';
    
    // Register tools for the agent
    this.registerTools();
    
    // Initialize the agent
    this.initializeAgent();
  }
  
  async registerTools() {
    // Register tools for working with contacts
    this.langChainService.registerTool(
      'detect_file_format',
      'Detects the format of a contact file (CSV or VCF) from its contents',
      async (filePath) => {
        return await this.detectFileFormat(filePath);
      }
    );
    
    this.langChainService.registerTool(
      'analyze_csv_headers',
      'Analyzes CSV headers and maps them to contact schema fields',
      async (input) => {
        const { csvHeaders, contactSchema } = JSON.parse(input);
        return await this.analyzeCSVHeaders(csvHeaders, contactSchema);
      }
    );
    
    this.langChainService.registerTool(
      'extract_vcard_data',
      'Extracts contact data from a VCF/vCard entry',
      async (vcardContent) => {
        return await this.extractVCardData(vcardContent);
      }
    );
    
    this.langChainService.registerTool(
      'save_contact',
      'Saves a contact to the database',
      async (contactData) => {
        const contact = JSON.parse(contactData);
        return await this.contactService.saveContact(contact);
      }
    );
  }
  
  async initializeAgent() {
    // Create the contact import agent with the registered tools
    await this.langChainService.createAgent(
      this.agentId,
      'You help with importing and processing contact files in CSV and VCF formats.',
      [
        'detect_file_format',
        'analyze_csv_headers',
        'extract_vcard_data',
        'save_contact'
      ]
    );
  }
  
  async importFile(filePath, options = {}) {
    const format = await this.detectFileFormat(filePath);
    
    if (format.format === 'csv') {
      return await this.processCSV(filePath, options);
    } else if (format.format === 'vcf') {
      return await this.processVCF(filePath, options);
    } else {
      throw new Error(`Unsupported file format: ${format.format || 'unknown'}`);
    }
  }
  
  async detectFileFormat(filePath) {
    const fileExtension = path.extname(filePath).toLowerCase();
    const fileContent = await fs.readFile(filePath, 'utf8');
    const sampleContent = fileContent.slice(0, 1000);
    
    // Basic format detection based on content and extension
    if (fileContent.trimStart().startsWith('BEGIN:VCARD') || fileExtension === '.vcf') {
      return { format: 'vcf', confidence: 0.99 };
    }
    
    if (fileContent.includes(',') && fileContent.includes('\n') || fileExtension === '.csv') {
      return { format: 'csv', confidence: 0.95, delimiter: this.detectDelimiter(fileContent) };
    }
    
    // Use LangChain for more complex detection
    const taskId = await this.langChainService.queueTask(
      this.agentId,
      `Determine the file format of this content sample:\n${sampleContent}\n\nRespond with JSON in the format: {"format": "csv"|"vcf"|"unknown", "confidence": 0.0-1.0, "delimiter": ","|";"|"tab" if format is csv}`
    );
    
    // Wait for task completion and get the result
    return new Promise((resolve, reject) => {
      const listener = (task) => {
        if (task.id !== taskId) return;
        
        if (task.status === 'completed') {
          try {
            const result = JSON.parse(task.result);
            this.langChainService.events.off('task:completed', listener);
            this.langChainService.events.off('task:failed', errorListener);
            resolve(result);
          } catch (error) {
            reject(new Error(`Invalid format detection result: ${error.message}`));
          }
        }
      };
      
      const errorListener = (task) => {
        if (task.id !== taskId) return;
        
        this.langChainService.events.off('task:completed', listener);
        this.langChainService.events.off('task:failed', errorListener);
        reject(new Error(`Format detection failed: ${task.error}`));
      };
      
      this.langChainService.events.on('task:completed', listener);
      this.langChainService.events.on('task:failed', errorListener);
    });
  }
  
  async processCSV(filePath, options = {}) {
    // Read CSV file
    const fileContent = await fs.readFile(filePath, 'utf8');
    
    // Parse CSV
    const { data } = Papa.parse(fileContent, {
      header: true,
      skipEmptyLines: true
    });
    
    if (data.length === 0) {
      throw new Error('No data found in CSV file');
    }
    
    // Get the headers from the first row
    const headers = Object.keys(data[0]);
    
    // Get contact schema for mapping
    const contactSchema = await this.contactService.getContactSchema();
    
    // Use LangChain to map headers to contact schema fields
    const headerMapping = await this.analyzeCSVHeaders(headers, contactSchema);
    
    // Process and import contacts
    const results = {
      total: data.length,
      imported: 0,
      skipped: 0,
      contacts: []
    };
    
    for (const row of data) {
      try {
        // Transform CSV row to contact object using the mapping
        const contact = this.transformRowToContact(row, headerMapping);
        
        // Validate contact
        if (this.validateContact(contact)) {
          // Save contact to database
          const savedContact = await this.contactService.saveContact(contact);
          results.contacts.push(savedContact);
          results.imported++;
        } else {
          results.skipped++;
        }
      } catch (error) {
        console.error('Error processing CSV row:', error);
        results.skipped++;
      }
    }
    
    return results;
  }
  
  async analyzeCSVHeaders(headers, contactSchema) {
    // Use LangChain to map CSV headers to contact schema fields
    const parser = StructuredOutputParser.fromNamesAndDescriptions({
      mapping: "A JSON object mapping CSV headers to contact schema fields",
    });
    
    const formatInstructions = parser.getFormatInstructions();
    
    const prompt = new PromptTemplate({
      template: `You are an assistant that maps CSV headers to contact schema fields.

CSV Headers:
{headers}

Contact Schema Fields:
{schemaFields}

Create a mapping from CSV headers to the appropriate contact schema fields.
If a header doesn't map to any schema field, map it to null.
{formatInstructions}`,
      inputVariables: ["headers", "schemaFields"],
      partialVariables: { formatInstructions },
    });
    
    const taskId = await this.langChainService.queueTask(
      this.agentId,
      await prompt.format({
        headers: JSON.stringify(headers),
        schemaFields: JSON.stringify(Object.keys(contactSchema))
      })
    );
    
    // Wait for task completion and get the result
    return new Promise((resolve, reject) => {
      const listener = (task) => {
        if (task.id !== taskId) return;
        
        if (task.status === 'completed') {
          try {
            const result = JSON.parse(task.result);
            this.langChainService.events.off('task:completed', listener);
            this.langChainService.events.off('task:failed', errorListener);
            resolve(result.mapping);
          } catch (error) {
            reject(new Error(`Invalid header mapping result: ${error.message}`));
          }
        }
      };
      
      const errorListener = (task) => {
        if (task.id !== taskId) return;
        
        this.langChainService.events.off('task:completed', listener);
        this.langChainService.events.off('task:failed', errorListener);
        reject(new Error(`Header mapping failed: ${task.error}`));
      };
      
      this.langChainService.events.on('task:completed', listener);
      this.langChainService.events.on('task:failed', errorListener);
    });
  }
  
  // Additional methods for VCF processing, validation, etc.
}

module.exports = ContactImportAgent;
```

38. **Create UI Components for Import Workflow with TipTap:**
    - Develop `public/components/ImportWizard.js` with multi-step UI for file selection, field mapping, validation, and confirmation
    - Add drag-and-drop functionality and progress indicators using Electron native capabilities
    - Implement preview functionality with TipTap for rich text display of sample data before import
    - Reference: PRD Section "User Flow"

```javascript
// Example implementation in ImportWizard.js (frontend component)
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { ProgressBar, Button, FileInput, Card, Tabs, Tab } from './ui-components';

// Function to communicate with Electron backend
const { ipcRenderer } = window.require('electron');

const ImportWizard = () => {
  const [currentStep, setCurrentStep] = useState(0);
  const [filePath, setFilePath] = useState('');
  const [fileFormat, setFileFormat] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [headerMapping, setHeaderMapping] = useState({});
  const [importResults, setImportResults] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef(null);
  
  // TipTap editor for preview
  const editor = useEditor({
    extensions: [
      StarterKit,
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableCell,
      TableHeader,
    ],
    content: '<p>Select a file to preview data</p>',
  });
  
  // File drag and drop
  const onDrop = useCallback((event) => {
    event.preventDefault();
    
    if (event.dataTransfer.files.length > 0) {
      const file = event.dataTransfer.files[0];
      handleFileSelection(file.path);
    }
  }, []);
  
  const handleFileSelection = async (path) => {
    setFilePath(path);
    setIsProcessing(true);
    
    try {
      // Detect file format via Electron IPC
      const format = await ipcRenderer.invoke('contact-import:detect-format', path);
      setFileFormat(format);
      
      // Get preview data
      const preview = await ipcRenderer.invoke('contact-import:preview', path, format);
      setPreviewData(preview);
      
      // Update TipTap editor with preview data
      updateEditorWithPreview(preview, format);
      
      // Move to next step
      setCurrentStep(1);
    } catch (error) {
      console.error('Error processing file:', error);
      // Show error notification
    } finally {
      setIsProcessing(false);
    }
  };
  
  const updateEditorWithPreview = (preview, format) => {
    if (!editor) return;
    
    if (format.format === 'csv') {
      // Create table for CSV data
      let content = '<table><thead><tr>';
      
      // Headers
      for (const header of preview.headers) {
        content += `<th>${header}</th>`;
      }
      content += '</tr></thead><tbody>';
      
      // Rows (sample data)
      for (const row of preview.rows) {
        content += '<tr>';
        for (const header of preview.headers) {
          content += `<td>${row[header] || ''}</td>`;
        }
        content += '</tr>';
      }
      
      content += '</tbody></table>';
      editor.commands.setContent(content);
    } else if (format.format === 'vcf') {
      // Create formatted display for VCF data
      let content = '<div>';
      
      for (const card of preview.cards) {
        content += `<div class="vcard-preview">
          <h3>${card.name || 'Contact'}</h3>
          <p><strong>Email:</strong> ${card.email || 'N/A'}</p>
          <p><strong>Phone:</strong> ${card.phone || 'N/A'}</p>
          <p><strong>Company:</strong> ${card.company || 'N/A'}</p>
        </div>`;
      }
      
      content += '</div>';
      editor.commands.setContent(content);
    }
  };
  
  const handleHeaderMapping = async () => {
    setIsProcessing(true);
    
    try {
      // Get contact schema
      const schema = await ipcRenderer.invoke('contact:get-schema');
      
      // Get mapping suggestion
      const mapping = await ipcRenderer.invoke('contact-import:analyze-headers', 
        previewData.headers, 
        schema
      );
      
      setHeaderMapping(mapping);
      setCurrentStep(2);
    } catch (error) {
      console.error('Error mapping headers:', error);
      // Show error notification
    } finally {
      setIsProcessing(false);
    }
  };
  
  const startImport = async () => {
    setIsProcessing(true);
    
    try {
      // Start the import process
      const results = await ipcRenderer.invoke('contact-import:import', 
        filePath, 
        fileFormat,
        headerMapping
      );
      
      setImportResults(results);
      setCurrentStep(3);
    } catch (error) {
      console.error('Error importing contacts:', error);
      // Show error notification
    } finally {
      setIsProcessing(false);
    }
  };
  
  // Render different steps based on currentStep
  const renderStep = () => {
    switch (currentStep) {
      case 0: // File selection
        return (
          <div 
            className="file-drop-area"
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
          >
            <FileInput
              ref={fileInputRef}
              onChange={(e) => handleFileSelection(e.target.files[0].path)}
              accept=".csv,.vcf"
            />
            <p>Drag & drop a CSV or VCF file here, or click to browse</p>
          </div>
        );
        
      case 1: // Preview data
        return (
          <>
            <div className="preview-container">
              <h3>File Preview</h3>
              <EditorContent editor={editor} />
            </div>
            <div className="action-buttons">
              <Button onClick={() => setCurrentStep(0)}>Back</Button>
              <Button primary onClick={handleHeaderMapping}>Continue</Button>
            </div>
          </>
        );
        
      case 2: // Mapping configuration
        return (
          <>
            <div className="mapping-container">
              <h3>Field Mapping</h3>
              {previewData && previewData.headers && (
                <table className="mapping-table">
                  <thead>
                    <tr>
                      <th>CSV Header</th>
                      <th>Maps To</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewData.headers.map(header => (
                      <tr key={header}>
                        <td>{header}</td>
                        <td>
                          <select
                            value={headerMapping[header] || ''}
                            onChange={(e) => {
                              setHeaderMapping({
                                ...headerMapping,
                                [header]: e.target.value || null
                              });
                            }}
                          >
                            <option value="">Not Used</option>
                            {/* Schema fields would be dynamically populated */}
                            <option value="full_name">Full Name</option>
                            <option value="email">Email</option>
                            <option value="phone">Phone</option>
                            <option value="company">Company</option>
                            <option value="job_title">Job Title</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="action-buttons">
              <Button onClick={() => setCurrentStep(1)}>Back</Button>
              <Button primary onClick={startImport}>Import Contacts</Button>
            </div>
          </>
        );
        
      case 3: // Import results
        return (
          <>
            <div className="results-container">
              <h3>Import Complete</h3>
              {importResults && (
                <>
                  <p>Successfully imported {importResults.imported} contacts.</p>
                  {importResults.skipped > 0 && (
                    <p>Skipped {importResults.skipped} contacts due to validation issues.</p>
                  )}
                </>
              )}
            </div>
            <div className="action-buttons">
              <Button onClick={() => setCurrentStep(0)}>Import Another File</Button>
              <Button primary onClick={() => window.close()}>Done</Button>
            </div>
          </>
        );
    }
  };
  
  return (
    <div className="import-wizard">
      <h2>Import Contacts</h2>
      <ProgressBar steps={4} currentStep={currentStep} />
      {isProcessing ? (
        <div className="processing-indicator">
          <p>Processing...</p>
          {/* Add loading spinner */}
        </div>
      ) : (
        renderStep()
      )}
    </div>
  );
};

export default ImportWizard;
```

39. **Integrate Import Agent with Web Speech API:**
    - Connect import wizard UI with the ContactImportAgent
    - Add voice commands for navigating through the import process using the Web Speech API
    - Implement real-time feedback for mapping quality and validation issues
    - Reference: App Flow Document: Contact Management

```javascript
// Example implementation for voice command integration
// Speech.js - Voice interaction utilities
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const SpeechGrammarList = window.SpeechGrammarList || window.webkitSpeechGrammarList;
const SpeechSynthesisUtterance = window.SpeechSynthesisUtterance || window.webkitSpeechSynthesisUtterance;

class SpeechService {
  constructor() {
    if (!SpeechRecognition) {
      console.warn('Speech recognition not supported in this browser');
      this.available = false;
      return;
    }
    
    this.available = true;
    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';
    
    this.grammarList = new SpeechGrammarList();
    this.synthesis = window.speechSynthesis;
    
    this.isListening = false;
    this.commands = new Map();
    
    // Set up recognition handlers
    this.recognition.onresult = this.handleResult.bind(this);
    this.recognition.onerror = this.handleError.bind(this);
    this.recognition.onend = this.handleEnd.bind(this);
  }
  
  // Add a voice command
  addCommand(phrase, callback) {
    this.commands.set(phrase.toLowerCase(), callback);
    
    // Update grammar
    const grammar = `#JSGF V1.0; grammar commands; public <command> = ${Array.from(this.commands.keys()).join(' | ')} ;`;
    const grammarList = new SpeechGrammarList();
    grammarList.addFromString(grammar, 1);
    this.recognition.grammars = grammarList;
    
    return this;
  }
  
  // Start listening for commands
  startListening() {
    if (!this.available || this.isListening) return;
    
    try {
      this.recognition.start();
      this.isListening = true;
      console.log('Started listening for voice commands');
    } catch (error) {
      console.error('Error starting speech recognition:', error);
    }
    
    return this;
  }
  
  // Stop listening
  stopListening() {
    if (!this.available || !this.isListening) return;
    
    try {
      this.recognition.stop();
      this.isListening = false;
      console.log('Stopped listening for voice commands');
    } catch (error) {
      console.error('Error stopping speech recognition:', error);
    }
    
    return this;
  }
  
  // Speak text
  speak(text, callback) {
    if (!this.available) return;
    
    // Create utterance
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    
    // Set up callback
    if (callback) {
      utterance.onend = callback;
    }
    
    // Speak
    this.synthesis.speak(utterance);
    
    return this;
  }
  
  // Handle speech recognition result
  handleResult(event) {
    const results = event.results;
    
    for (let i = event.resultIndex; i < results.length; i++) {
      const result = results[i];
      
      if (result.isFinal) {
        const transcript = result[0].transcript.trim().toLowerCase();
        console.log('Heard:', transcript);
        
        // Check for matching commands
        for (const [phrase, callback] of this.commands.entries()) {
          if (transcript.includes(phrase)) {
            callback(transcript);
            break;
          }
        }
      }
    }
  }
  
  // Handle speech recognition errors
  handleError(event) {
    console.error('Speech recognition error:', event.error);
    this.isListening = false;
  }
  
  // Handle speech recognition end
  handleEnd() {
    console.log('Speech recognition ended');
    this.isListening = false;
    
    // Restart if needed
    if (this.autoRestart) {
      this.startListening();
    }
  }
}

// Example usage in ImportWizard.js:
useEffect(() => {
  const speechService = new SpeechService();
  
  if (speechService.available) {
    // Add voice commands for import wizard
    speechService
      .addCommand('next step', () => {
        if (currentStep < 3) {
          handleNextStep();
          speechService.speak(`Moving to step ${currentStep + 2}`);
        }
      })
      .addCommand('previous step', () => {
        if (currentStep > 0) {
          setCurrentStep(currentStep - 1);
          speechService.speak(`Moving back to step ${currentStep}`);
        }
      })
      .addCommand('start import', () => {
        if (currentStep === 2) {
          startImport();
          speechService.speak('Starting import process');
        }
      })
      .addCommand('select file', () => {
        if (currentStep === 0 && fileInputRef.current) {
          fileInputRef.current.click();
          speechService.speak('Please select a file');
        }
      })
      .startListening();
    
    speechService.speak('Voice commands activated. You can say "next step", "previous step", "start import", or "select file".');
  }
  
  return () => {
    // Clean up
    if (speechService.available) {
      speechService.stopListening();
    }
  };
}, [currentStep]);
```

### C. LinkedIn Profile Enrichment Agent

40. **Implement LinkedIn Enrichment Agent with LangChain + Transformers.js:**
    - Create a `src/agents/LinkedInEnrichmentAgent.js` class utilizing LangChain for intelligent profile enrichment
    - Add search generation, profile identification, and data extraction capabilities
    - Implement privacy-focused scraping with rate limiting and data validation
    - Reference: PRD Section "LinkedIn Enrichment"

// Continue with remaining implementation details...
