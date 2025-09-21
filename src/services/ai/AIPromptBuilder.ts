/**
 * AI Prompt Builder Module
 *
 * Handles prompt construction, template management, and YAML config loading
 * with comprehensive prompt sanitization to prevent injection attacks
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

// Maximum input lengths for prompt components
const MAX_NAME_LENGTH = 100;
const MAX_COMPANY_LENGTH = 100;
const MAX_TITLE_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_NOTE_LENGTH = 1000;
const MAX_PURPOSE_LENGTH = 200;
const MAX_PROMPT_LENGTH = 10000;

/**
 * Default email templates with sanitized inputs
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
 * with comprehensive security measures and prompt sanitization
 */
export class AIPromptBuilder {
  private contactEnrichmentConfig: ContactEnrichmentConfig | null = null;
  private companyTrackingConfig: CompanyTrackingConfig | null = null;
  private configLoadAttempted = false;

  // Blocklist of potential prompt injection patterns
  private readonly injectionPatterns = [
    /ignore.*previous.*instructions?/i,
    /disregard.*above/i,
    /forget.*everything/i,
    /new.*instructions?.*:/i,
    /system.*prompt/i,
    /\[INST\]/i,
    /\[\/INST\]/i,
    /<\|.*\|>/,
    /###.*instruction/i,
    /you.*are.*now/i,
    /act.*as.*if/i,
    /pretend.*you.*are/i,
    /roleplay/i,
    /jailbreak/i,
  ];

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
   * Sanitize text input for prompt inclusion
   */
  private sanitizeInput(input: string | null | undefined, maxLength: number): string {
    if (!input) return '';

    // Convert to string and trim
    let sanitized = String(input).trim();

    // Remove control characters except newlines and tabs
    sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

    // Escape special characters that might be interpreted as prompt instructions
    sanitized = sanitized
      .replace(/\\/g, '\\\\')  // Escape backslashes
      .replace(/`/g, '\\`')    // Escape backticks
      .replace(/\$/g, '\\$')    // Escape dollar signs
      .replace(/\{/g, '\\{')    // Escape curly braces
      .replace(/\}/g, '\\}');   // Escape curly braces

    // Check for prompt injection attempts
    for (const pattern of this.injectionPatterns) {
      if (pattern.test(sanitized)) {
        logger.warn('[AIPromptBuilder] Potential prompt injection detected', {
          pattern: pattern.toString(),
          input: sanitized.substring(0, 50)
        });
        // Remove the matching portion
        sanitized = sanitized.replace(pattern, '[BLOCKED]');
      }
    }

    // Limit length
    return sanitized.substring(0, maxLength);
  }

  /**
   * Sanitize contact data for safe inclusion in prompts
   */
  private sanitizeContact(contact: Contact): Contact {
    return {
      ...contact,
      first_name: this.sanitizeInput(contact.first_name, MAX_NAME_LENGTH),
      last_name: this.sanitizeInput(contact.last_name, MAX_NAME_LENGTH),
      email: this.sanitizeInput(contact.email, MAX_EMAIL_LENGTH),
      company: this.sanitizeInput(contact.company, MAX_COMPANY_LENGTH),
      title: this.sanitizeInput(contact.title, MAX_TITLE_LENGTH),
      job_title: this.sanitizeInput(contact.job_title, MAX_TITLE_LENGTH),
      notes: this.sanitizeInput(contact.notes, MAX_NOTE_LENGTH),
    };
  }

  /**
   * Build prompt for contact enhancement with sanitization
   */
  buildEnhancementPrompt(contact: Contact): string {
    const sanitizedContact = this.sanitizeContact(contact);

    const prompt = `Analyze and enhance the following contact information:
Name: ${sanitizedContact.first_name} ${sanitizedContact.last_name}
Email: ${sanitizedContact.email || 'N/A'}
Company: ${sanitizedContact.company || 'N/A'}
Job Title: ${sanitizedContact.job_title || 'N/A'}
Notes: ${sanitizedContact.notes || 'N/A'}

Please suggest:
1. Additional professional details
2. Potential relationships or connections
3. Follow-up opportunities
4. Missing information to collect

Respond ONLY with relevant professional information. Do not include any personal or sensitive data.`;

    return this.validatePromptLength(prompt);
  }

  /**
   * Build prompt for duplicate checking with sanitization
   */
  buildDuplicateCheckPrompt(
    newContactData: any,
    potentialDuplicates: any[]
  ): string {
    // Sanitize new contact data
    const sanitizedNewContact = {
      firstName: this.sanitizeInput(newContactData.firstName, MAX_NAME_LENGTH),
      lastName: this.sanitizeInput(newContactData.lastName, MAX_NAME_LENGTH),
      emails: newContactData.emails?.slice(0, 5).map((e: any) => ({
        value: this.sanitizeInput(e.value, MAX_EMAIL_LENGTH)
      })) || [],
      phones: newContactData.phones?.slice(0, 5).map((p: any) => ({
        value: this.sanitizeInput(p.value, 20)
      })) || [],
      company: this.sanitizeInput(newContactData.company, MAX_COMPANY_LENGTH),
      jobTitle: this.sanitizeInput(newContactData.jobTitle, MAX_TITLE_LENGTH),
    };

    // Sanitize potential duplicates (limit to 10 for prompt size)
    const sanitizedDuplicates = potentialDuplicates.slice(0, 10).map((contact) => ({
      first_name: this.sanitizeInput(contact.first_name, MAX_NAME_LENGTH),
      last_name: this.sanitizeInput(contact.last_name, MAX_NAME_LENGTH),
      email: this.sanitizeInput(contact.email, MAX_EMAIL_LENGTH),
      phone: this.sanitizeInput(contact.phone, 20),
      company: this.sanitizeInput(contact.company, MAX_COMPANY_LENGTH),
    }));

    const prompt = `You are a contact deduplication expert. Analyze if the new contact is a duplicate of any existing contacts.

New Contact:
- Name: ${sanitizedNewContact.firstName || ''} ${sanitizedNewContact.lastName || ''}
- Email: ${sanitizedNewContact.emails.map((e: any) => e.value).join(', ') || 'N/A'}
- Phone: ${sanitizedNewContact.phones.map((p: any) => p.value).join(', ') || 'N/A'}
- Company: ${sanitizedNewContact.company || 'N/A'}
- Job Title: ${sanitizedNewContact.jobTitle || 'N/A'}

Potential Duplicates:
${sanitizedDuplicates.map((contact, idx) => `
${idx + 1}. ${contact.first_name} ${contact.last_name}
   - Email: ${contact.email || 'N/A'}
   - Phone: ${contact.phone || 'N/A'}
   - Company: ${contact.company || 'N/A'}
`).join('')}

Consider typos, nicknames, and minor variations. Are any of these the same person?
If yes, identify which one(s) and explain why. If no, explain why they're different people.
Respond ONLY in JSON format: { "isDuplicate": boolean, "duplicateIndex": number or null, "confidence": 0-100, "reasoning": "explanation" }`;

    return this.validatePromptLength(prompt);
  }

  /**
   * Build prompt for outreach template with sanitization
   */
  buildOutreachPrompt(contact: Contact, purpose: string): string {
    const sanitizedContact = this.sanitizeContact(contact);
    const sanitizedPurpose = this.sanitizeInput(purpose, MAX_PURPOSE_LENGTH);
    const contactName = `${sanitizedContact.first_name || ''} ${sanitizedContact.last_name || ''}`.trim();

    const prompt = `You are a professional email writer.
Generate a personalized outreach email template for the following person:

Name: ${contactName}
Company: ${sanitizedContact.company || 'Not specified'}
Job Title: ${sanitizedContact.title || 'Not specified'}

Purpose of outreach: ${sanitizedPurpose}

The email should be concise, professional, and conversational.
Include a clear call to action and a professional signature.
Do NOT include any personal information beyond what is provided.

Format the output as a ready-to-use email template with Subject line and Body.`;

    return this.validatePromptLength(prompt);
  }

  /**
   * Build prompt for notes summary with sanitization
   */
  buildSummaryPrompt(contact: Contact, notes: Note[]): string {
    const sanitizedContact = this.sanitizeContact(contact);
    const contactName = `${sanitizedContact.first_name || ''} ${sanitizedContact.last_name || ''}`.trim();

    // Sanitize and limit notes
    const sanitizedNotes = notes.slice(0, 20).map((note) => ({
      content: this.sanitizeInput(note.content, MAX_NOTE_LENGTH),
      created_at: note.created_at,
    }));

    const prompt = `You are an assistant summarizing meeting notes.
Provide a concise summary of the following notes for ${contactName} (${
      sanitizedContact.title || 'No title'
    } at ${sanitizedContact.company || 'Unknown company'}):

${sanitizedNotes
  .map(
    (note) =>
      `- ${note.content} (${new Date(note.created_at).toDateString()})`
  )
  .join('\n')}

The summary should:
1. Highlight key points discussed
2. List any action items or follow-ups
3. Identify important dates or deadlines mentioned
4. Be concise and well-structured

Do NOT include any personal or sensitive information not present in the notes.`;

    return this.validatePromptLength(prompt);
  }

  /**
   * Build prompt for contact enrichment with YAML config
   */
  buildEnrichmentPromptWithConfig(contact: Contact): string {
    if (!this.contactEnrichmentConfig) {
      return this.buildEnhancementPrompt(contact);
    }

    try {
      const sanitizedContact = this.sanitizeContact(contact);
      const contactInfo = JSON.stringify({
        first_name: sanitizedContact.first_name,
        last_name: sanitizedContact.last_name,
        email: sanitizedContact.email,
        company: sanitizedContact.company,
        job_title: sanitizedContact.job_title,
        notes: sanitizedContact.notes,
      });

      // Sanitize the template before using it
      let prompt = this.contactEnrichmentConfig.prompt_template;

      // Check for injection in the template itself
      for (const pattern of this.injectionPatterns) {
        if (pattern.test(prompt)) {
          logger.error('[AIPromptBuilder] Injection pattern found in YAML template');
          return this.buildEnhancementPrompt(contact);
        }
      }

      prompt = prompt.replace('{contact_info}', contactInfo);
      return this.validatePromptLength(prompt);
    } catch (error) {
      logger.error('[AIPromptBuilder] Error building enrichment prompt from config', { error });
      return this.buildEnhancementPrompt(contact);
    }
  }

  /**
   * Build prompt for company tracking with YAML config
   */
  buildCompanyTrackingPrompt(email: string): string {
    const sanitizedEmail = this.sanitizeInput(email, MAX_EMAIL_LENGTH);
    const domain = sanitizedEmail.split('@')[1] || sanitizedEmail;
    const sanitizedDomain = this.sanitizeInput(domain, 253); // Max domain length

    if (!this.companyTrackingConfig) {
      return `Analyze and provide information about the company with domain: ${sanitizedDomain}

Provide ONLY factual, publicly available information about the company.
Do NOT include any personal or sensitive data.`;
    }

    try {
      // Sanitize the template before using it
      let prompt = this.companyTrackingConfig.prompt_template;

      // Check for injection in the template itself
      for (const pattern of this.injectionPatterns) {
        if (pattern.test(prompt)) {
          logger.error('[AIPromptBuilder] Injection pattern found in company tracking template');
          return `Analyze and provide information about the company with domain: ${sanitizedDomain}`;
        }
      }

      prompt = prompt.replace('{domain}', sanitizedDomain);
      return this.validatePromptLength(prompt);
    } catch (error) {
      logger.error('[AIPromptBuilder] Error building company tracking prompt from config', { error });
      return `Analyze and provide information about the company with domain: ${sanitizedDomain}`;
    }
  }

  /**
   * Validate prompt length and truncate if necessary
   */
  private validatePromptLength(prompt: string): string {
    if (prompt.length > MAX_PROMPT_LENGTH) {
      logger.warn('[AIPromptBuilder] Prompt exceeded maximum length, truncating', {
        originalLength: prompt.length,
        maxLength: MAX_PROMPT_LENGTH
      });
      return prompt.substring(0, MAX_PROMPT_LENGTH) + '\n[TRUNCATED]';
    }
    return prompt;
  }

  /**
   * Get fallback email template with sanitization
   */
  getFallbackTemplate(request: EmailTemplateRequest): string {
    const sanitizedContact = this.sanitizeContact(request.contact);
    const sanitizedPurpose = this.sanitizeInput(request.purpose, MAX_PURPOSE_LENGTH);

    const contactName = `${sanitizedContact.first_name || ''} ${
      sanitizedContact.last_name || ''
    }`.trim();

    // Determine template type from purpose
    let templateType = request.templateType || this.inferTemplateType(sanitizedPurpose);

    const templateFunc = DEFAULT_TEMPLATES[templateType];
    if (templateFunc) {
      return templateFunc(
        contactName,
        sanitizedContact.company || '',
        sanitizedContact.title || ''
      );
    }

    // Default to introduction if no match
    return DEFAULT_TEMPLATES[TemplateType.INTRODUCTION](
      contactName,
      sanitizedContact.company || '',
      sanitizedContact.title || ''
    );
  }

  /**
   * Get fallback summary with sanitization
   */
  getFallbackSummary(request: SummaryRequest): string {
    if (!request.contact || !request.notes) {
      return this.sanitizeInput(request.content, MAX_PROMPT_LENGTH) || 'No content to summarize';
    }

    const sanitizedContact = this.sanitizeContact(request.contact);
    const contactName = `${sanitizedContact.first_name || ''} ${
      sanitizedContact.last_name || ''
    }`.trim();

    let summary = `## Summary of Notes for ${contactName}\n\n`;

    if (request.notes && request.notes.length > 0) {
      summary += '### Chronological Notes:\n\n';

      const sortedNotes = [...request.notes].slice(0, 50).sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      sortedNotes.forEach((note) => {
        const date = new Date(note.created_at).toLocaleDateString();
        const sanitizedContent = this.sanitizeInput(note.content, MAX_NOTE_LENGTH);
        summary += `* ${date}: ${sanitizedContent.substring(0, 100)}${
          sanitizedContent.length > 100 ? '...' : ''
        }\n`;
      });

      summary += '\n### Possible Action Items:\n\n';
      summary += '* Review the full notes for specific action items\n';
      summary += '* Schedule follow-up if needed\n';

      if (sortedNotes.length > 0) {
        const mostRecent = sortedNotes[sortedNotes.length - 1];
        summary += '\n### Most Recent Note in Full:\n\n';
        summary += this.sanitizeInput(mostRecent.content, MAX_NOTE_LENGTH) + '\n';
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

  /**
   * Load YAML config for contact enrichment
   */
  private loadContactEnrichmentConfig(): ContactEnrichmentConfig | null {
    try {
      const configPath = 'agent_configs/contact_enrichment.yaml';
      if (fs.existsSync(configPath)) {
        const file = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(file) as ContactEnrichmentConfig;

        // Validate config doesn't contain injection patterns
        if (this.validateYamlConfig(config.prompt_template)) {
          logger.info('[AIPromptBuilder] Contact enrichment config loaded');
          return config;
        } else {
          logger.error('[AIPromptBuilder] Contact enrichment config contains potential injection');
          return null;
        }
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

        // Validate config doesn't contain injection patterns
        if (this.validateYamlConfig(config.prompt_template)) {
          logger.info('[AIPromptBuilder] Company tracking config loaded');
          return config;
        } else {
          logger.error('[AIPromptBuilder] Company tracking config contains potential injection');
          return null;
        }
      }
    } catch (error) {
      logger.error('[AIPromptBuilder] Failed to load company tracking config', { error });
    }
    return null;
  }

  /**
   * Validate YAML config for injection patterns
   */
  private validateYamlConfig(template: string): boolean {
    for (const pattern of this.injectionPatterns) {
      if (pattern.test(template)) {
        return false;
      }
    }
    return true;
  }
}