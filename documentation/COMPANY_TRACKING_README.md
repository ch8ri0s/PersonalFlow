# Company Tracking AI Agent

A free, default company tracking agent for your Personal CRM that automatically extracts and tracks company information from contact email domains using AI-powered sector clustering.

## Features

🏢 **Automatic Company Detection**: Extracts company information from contact email domains
🤖 **AI-Powered Sector Clustering**: Uses embedded LLM to classify companies into industry sectors
📊 **Employment Relationship Tracking**: Maps contacts to companies with start/end dates
🔄 **Batch Processing**: Process all existing contacts at once
📈 **Company Statistics**: View insights on your company portfolio
🎯 **High Accuracy**: Combines rule-based and AI approaches for better results

## Quick Start

### 1. Run Database Migration

First, apply the database migration to add the necessary tables and columns:

```bash
npm run migration:up
```

### 2. Process Existing Contacts

Run the demo script to process all your existing contacts:

```bash
npm run dev
# Then run the company tracking demo
node --loader ts-node/esm scripts/company-tracking-demo.ts
```

### 3. Use the UI Interface

The Company Tracking interface is available in your CRM under the "Company Tracking" section.

## How It Works

### Domain Extraction
The agent extracts domains from contact email addresses and identifies which are business domains vs. personal email providers (Gmail, Yahoo, etc.).

### Company Creation
For each business domain, the agent:
- Creates a company record with inferred company name
- Extracts basic information from the domain
- Links contacts to their respective companies

### AI Sector Clustering
The embedded LLM analyzes each company to determine:
- **Industry**: Primary business category (Technology, Healthcare, Finance, etc.)
- **Sector**: Specific business area (Software, Biotechnology, Banking, etc.)
- **Confidence Score**: How certain the AI is about the classification

### Employment Tracking
The agent creates employment relationship records that track:
- Which contacts work at which companies
- Job roles and titles
- Employment start/end dates
- Primary vs. secondary employments

## Configuration

### AI Model Settings

The agent uses YAML configuration files in the `agent_configs/` directory:

- `company_tracking.yaml`: Main company detection configuration
- `sector_clustering.yaml`: AI sector classification settings

### Domain Rules

You can customize domain-to-company mappings in the YAML files:

```yaml
known_mappings:
  "apple.com": "Apple Inc."
  "google.com": "Google"
  "yourdomain.com": "Your Company Name"
```

### Personal Email Domains

Add domains that should be skipped:

```yaml
personal_domains:
  - "gmail.com"
  - "yahoo.com"
  - "yourpersonaldomain.com"
```

## API Usage

### Process All Contacts
```typescript
const companyTrackingService = new CompanyTrackingService(db, aiService, transformersService);
const results = await companyTrackingService.processAllContacts();
console.log(`Created ${results.companiesCreated} companies`);
```

### Track Single Contact
```typescript
const result = await companyTrackingService.trackByDomain("john@example.com");
if (result) {
  console.log(`Found company: ${result.company.name}`);
}
```

### AI Sector Clustering
```typescript
const clusteringResults = await companyTrackingService.batchClusterSectors();
console.log(`Clustered ${clusteringResults.clustered} companies`);
```

### Link Contact to Company
```typescript
await companyTrackingService.linkContactToCompany(contactId, companyId, {
  role: "Software Engineer",
  isPrimary: true,
  detectionMethod: "email_domain"
});
```

## Database Schema

### Companies Table
- `id`: Unique identifier
- `name`: Company name
- `domain`: Email domain
- `industry`: AI-classified industry
- `sector`: AI-classified sector
- `website`: Company website
- `confidence_score`: AI confidence level

### People_Companies Table (Employment Relationships)
- `person_id`: Contact ID
- `company_id`: Company ID
- `role`: Job title/role
- `start_date`: Employment start date
- `end_date`: Employment end date (if applicable)
- `is_primary`: Primary employment flag
- `detection_method`: How the relationship was detected
- `confidence_score`: Relationship confidence

## AI Models

The agent supports multiple AI backends:

### Local Models (Default)
- Uses Transformers.js for on-device processing
- No API costs or external dependencies
- Good for privacy and basic classification

### Cloud APIs (Optional)
- **Mistral AI**: High-quality sector classification
- **OpenAI GPT**: Advanced company analysis
- **Anthropic Claude**: Detailed industry insights

Configure in your settings or YAML files to enable cloud AI features.

## Privacy & Security

- **No Data Sharing**: All processing happens locally by default
- **Encrypted Database**: Company data is encrypted in your local database
- **Optional Cloud AI**: Only used if explicitly configured
- **Domain-Only Analysis**: Only email domains are processed, not full email addresses

## Performance

- **Batch Processing**: Handles thousands of contacts efficiently
- **Incremental Updates**: Only processes new/changed contacts
- **Background Processing**: Won't block your CRM interface
- **Caching**: Intelligent caching of AI results

## Troubleshooting

### Common Issues

**No companies created**: Check that contacts have business email addresses (not Gmail, Yahoo, etc.)

**AI clustering not working**: Ensure AI services are properly initialized and configured

**Database errors**: Run the migration and check database permissions

**Low confidence scores**: Consider fine-tuning the YAML configuration rules

### Debugging

Enable detailed logging:
```bash
DEBUG=company-tracking npm run dev
```

Check the activity log in the UI for real-time processing updates.

## Contributing

This is a free, open-source agent for your Personal CRM. You can:

- Customize the YAML configurations
- Add new domain mappings
- Improve AI prompts
- Extend the database schema
- Add new detection methods

## Future Enhancements

- [ ] LinkedIn integration for company enrichment
- [ ] Company logo and description fetching
- [ ] Industry trend analysis
- [ ] Company relationship mapping
- [ ] Advanced employment history tracking
- [ ] Integration with external business databases

---

**Need Help?** Check the logs, review the YAML configurations, or examine the demo script for usage examples.
