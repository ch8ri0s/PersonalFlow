# Tech Stack Document

## Introduction

PersonalFlow CRM is a smart contact management tool designed for freelancers, consultants, and small teams who value both simplicity and data privacy. This project lets users manage their relationships, track outreach efforts, and synchronize contacts across devices without sacrificing privacy. The tool runs locally with an encrypted database and also supports cloud synchronization for those who want to access their data across multiple devices. Whether on Mac, Windows, or mobile platforms, PersonalFlow CRM is built with ease-of-use and security in mind.

## Frontend Technologies

For the desktop side on Mac and Windows, we are employing native or cross-platform tools to create an engaging and responsive application experience. Users will enjoy a clean and modern interface that works seamlessly on their desktop while still feeling intuitive. For mobile devices, we’re using React Native. This cross-platform framework ensures that the mobile version of PersonalFlow CRM looks and performs consistently, providing a smooth experience whether users are on a smartphone or tablet. Using these technologies helps us offer a natural, native feel along with the powerful advantage of a unified codebase across platforms.
UI look and feel shall be based on Shadcn & Tailwind CSS

## Backend Technologies

At the core of PersonalFlow CRM is a locally stored, encrypted database based on DuckDB. This robust database engine is selected for its efficiency and ability to handle complex queries right on the user’s device. Data encryption is managed automatically with AES-256, ensuring that sensitive information is secure without requiring extra steps from the user. To support optional cloud synchronization, the backend is designed to work with a scalable syncing service that takes the local data, resolve conflicts using a last-write-wins approach, and notify the user when manual review is needed. Additionally, user authentication leverages native biometric verification technology to promote a secure but hassle-free login experience.

## Infrastructure and Deployment

The reliability of PersonalFlow CRM is supported by a carefully chosen deployment infrastructure. Desktop apps are built using native development tools like Xcode on Mac, ensuring that we can harness the platform's full potential. A modern version control system and CI/CD pipelines help manage the code, enabling smooth updates and quick resolution of issues. For cloud-based synchronization, we use a scalable Software-as-a-Service model that allows data to be securely tied together across multiple devices. This arrangement means that whether users opt for offline functionality or cloud sync, the system remains stable, secure, and ready to evolve.

## Third-Party Integrations

Several third-party integrations play a key role in enhancing PersonalFlow CRM's functionality. For AI-driven features such as generating outreach templates and summarizing meeting notes, the project integrates a local AI model (Mistral) by default, while also allowing users to plug in advanced models like GPT-4 and Claude via API keys. For the subscription-based cloud synchronization service, Stripe is being used as the primary payment processor. Stripe’s robust API makes it easy to handle recurring payments and manage subscription details securely. In addition, while data enrichment for LinkedIn profiles is handled primarily through a manually triggered scraping approach, this provides essential details like job title, current company, and more, ensuring contact information is always up-to-date.

## Security and Performance Considerations

Security is at the forefront of the PersonalFlow CRM design. All data is stored locally in an encrypted DuckDB database with AES-256 encryption ensuring sensitive details stay protected. Biometric verification is employed to streamline user authentication without storing extra biometric data, relying instead on the device's secure features. Performance is optimized by allowing the application to work fully in offline mode, with cloud synchronization acting as an additional layer that updates data without hindering the user experience. The conflict resolution strategy, which favors a last-write-wins approach with user notifications, further ensures data integrity and smooth operation even when data is updated across different devices.

## Conclusion and Overall Tech Stack Summary

In summary, PersonalFlow CRM is built with the latest and most user-friendly technologies designed to secure and simplify contact management for freelancers and small teams. The frontend leverages native and cross-platform tools to provide an enjoyable user experience, while the backend employs DuckDB with robust encryption and biometric authentication. Cloud synchronization options built with scalable infrastructure and integrated payment processing via Stripe offer flexibility and reliability. Finally, advanced AI integration—whether from a local Mistral model or external GPT-4 and Claude APIs—brings smart, automated assistance that reimagines how users manage their professional relationships. This tech stack not only meets current needs but is designed to seamlessly integrate with future services, such as calendar and email synchronizations, making PersonalFlow CRM a dynamic and forward-looking solution.
