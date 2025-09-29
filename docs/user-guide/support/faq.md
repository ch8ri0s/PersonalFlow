# Frequently Asked Questions

## General Questions

### What is PersonalFlow CRM?
PersonalFlow is a privacy-first desktop CRM application designed for professionals who want to manage their relationships without compromising their data privacy. All data stays on your device, with optional encrypted backups.

### How is PersonalFlow different from other CRMs?
- **100% Local**: Your data never leaves your device
- **No Cloud Required**: Works completely offline
- **AI-Powered**: Local AI for deduplication and enrichment
- **Knowledge Graph**: Advanced relationship mapping
- **Privacy-First**: No tracking, no data mining

### What platforms does PersonalFlow support?
PersonalFlow is available for:
- macOS (10.14+)
- Windows (10/11)
- Linux (Ubuntu 20.04+, Fedora 34+)

## Privacy & Security

### Where is my data stored?
All data is stored locally on your device in an encrypted SQLite database. The default location is:
- **macOS**: `~/Library/Application Support/PersonalFlow/`
- **Windows**: `%APPDATA%\PersonalFlow\`
- **Linux**: `~/.config/PersonalFlow/`

### Is my data encrypted?
Yes! PersonalFlow uses AES-256 encryption for all sensitive data. Your master password is never stored and is required to decrypt your data.

### Can PersonalFlow access my data?
No. PersonalFlow has no servers and cannot access your data. Everything runs locally on your device.

### What about AI features - is my data sent to AI services?
No! PersonalFlow uses local AI models (Transformers.js) that run entirely on your device. No data is sent to OpenAI, Google, or any other AI service.

## Features

### How does deduplication work?
PersonalFlow uses advanced AI to detect duplicates based on:
- Name similarity (fuzzy matching)
- Email address patterns
- Phone number matching
- Company associations
- Semantic similarity using embeddings

### Can I import contacts from Gmail?
Yes! PersonalFlow can import contacts from:
- Gmail (via OAuth integration)
- CSV files
- Apple Contacts (macOS only)
- Outlook (coming soon)

### How do I enrich contacts from LinkedIn?
1. Copy the LinkedIn profile URL
2. Open the contact in PersonalFlow
3. Click "Enrich from LinkedIn"
4. Paste the URL
5. Review and apply the extracted information

### Can multiple people use PersonalFlow?
PersonalFlow is designed for individual use. Each installation is independent. For teams, we recommend:
- Each person has their own installation
- Export/import shared contacts via CSV
- Use the upcoming sync features (in development)

## Technical

### What are the system requirements?
- **RAM**: 4GB minimum, 8GB recommended
- **Storage**: 500MB for application, 10GB+ for data
- **CPU**: Dual-core processor or better
- **Display**: 1280x720 minimum resolution

### How do I backup my data?
1. Go to **Settings → Backup**
2. Choose backup location
3. Set encryption password
4. Click **Create Backup**

Alternatively, manually copy the database file from the data directory.

### Can I sync between devices?
Device sync is planned for a future release. Currently, you can:
- Export data as CSV
- Use backup/restore
- Manually copy the database file

### How much data can PersonalFlow handle?
PersonalFlow can efficiently handle:
- 100,000+ contacts
- 1,000,000+ relationships
- Unlimited notes and interactions

Performance depends on your hardware specifications.

## Troubleshooting

### PersonalFlow won't start
1. Check system requirements
2. Reinstall the application
3. Delete preferences file and restart
4. Check our [Troubleshooting Guide](./troubleshooting.md)

### Import is failing
Common causes:
- CSV encoding issues (use UTF-8)
- Missing required fields
- Duplicate headers
- File size too large (split into smaller files)

### Search is slow
1. Rebuild search index: **Tools → Rebuild Index**
2. Optimize database: **Tools → Optimize Database**
3. Reduce number of active tags/filters
4. Close other applications to free RAM

### Can't see LinkedIn enrichment option
Make sure:
- You have an active internet connection
- LinkedIn URL is valid
- Contact is saved before enriching

## Licensing & Pricing

### Is PersonalFlow free?
PersonalFlow offers:
- **Community Edition**: Free, open-source, full features
- **Professional Edition**: Premium features, priority support
- **Enterprise Edition**: Custom features, SLA, training

### Can I use PersonalFlow for commercial purposes?
Yes! PersonalFlow is licensed under MIT license for the Community Edition. Commercial use is allowed and encouraged.

### Do I need a license for each device?
Professional and Enterprise licenses are per-user, allowing installation on multiple devices for the same user.

## Getting Help

### How do I report a bug?
Report bugs on our [GitHub Issues](https://github.com/personalflow/issues) page with:
- PersonalFlow version
- Operating system
- Steps to reproduce
- Error messages/screenshots

### How do I request a feature?
Submit feature requests on [GitHub Discussions](https://github.com/personalflow/discussions) or vote on existing requests.

### Is there a user community?
Yes! Join us on:
- [Discord](https://discord.gg/personalflow)
- [GitHub Discussions](https://github.com/personalflow/discussions)
- [Reddit r/PersonalFlow](https://reddit.com/r/personalflow)

### How do I get premium support?
Professional and Enterprise customers get:
- Priority email support
- Screen sharing sessions
- Custom training
- Direct access to development team

---

**Still have questions?** Contact us at support@personalflow.app or join our [Discord community](https://discord.gg/personalflow)!