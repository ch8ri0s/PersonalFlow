# Project Requirements Document: PersonalFlow CRM

## Project Overview

PersonalFlow CRM is a versatile tool designed for freelancers, consultants, and small teams who need a simple yet powerful way to manage personal and professional relationships. It helps users keep track of contacts, schedule follow-ups, and store detailed meeting notes and attachments. The application especially caters to those who value data privacy by running locally with an encrypted DuckDB database while offering a secure cloud sync option for multi-device access.

This tool is being built to eliminate the complexity of large-scale CRM systems by offering a streamlined, privacy-focused experience. The core objectives include seamless local data storage with strong encryption, effortless cross-device synchronization, and intelligent assistant features powered by integrated AI to generate outreach templates and summarize notes. Overall, success will be measured by user satisfaction in data privacy, ease of navigation, and improved contact management efficiency.

## In-Scope vs. Out-of-Scope

**In-Scope:**

*   Secure contact management, supporting unlimited notes and attachments.
*   Automated follow-up reminders with customizable notifications.
*   Manual LinkedIn data enrichment through scraping for key profile details (job title, company, work history, education, skills, profile picture).
*   Local offline functionality with complete data storage on-device.
*   Cloud synchronization for multi-device use using a subscription-based service integrated with Stripe for payment processing.
*   Built-in reporting dashboard that displays metrics like communication frequency, last-contact timestamps, and follow-up effectiveness.
*   Native desktop apps for Mac and Windows using cross-platform tools, and mobile apps via React Native.
*   Built-in data encryption using AES-256 with automated key management and device-supported biometric verification.
*   Integrated AI assistance using a local model (preferably Mistral) with the option to use external APIs such as GPT-4 or Claude for generating outreach templates and summarizing notes.

**Out-of-Scope:**

*   Complex role-based user permissions; all users have the same access rights.
*   Advanced integrations with calendars, emails, and LinkedIn beyond manual-triggered data enrichment (for future phases).
*   Extensive customization of the encryption process by users; encryption is managed automatically.
*   Deep automatic conflict resolution beyond basic “last-write-wins” with user notifications.

## User Flow

When a new user launches PersonalFlow CRM, they are immediately greeted with a simple onboarding process that explains the core functions such as contact management, secure storage, AI-powered insights, and synchronization options. During onboarding, the user will quickly create or confirm their profile, complete with minimal personal details and biometric verification through the device's native security features. Once onboard, users are introduced to the app’s secure, encrypted environment, giving them assurance about the privacy and integrity of their data.

After onboarding, users arrive at the home screen— the central hub of the application. From here, they can see quick links to recent contacts, upcoming follow-up reminders, and a dashboard providing key metrics. They can navigate effortlessly to a contacts listing page where all contacts are displayed with filtering options. By selecting a specific contact, users enter a detailed view where they can add or edit contact information, view meeting notes, attachments, and even trigger LinkedIn data enrichment. Additionally, users have access to the settings panel where they can configure synchronization preferences, enter API keys for enhanced AI features, and manage their subscription for cloud sync.

## Core Features

*   **Secure Contact Management & Unlimited Notes:**\
    Store comprehensive contact details, meeting notes, and attachments in a single encrypted local database.
*   **Automated Follow-Up Reminders:**\
    Schedule reminders and receive push notifications to stay connected with contacts, ensuring no relationship is neglected.
*   **LinkedIn Enrichment:**\
    Manually trigger enrichment to import key profile details such as job title, company, work history, education, skills, and profile picture.
*   **Offline/Standalone Mode:**\
    Allow full functionality even without internet connectivity, with complete local data preservation.
*   **Cloud Sync Option:**\
    Enable secure, subscription-based synchronization of data between devices using a scalable SaaS model integrated with Stripe.
*   **Intelligent AI Assistance:**\
    Use AI (local Mistral model or external GPT-4/Claude APIs) to generate outreach templates and summarize meeting notes, with options for semi-automatic triggering.
*   **Detailed Reporting & Activity History:**\
    Provide visual insights on communication frequency, engagement trends, and follow-up effectiveness through dynamic charts and graphs.
