/**
 * AI Prompt Builder Module
 *
 * Handles prompt construction, template management, and YAML config loading
 */

import { logger } from '../../utils/logger';
import type { Contact } from '../../types/database';
import fs from 'fs';
import yaml from 'js-yaml';
import type {
  ContactEnrichmentConfig,
  CompanyTrackingConfig,
} from '../../types/yaml-config';
import { Note, TemplateType, EmailTemplateRequest, SummaryRequest } from './types';

/**
 * Default email templates
 */
const DEFAULT_TEMPLATES = {
  [TemplateType.INTRODUCTION]: (contactName: string, company: string, title: string) => `Subject: Introduction - ${contactName}

Dear ${contactName},

I hope this email finds you well. My name is [Your Name] from [Your Company], and I recently came across your profile. I was impressed by your work at ${company || 'your company'} as ${title || 'a professional in your field'}.

I'd love to connect and explore potential synergies between our work. Would you be available for a brief 15-minute call next week to discuss?

Looking forward to your response.

Best regards,
[Your Name]
[Your Contact Information]`,

  [TemplateType.FOLLOW_UP]: (contactName: string) => `Subject: Following up - ${contactName}

Dear ${contactName},

I hope you've been well since our last communication. I'm following up regarding [previous discussion topic].

[Brief recap of previous interaction and reason for follow-up]

I'd appreciate your thoughts on this when you have a moment.

Best regards,
[Your Name]
[Your Contact Information]`,

  [TemplateType.MEETING]: (contactName: string) => `Subject: Meeting Request - ${contactName}

Dear ${contactName},

I hope this email finds you well. I'm reaching out to schedule a meeting to discuss [topic of meeting].

Would you be available for a [duration] meeting on [suggest 2-3 date/time options]? We can use [platform] for the call.

Looking forward to our conversation.

Best regards,
[Your Name]
[Your Contact Information]`,

  [TemplateType.PROPOSAL]: (contactName: string, company: string) => `Subject: Proposal for ${company || 'Your Consideration'}

Dear ${contactName},

I hope this email finds you well. I'm writing to present a proposal regarding [brief description].

[2-3 sentences summarizing the value proposition]

I've attached the full proposal for your review. I'd welcome the opportunity to discuss this further at your convenience.

Best regards,
[Your Name]
[Your Contact Information]`,
};

/**
 * AIPromptBuilder handles all prompt construction and template management
 */
export class AIPromptBuilder {
  private contactEnrichmentConfig: ContactEnrichmentConfig | null = null;
  private companyTrackingConfig: CompanyTrackingConfig | null = null;
  private configLoadAttempted = false;

  /**
   * Load YAML configurations
   */
  async loadConfigurations(): Promise<void> {
    if (this.configLoadAttempted) return;

    this.configLoadAttempted = true;
    this.contactEnrichmentConfig = this.loadContactEnrichmentConfig();
    this.companyTrackingConfig = this.loadCompanyTrackingConfig();
  }

  /**
   * Load YAML config for contact enrichment
   */
  private loadContactEnrichmentConfig(): ContactEnrichmentConfig | null {
    try {
      const configPath = 'agent_configs/contact_enrichment.yaml';
      if (fs.existsSync(configPath)) {
        const file = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(file) as ContactEnrichmentConfig;
        logger.info('[AIPromptBuilder] Contact enrichment config loaded');
        return config;
      }
    } catch (error) {
      logger.error('[AIPromptBuilder] Failed to load contact enrichment config', { error });
    }
    return null;
  }

  /**
   * Load YAML config for company tracking
   */
  private loadCompanyTrackingConfig(): CompanyTrackingConfig | null {
    try {
      const configPath = 'agent_configs/company_tracking.yaml';
      if (fs.existsSync(configPath)) {
        const file = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(file) as CompanyTrackingConfig;
        logger.info('[AIPromptBuilder] Company tracking config loaded');
        return config;
      }
    } catch (error) {
      logger.error('[AIPromptBuilder] Failed to load company tracking config', { error });
    }
    return null;
  }

  /**
   * Build prompt for contact enhancement
   */
  buildEnhancementPrompt(contact: Contact): string {
    return `Analyze and enhance the following contact information:
Name: ${contact.first_name} ${contact.last_name}
Email: ${contact.email || 'N/A'}
Company: ${contact.company || 'N/A'}
Job Title: ${contact.job_title || 'N/A'}
Notes: ${contact.notes || 'N/A'}

Please suggest:
1. Additional professional details
2. Potential relationships or connections
3. Follow-up opportunities
4. Missing information to collect`;
  }

  /**
   * Build prompt for duplicate checking
   */
  buildDuplicateCheckPrompt(
    newContactData: any,
    potentialDuplicates: any[]
  ): string {
    return `You are a contact deduplication expert. Analyze if the new contact is a duplicate of any existing contacts.

New Contact:
- Name: ${newContactData.firstName || ''} ${newContactData.lastName || ''}
- Email: ${newContactData.emails?.map((e: any) => e.value).join(', ') || 'N/A'}
- Phone: ${newContactData.phones?.map((p: any) => p.value).join(', ') || 'N/A'}
- Company: ${newContactData.company || 'N/A'}
- Job Title: ${newContactData.jobTitle || 'N/A'}

Potential Duplicates:
${potentialDuplicates.map((contact, idx) => `
${idx + 1}. ${contact.first_name} ${contact.last_name}
   - Email: ${contact.email || 'N/A'}
   - Phone: ${contact.phone || 'N/A'}
   - Company: ${contact.company || 'N/A'}
`).join('')}

Consider typos, nicknames, and minor variations. Are any of these the same person?
If yes, identify which one(s) and explain why. If no, explain why they're different people.
Respond in JSON format: { "isDuplicate": boolean, "duplicateIndex": number or null, "confidence": 0-100, "reasoning": "explanation" }`;
  }

