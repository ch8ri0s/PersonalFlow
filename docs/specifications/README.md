# PersonalFlow CRM - Feature Specifications

This directory contains detailed BDD (Behavior-Driven Development) specifications for all PersonalFlow CRM features.

## Structure

- **`analytics/`** - Analytics and observability integrations
  - `opik-llm-observability-spec.md` - LLM performance tracking and optimization
  - `posthog-product-analytics-spec.md` - Privacy-first product analytics

- **`contact-management/`** - Core contact management features
  - `add-contact-modal-bdd-spec.md` - Unified contact creation interface
  - `csv-import-export-bdd-spec.md` - Bulk contact import/export functionality
  
- **`gmail-integration/`** - Gmail integration features
  - `gmail-contact-suggestions-bdd-spec.md` - Contact discovery and suggestions from Gmail
  
- **`linkedin-integration/`** - LinkedIn integration features (coming soon)
  
- **`templates/`** - Templates for creating new specifications
  - `bdd-template.md` - Standard template for BDD specifications

## How to Use These Specifications

1. **For Developers**: Use these as implementation guides. Each scenario should map to test cases.
2. **For Product Owners**: Review and validate that the scenarios match business requirements.
3. **For QA**: Create test plans based on the Given/When/Then scenarios.

## Writing New Specifications

1. Copy the template from `templates/bdd-template.md`
2. Fill in all sections, focusing on user value
3. Write scenarios in Gherkin format
4. Include both happy paths and edge cases
5. Add technical notes sparingly, only when necessary

## Specification Status

| Feature | Status | Last Updated | Version |
|---------|--------|--------------|---------|  
| Add Contact Modal | Ready for Implementation | Jan 2025 | 1.0.0 |
| CSV Import/Export | Ready for Implementation | Jan 2025 | 1.0.0 |
| Gmail Contact Suggestions | Ready for Implementation | Jan 2025 | 1.0.0 |
| Opik LLM Observability | Ready for Implementation | Jan 2025 | 1.0.0 |
| PostHog Product Analytics | Ready for Implementation | Jan 2025 | 1.0.0 |
| LinkedIn Profile Scraping | In Progress | - | - |
| Office365 Integration | Planned | - | - |

## Contributing

When updating specifications:
1. Increment the version number
2. Update the "Last Updated" date
3. Add a comment at the bottom describing what changed
4. Ensure all scenarios are testable

---

*For questions about these specifications, contact the product team.*