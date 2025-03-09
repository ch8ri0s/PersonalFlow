const { MistralClient } = require('@mistralai/mistralai');
const fetch = require('node-fetch');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

/**
 * AIService handles AI operations with different providers
 */
class AIService {
  constructor(settingsService) {
    this.settingsService = settingsService;
    this.mistralClient = null;
    this.apiKeys = {
      mistral: null,
      openai: null,
      anthropic: null
    };
    
    this.modelMap = {
      mistral: 'mistral-tiny',
      openai: 'gpt-4',
      anthropic: 'claude-3-haiku-20240307'
    };
    
    // Initialize the service
    this.initialize();
  }

  /**
   * Initialize the AI service
   */
  async initialize() {
    try {
      // Load settings
      const settings = await this.settingsService.getSettings();
      
      // Check if AI is enabled
      if (!settings.aiEnabled) {
        console.log('AI features are disabled');
        return;
      }
      
      // Get AI model
      const aiModel = settings.aiModel || 'local';
      
      // Load API keys
      if (aiModel === 'mistral' && settings.mistralApiKey) {
        this.apiKeys.mistral = settings.mistralApiKey;
        this.mistralClient = new MistralClient(this.apiKeys.mistral);
      } else if (aiModel === 'openai' && settings.openaiApiKey) {
        this.apiKeys.openai = settings.openaiApiKey;
      } else if (aiModel === 'anthropic' && settings.anthropicApiKey) {
        this.apiKeys.anthropic = settings.anthropicApiKey;
      }
      
      console.log('AI Service initialized with model:', aiModel);
    } catch (error) {
      console.error('Error initializing AI service:', error);
    }
  }

  /**
   * Generate outreach template for a contact
   * @param {Object} contact - Contact data
   * @param {string} purpose - Purpose of the outreach
   * @returns {Promise<string>} - Generated template
   */
  async generateOutreachTemplate(contact, purpose) {
    try {
      // Get AI model from settings
      const settings = await this.settingsService.getSettings();
      const aiModel = settings.aiModel || 'local';
      
      // Generate prompt
      const prompt = this.createOutreachPrompt(contact, purpose);
      
      // Generate template based on model
      switch (aiModel) {
        case 'mistral':
          return await this.generateWithMistral(prompt);
        case 'openai':
          return await this.generateWithOpenAI(prompt);
        case 'anthropic':
          return await this.generateWithAnthropic(prompt);
        case 'local':
        default:
          // For local models, we'd use a local implementation
          // But for now, use Mistral if API key is available, or return fallback
          if (this.apiKeys.mistral) {
            return await this.generateWithMistral(prompt);
          } else {
            return this.getFallbackTemplate(contact, purpose);
          }
      }
    } catch (error) {
      console.error('Error generating outreach template:', error);
      return this.getFallbackTemplate(contact, purpose);
    }
  }

  /**
   * Summarize notes for a contact
   * @param {Object} contact - Contact data
   * @param {Array} notes - Notes to summarize
   * @returns {Promise<string>} - Generated summary
   */
  async summarizeNotes(contact, notes) {
    try {
      // Get AI model from settings
      const settings = await this.settingsService.getSettings();
      const aiModel = settings.aiModel || 'local';
      
      // Generate prompt
      const prompt = this.createSummaryPrompt(contact, notes);
      
      // Generate summary based on model
      switch (aiModel) {
        case 'mistral':
          return await this.generateWithMistral(prompt);
        case 'openai':
          return await this.generateWithOpenAI(prompt);
        case 'anthropic':
          return await this.generateWithAnthropic(prompt);
        case 'local':
        default:
          // For local models, we'd use a local implementation
          // But for now, use Mistral if API key is available, or return fallback
          if (this.apiKeys.mistral) {
            return await this.generateWithMistral(prompt);
          } else {
            return this.getFallbackSummary(contact, notes);
          }
      }
    } catch (error) {
      console.error('Error generating notes summary:', error);
      return this.getFallbackSummary(contact, notes);
    }
  }

  /**
   * Create prompt for outreach template
   * @param {Object} contact - Contact data
   * @param {string} purpose - Purpose of the outreach
   * @returns {string} - Formatted prompt
   */
  createOutreachPrompt(contact, purpose) {
    return `
      You are a professional email writer. 
      Generate a personalized outreach email template for the following person:
      
      Name: ${contact.full_name}
      Company: ${contact.company || 'Not specified'}
      Job Title: ${contact.job_title || 'Not specified'}
      
      Purpose of outreach: ${purpose}
      
      The email should be concise, professional, and conversational. 
      Include a clear call to action and a professional signature.
      
      Format the output as a ready-to-use email template with Subject line and Body.
    `;
  }

  /**
   * Create prompt for notes summary
   * @param {Object} contact - Contact data
   * @param {Array} notes - Notes to summarize
   * @returns {string} - Formatted prompt
   */
  createSummaryPrompt(contact, notes) {
    return `
      You are an assistant summarizing meeting notes.
      Provide a concise summary of the following notes for ${contact.full_name} (${contact.job_title || 'No title'} at ${contact.company || 'Unknown company'}):
      
      ${notes.map(note => `- ${note.content} (${new Date(note.created_at).toDateString()})`).join('\n')}
      
      The summary should:
      1. Highlight key points discussed
      2. List any action items or follow-ups
      3. Identify important dates or deadlines mentioned
      4. Be concise and well-structured
    `;
  }