*   **User Settings Management:**\
    Configure sync preferences, manage API keys, and access subscription and notification settings within an easy-to-navigate settings panel.

## Tech Stack & Tools

*   **Frontend Frameworks:**

    *   Desktop (Mac & Windows): Native or cross-platform tools ensuring a seamless and responsive user interface.
    *   Mobile: React Native for robust cross-platform mobile development.

*   **Backend & Storage:**

    *   Data is stored locally using DuckDB, with encryption using AES-256.
    *   Cloud syncing is built upon a scalable SaaS approach for synchronizing records across devices.

*   **User Management & Security:**

    *   Automated encryption key management leveraging secure enclaves and native biometric verification for features like face or fingerprint verification.

*   **AI Integration:**

    *   Local AI model integration (preferably Mistral) for core outreach template generation and note summarization.
    *   Option to integrate external advanced models (GPT-4 or Claude) via API keys, providing flexible AI functionalities.

*   **Payments & Subscriptions:**

    *   Stripe is used for managing subscription-based cloud sync services and payment processing.

*   **Development & IDE Tools:**

    *   Use Xcode for macOS development.
    *   Advanced IDE support using Cursor for real-time AI-powered coding assistance.
    *   Leverage Claude 3.7 Sonnet and GPT o1 for code generation and advanced feature development.

## Non-Functional Requirements

*   **Performance:**\
    The application should have fast response times, with minimal delay in data retrieval or AI feature execution. Data syncing operations should not interrupt the user experience.
*   **Security:**\
    End-to-end data encryption using AES-256, with no sensitive biometrics stored by the app, relying instead on the device's built-in secure systems. The sync process should safely handle conflict resolution and data versioning.
*   **Usability:**\
    A clean, modern, and minimalist user interface that is easily navigable on both desktop and mobile platforms. Accessibility and consistent user experience are key.
*   **Reliability:**\
    Offline mode must provide full functionality, and the cloud sync service should reliably update data when online connectivity is available. Notification systems for sync conflicts and AI suggestions should work seamlessly.
*   **Compliance:**\
    Ensure adherence to modern data privacy standards and regulations relevant to user data protection.

## Constraints & Assumptions

*   The application assumes a relatively simple user role system; all users have the same access rights, suitable for freelancers and small teams.
*   Encryption keys are managed automatically to provide a smooth user experience without manual intervention.
*   The conflict resolution for cloud synchronization follows a "last-write-wins" policy, supplemented by user notifications for discrepancies.
*   Biometrics for authentication rely entirely on native device capabilities and do not store any biometric data within the app.
*   The local AI model (Mistral) is assumed to be sufficient for basic outreach and note summarization, with an option for integration of external models if the user provides API keys.
*   Stripe is assumed to be the payment processing provider given its robust API and ease of integration.

## Known Issues & Potential Pitfalls

*   **Conflict Resolution in Syncing:**\
    While the "last-write-wins" approach is simple, there may be edge cases where simultaneous changes lead to unwanted data overwriting. A robust notification system must alert users to potential conflicts for manual review and correction.
*   **AI Integration Challenges:**\
    Semi-automatic AI operations may misinterpret user intent, leading to inappropriate outreach templates or inaccurate note summaries. Clear user controls and the option to manually trigger or review AI suggestions can help mitigate this.
*   **Cross-Platform Consistency:**\
    Maintaining a consistent native experience across Mac, Windows, and mobile platforms could prove challenging. Rigorous testing and adherence to platform-specific UI guidelines will help ensure a unified experience.
*   **Data Privacy & Security:**\
    Ensuring the strength of local encryption and the secure handling of encryption keys is critical. Regular security audits and adherence to best practices in encryption are required to mitigate vulnerabilities.
*   **Scraping for LinkedIn Data:**\
    Since the LinkedIn data enrichment relies on manual triggered scraping, changes in LinkedIn’s structure or policies may disrupt this functionality. Keeping the scraping method adaptable and monitoring any changes in LinkedIn’s guidelines is necessary.

This document serves as a comprehensive guide for the development of PersonalFlow CRM, ensuring clear communication for all subsequent technical designs and implementation plans.
