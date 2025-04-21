# PersonalFlow CRM

A privacy-focused contact management system for freelancers, consultants, and small teams.

## Overview

PersonalFlow CRM is a versatile tool designed for managing personal and professional relationships with a strong emphasis on data privacy. It stores your contacts, meeting notes, and attachments in an encrypted local database while offering optional cloud synchronization for multi-device access.

## Key Features

- **Secure Contact Management**: Store contacts with unlimited notes and attachments
- **Encrypted Local Storage**: All data is encrypted using AES-256
- **Automated Follow-Up Reminders**: Never forget to reconnect with important contacts
- **Manual LinkedIn Data Enrichment**: Import key profile details with one click
- **Cross-Platform Support**: Use on Mac, Windows, and mobile devices
- **Intelligent AI Assistance**: Generate outreach templates and summarize notes
- **Detailed Reporting**: Track communication frequency and follow-up effectiveness
- **Cloud Sync Option**: Optional subscription-based sync between devices

## Tech Stack

- **Storage**: SQLLite (local) with AES-256 encryption
- **Desktop Platforms**: Native/cross-platform tools for Mac & Windows
- **Mobile**: React Native for iOS & Android
- **AI Integration**: Local Mistral model with option for external APIs (GPT-4/Claude)
- **Payments**: Stripe for subscription management

## Getting Started

### Prerequisites

- Node.js (v16+)
- Yarn or npm
- Python 3.8+ (for DuckDB integration)

### Installation

1. Clone this repository
   ```
   git clone https://github.com/yourusername/personalflow-crm.git
   cd personalflow-crm
   ```

2. Install dependencies
   ```
   yarn install # or npm install
   ```

3. Configure environment variables
   ```
   cp .env.example .env
   # Edit .env with your API keys and configuration
   ```

4. Start the development server
   ```
   yarn dev # or npm run dev
   ```

## Privacy & Security

PersonalFlow CRM prioritizes your data privacy:
- All data is stored locally by default
- Strong encryption (AES-256) protects your information
- Cloud sync is optional and encrypted end-to-end
- Biometric authentication leverages your device's security features
- No sensitive data is sent to external services without consent

## License

[MIT License](LICENSE) 