  /**
   * Generate text with Mistral AI
   * @param {string} prompt - Input prompt
   * @returns {Promise<string>} - Generated text
   */
  async generateWithMistral(prompt) {
    try {
      if (!this.mistralClient) {
        if (this.apiKeys.mistral) {
          this.mistralClient = new MistralClient(this.apiKeys.mistral);
        } else {
          throw new Error('Mistral API key not configured');
        }
      }
      
      const response = await this.mistralClient.chat({
        model: this.modelMap.mistral,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
        max_tokens: 1000
      });
      
      return response.choices[0].message.content;
    } catch (error) {
      console.error('Error generating with Mistral:', error);
      throw error;
    }
  }

  /**
   * Generate text with OpenAI
   * @param {string} prompt - Input prompt
   * @returns {Promise<string>} - Generated text
   */
  async generateWithOpenAI(prompt) {
    try {
      if (!this.apiKeys.openai) {
        throw new Error('OpenAI API key not configured');
      }
      
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKeys.openai}`
        },
        body: JSON.stringify({
          model: this.modelMap.openai,
          messages: [
            { role: 'system', content: 'You are a helpful assistant.' },
            { role: 'user', content: prompt }
          ],
          temperature: 0.7,
          max_tokens: 1000
        })
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(`OpenAI API error: ${data.error?.message || response.statusText}`);
      }
      
      return data.choices[0].message.content;
    } catch (error) {
      console.error('Error generating with OpenAI:', error);
      throw error;
    }
  }

  /**
   * Generate text with Anthropic Claude
   * @param {string} prompt - Input prompt
   * @returns {Promise<string>} - Generated text
   */
  async generateWithAnthropic(prompt) {
    try {
      if (!this.apiKeys.anthropic) {
        throw new Error('Anthropic API key not configured');
      }
      
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKeys.anthropic,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: this.modelMap.anthropic,
          messages: [
            { role: 'user', content: prompt }
          ],
          max_tokens: 1000
        })
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(`Anthropic API error: ${data.error?.message || response.statusText}`);
      }
      
      return data.content[0].text;
    } catch (error) {
      console.error('Error generating with Anthropic:', error);
      throw error;
    }
  }

  /**
   * Get fallback template (used when AI generation fails)
   * @param {Object} contact - Contact data
   * @param {string} purpose - Purpose of the outreach
   * @returns {string} - Fallback template
   */
  getFallbackTemplate(contact, purpose) {
    const currentDate = new Date().toLocaleDateString();
    const templates = {
      'follow-up': `
Subject: Follow-up regarding our previous conversation

Hi ${contact.full_name},

I hope this email finds you well. I wanted to follow up on our previous conversation about [specific topic].

[Personalized message based on your last interaction]

Would you be available for a quick call next week to discuss this further?

Best regards,
[Your Name]
      `,
      'introduction': `
Subject: Introduction and potential collaboration

Hi ${contact.full_name},

I hope this email finds you well. My name is [Your Name] and I [brief introduction about yourself and your role].

I recently came across your work at ${contact.company || 'your company'} and was impressed by [something specific you admire about their work].

I'd love to connect and explore potential ways we might collaborate.

Would you be open to a brief conversation in the coming weeks?

Best regards,
[Your Name]
      `,
      'request': `
Subject: Request for [specific ask]

Hi ${contact.full_name},

I hope you're doing well. I'm reaching out because [reason for your request].

[Specific details about your request]

Please let me know if this is something you might be able to help with, or if there's someone else I should connect with.

Thank you for your time and consideration.

Best regards,
[Your Name]
      `
    };
    
    // Return specific template or a generic one if purpose doesn't match
    return templates[purpose.toLowerCase()] || `
Subject: Regarding ${purpose}

Hi ${contact.full_name},

I hope this email finds you well. I'm reaching out regarding ${purpose}.

[Your personalized message here]

I look forward to hearing from you.

Best regards,
[Your Name]
    `;
  }

  /**
   * Get fallback summary (used when AI generation fails)
   * @param {Object} contact - Contact data
   * @param {Array} notes - Notes to summarize
   * @returns {string} - Fallback summary
   */
  getFallbackSummary(contact, notes) {
    if (!notes || notes.length === 0) {
      return `No notes available for ${contact.full_name}.`;
    }
    
    // Get the most recent 3 notes
    const recentNotes = notes.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 3);
    
    return `
Summary of recent notes for ${contact.full_name}:

${recentNotes.map(note => `- ${note.content.substring(0, 100)}${note.content.length > 100 ? '...' : ''} (${new Date(note.created_at).toLocaleDateString()})`).join('\n')}

Note: This is an automated summary. For complete notes, please review all entries.
    `;
  }
}

module.exports = AIService; 