  /**
   * Build prompt for outreach template
   */
  buildOutreachPrompt(contact: Contact, purpose: string): string {
    const contactName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
    return `You are a professional email writer.
Generate a personalized outreach email template for the following person:

Name: ${contactName}
Company: ${contact.company || 'Not specified'}
Job Title: ${contact.title || 'Not specified'}

Purpose of outreach: ${purpose}

The email should be concise, professional, and conversational.
Include a clear call to action and a professional signature.

Format the output as a ready-to-use email template with Subject line and Body.`;
  }

  /**
   * Build prompt for notes summary
   */
  buildSummaryPrompt(contact: Contact, notes: Note[]): string {
    const contactName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
    return `You are an assistant summarizing meeting notes.
Provide a concise summary of the following notes for ${contactName} (${
      contact.title || 'No title'
    } at ${contact.company || 'Unknown company'}):

${notes
  .map(
    (note) =>
      `- ${note.content} (${new Date(note.created_at).toDateString()})`
  )
  .join('\n')}

The summary should:
1. Highlight key points discussed
2. List any action items or follow-ups
3. Identify important dates or deadlines mentioned
4. Be concise and well-structured`;
  }

  /**
   * Build prompt for contact enrichment with YAML config
   */
  buildEnrichmentPromptWithConfig(contact: Contact): string {
    if (!this.contactEnrichmentConfig) {
      return this.buildEnhancementPrompt(contact);
    }

    try {
      const prompt = this.contactEnrichmentConfig.prompt_template.replace(
        '{contact_info}',
        JSON.stringify({
          first_name: contact.first_name,
          last_name: contact.last_name,
          email: contact.email,
          company: contact.company,
          job_title: contact.job_title,
          notes: contact.notes,
        })
      );
      return prompt;
    } catch (error) {
      logger.error('[AIPromptBuilder] Error building enrichment prompt from config', { error });
      return this.buildEnhancementPrompt(contact);
    }
  }

  /**
   * Build prompt for company tracking with YAML config
   */
  buildCompanyTrackingPrompt(email: string): string {
    if (!this.companyTrackingConfig) {
      const domain = email.split('@')[1] || email;
      return `Analyze and provide information about the company with domain: ${domain}`;
    }

    try {
      const domain = email.split('@')[1] || email;
      const prompt = this.companyTrackingConfig.prompt_template.replace('{domain}', domain);
      return prompt;
    } catch (error) {
      logger.error('[AIPromptBuilder] Error building company tracking prompt from config', { error });
      const domain = email.split('@')[1] || email;
      return `Analyze and provide information about the company with domain: ${domain}`;
    }
  }

  /**
   * Get fallback email template
   */
  getFallbackTemplate(request: EmailTemplateRequest): string {
    const contactName = `${request.contact.first_name || ''} ${
      request.contact.last_name || ''
    }`.trim();

    // Determine template type from purpose
    let templateType = request.templateType || this.inferTemplateType(request.purpose);

    const templateFunc = DEFAULT_TEMPLATES[templateType];
    if (templateFunc) {
      return templateFunc(
        contactName,
        request.contact.company || '',
        request.contact.title || ''
      );
    }

    // Default to introduction if no match
    return DEFAULT_TEMPLATES[TemplateType.INTRODUCTION](
      contactName,
      request.contact.company || '',
      request.contact.title || ''
    );
  }

  /**
   * Get fallback summary
   */
  getFallbackSummary(request: SummaryRequest): string {
    if (!request.contact || !request.notes) {
      return request.content || 'No content to summarize';
    }

    const contactName = `${request.contact.first_name || ''} ${
      request.contact.last_name || ''
    }`.trim();

    let summary = `## Summary of Notes for ${contactName}\n\n`;

    if (request.notes && request.notes.length > 0) {
      summary += '### Chronological Notes:\n\n';

      const sortedNotes = [...request.notes].sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      sortedNotes.forEach((note) => {
        const date = new Date(note.created_at).toLocaleDateString();
        summary += `* ${date}: ${note.content.substring(0, 100)}${
          note.content.length > 100 ? '...' : ''
        }\n`;
      });

      summary += '\n### Possible Action Items:\n\n';
      summary += '* Review the full notes for specific action items\n';
      summary += '* Schedule follow-up if needed\n';

      if (sortedNotes.length > 0) {
        const mostRecent = sortedNotes[sortedNotes.length - 1];
        summary += '\n### Most Recent Note in Full:\n\n';
        summary += mostRecent.content + '\n';
        summary += `(Recorded on ${new Date(
          mostRecent.created_at
        ).toLocaleDateString()})\n`;
      }
    } else {
      summary += 'No notes available for this contact.';
    }

    return summary;
  }

  /**
   * Infer template type from purpose string
   */
  private inferTemplateType(purpose: string): TemplateType {
    const lowerPurpose = purpose.toLowerCase();

    if (lowerPurpose.includes('introduce') || lowerPurpose.includes('introduction')) {
      return TemplateType.INTRODUCTION;
    }
    if (lowerPurpose.includes('follow') || lowerPurpose.includes('followup')) {
      return TemplateType.FOLLOW_UP;
    }
    if (lowerPurpose.includes('meet') || lowerPurpose.includes('appointment')) {
      return TemplateType.MEETING;
    }
    if (lowerPurpose.includes('proposal') || lowerPurpose.includes('offer')) {
      return TemplateType.PROPOSAL;
    }

    return TemplateType.INTRODUCTION;
  }
}