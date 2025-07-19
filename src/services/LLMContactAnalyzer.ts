/**
 * LLM Contact Analyzer Service
 * Uses local LLM to analyze Gmail contact relevance and relationship strength
 */

import { logger } from '../utils/logger';
import { BaseService } from './BaseService';
import PromptManager from './PromptManager';
import AIService from './AIService';

export interface EmailContext {
  subject: string;
  snippet: string;
  direction: 'sent' | 'received';
  responseTime?: number; // Time to respond in hours
  threadLength?: number; // Conversation depth
  emailType: string; // 'business' | 'personal' | 'automated' | 'marketing'
  urgencyLevel: string; // 'high' | 'medium' | 'low'
  sentimentTone: string; // 'positive' | 'neutral' | 'negative'
  requiresResponse: boolean;
  hasAttachments: boolean;
  fromDomain: string;
}

export interface CalendarEventContext {
  summary: string;
  attendeeCount: number;
  date: string;
  duration?: number; // in minutes
  isRecurring?: boolean;
}

export interface RelationshipSignals {
  responseRate: number; // How often they respond (0-100)
  initiationRate: number; // How often they initiate (0-100)
  meetingFrequency: number; // Meetings per month
  projectCollaboration: boolean;
  personalConnection: boolean;
  avgResponseTime: number; // Average response time in hours
  avgThreadDepth: number; // Average conversation length
  businessHoursPercent: number; // % of emails during business hours
  weekendCommunication: number; // % of emails on weekends
}

export interface EnhancedContactData {
  email: string;
  name: string;
  frequency: number;
  lastContact: Date;
  daysSinceLastContact: number;
  emailContexts: EmailContext[];
  calendarEvents: CalendarEventContext[];
  relationshipSignals: RelationshipSignals;
}

export interface ContactRelevanceAnalysis {
  relationship_strength: number; // 0.0-1.0
  business_relevance: number; // 0.0-1.0
  engagement_quality: number; // 0.0-1.0
  relationship_type: string; // 'colleague', 'client', etc.
  priority_score: number; // 0.0-1.0
  key_indicators: string[]; // 3-5 specific reasons
  suggested_action: string; // 'high_priority_add', 'add_to_contacts', etc.
  confidence: number; // 0.0-1.0
}

export interface EmailClassification {
  email_type: string;
  urgency_level: string;
  sentiment_tone: string;
  requires_response: boolean;
  confidence: number;
}

export interface ContactEnrichment {
  full_name: string | null;
  job_title: string | null;
  company_name: string | null;
  phone_number: string | null;
  location: string | null;
  department: string | null;
  professional_interests: string[];
  relationship_context: string | null;
  confidence_level: number;
}

export class LLMContactAnalyzer extends BaseService {
  private promptManager: PromptManager;
  private aiService: AIService;
  private analysisCache: Map<string, ContactRelevanceAnalysis> = new Map();
  private classificationCache: Map<string, EmailClassification> = new Map();

  constructor(promptManager: PromptManager, aiService: AIService) {
    super('LLMContactAnalyzer');
    this.promptManager = promptManager;
    this.aiService = aiService;
  }

  protected async initializeService(): Promise<void> {
    // Ensure prompt manager is initialized
    if (!this.promptManager.isInitialized()) {
      await this.promptManager.initialize();
    }

    // Verify AI service is available
    if (!this.aiService || typeof this.aiService.initialize !== 'function') {
      logger.warn('AIService not available, LLM analysis will use fallback');
    }

    logger.info('LLMContactAnalyzer initialized successfully');
  }

  /**
   * Analyze contact relevance using LLM
   */
  async analyzeContactRelevance(
    contactData: EnhancedContactData
  ): Promise<ContactRelevanceAnalysis> {
    await this.ensureInitialized();

    const cacheKey = this.generateCacheKey(contactData);
    
    // Check cache first
    if (this.analysisCache.has(cacheKey)) {
      logger.debug('Using cached contact analysis', { email: contactData.email });
      return this.analysisCache.get(cacheKey)!;
    }

    try {
      // Prepare variables for prompt template
      const promptVariables = {
        name: contactData.name,
        email: contactData.email,
        frequency: contactData.frequency,
        lastContact: contactData.lastContact.toLocaleDateString(),
        daysSinceLastContact: contactData.daysSinceLastContact,
        responseRate: contactData.relationshipSignals.responseRate,
        initiationRate: contactData.relationshipSignals.initiationRate,
        meetingCount: contactData.calendarEvents.length,
        avgResponseTime: contactData.relationshipSignals.avgResponseTime,
        avgThreadDepth: contactData.relationshipSignals.avgThreadDepth,
        businessHoursPercent: contactData.relationshipSignals.businessHoursPercent,
        weekendCommunication: contactData.relationshipSignals.weekendCommunication,
        emailContexts: contactData.emailContexts,
        calendarEvents: contactData.calendarEvents.map(event => ({
          ...event,
          attendeeCount: event.attendeeCount
        }))
      };

      // Get rendered prompt
      const prompt = await this.promptManager.getPrompt(
        'gmail-contact-analysis',
        'relationship_analysis',
        promptVariables
      );

      // Get prompt settings
      const settings = this.promptManager.getPromptSettings(
        'gmail-contact-analysis',
        'relationship_analysis'
      );

      // Analyze with LLM
      const aiResponse = await this.aiService.generateResponse(prompt, {
        temperature: settings?.temperature || 0.1,
        maxTokens: settings?.max_tokens || 600,
        systemPrompt: "You are an expert at analyzing professional relationships and contact relevance. Always respond with valid JSON only.",
        metadata: {
          email: contactData.email,
          feature: 'gmail_contact_analysis',
          operation: 'analyze_contact_relevance',
          contactFrequency: contactData.frequency,
          daysSinceLastContact: contactData.daysSinceLastContact,
          emailContextCount: contactData.emailContexts.length,
          calendarEventCount: contactData.calendarEvents.length
        },
        tags: ['gmail-analysis', 'contact-relevance', 'relationship-strength']
      });

      // Parse LLM response - handle ServiceResult format
      const responseText = aiResponse.success ? aiResponse.data : aiResponse.error;
      if (!responseText) {
        throw new Error('No response from AI service');
      }

      const analysis = this.parseLLMResponse<ContactRelevanceAnalysis>(
        responseText,
        'contact analysis'
      );

      // Validate analysis
      this.validateContactAnalysis(analysis);

      // Cache result
      this.analysisCache.set(cacheKey, analysis);

      logger.info('Contact analysis completed', {
        email: contactData.email,
        relationshipType: analysis.relationship_type,
        priorityScore: analysis.priority_score,
        suggestedAction: analysis.suggested_action
      });

      return analysis;

    } catch (error) {
      logger.error('LLM contact analysis failed, using fallback', {
        email: contactData.email,
        error: error instanceof Error ? error.message : String(error)
      });

      // Return fallback analysis
      return this.generateFallbackAnalysis(contactData);
    }
  }

  /**
   * Classify individual emails using LLM
   */
  async classifyEmail(
    subject: string,
    snippet: string,
    fromDomain: string,
    hasAttachments: boolean = false
  ): Promise<EmailClassification> {
    await this.ensureInitialized();

    const cacheKey = `${subject}:${snippet}:${fromDomain}:${hasAttachments}`;
    
    if (this.classificationCache.has(cacheKey)) {
      return this.classificationCache.get(cacheKey)!;
    }

    try {
      const promptVariables = {
        subject,
        snippet,
        fromDomain,
        hasAttachments
      };

      const prompt = await this.promptManager.getPrompt(
        'gmail-contact-analysis',
        'email_classification',
        promptVariables
      );

      const settings = this.promptManager.getPromptSettings(
        'gmail-contact-analysis',
        'email_classification'
      );

      const aiResponse = await this.aiService.generateResponse(prompt, {
        temperature: settings?.temperature || 0.2,
        maxTokens: settings?.max_tokens || 200,
        systemPrompt: "You are an expert at classifying email types. Always respond with valid JSON only.",
        metadata: {
          feature: 'gmail_contact_analysis',
          operation: 'classify_email',
          fromDomain: fromDomain,
          hasAttachments: hasAttachments,
          subjectLength: subject.length
        },
        tags: ['gmail-analysis', 'email-classification', 'message-type']
      });

      const responseText = aiResponse.success ? aiResponse.data : aiResponse.error;
      if (!responseText) {
        throw new Error('No response from AI service');
      }

      const classification = this.parseLLMResponse<EmailClassification>(
        responseText,
        'email classification'
      );

      this.classificationCache.set(cacheKey, classification);
      return classification;

    } catch (error) {
      logger.warn('Email classification failed, using fallback', {
        subject,
        error: error instanceof Error ? error.message : String(error)
      });

      return this.generateFallbackEmailClassification(subject, snippet, fromDomain);
    }
  }

  /**
   * Enrich contact data by analyzing email signatures and content
   */
  async enrichContactData(
    email: string,
    knownName: string,
    emailSignatures: string[],
    emailSubjects: string[]
  ): Promise<ContactEnrichment> {
    await this.ensureInitialized();

    try {
      const promptVariables = {
        email,
        knownName,
        emailSignatures,
        emailSubjects
      };

      const prompt = await this.promptManager.getPrompt(
        'gmail-contact-analysis',
        'contact_enrichment',
        promptVariables
      );

      const settings = this.promptManager.getPromptSettings(
        'gmail-contact-analysis',
        'contact_enrichment'
      );

      const aiResponse = await this.aiService.generateResponse(prompt, {
        temperature: settings?.temperature || 0.1,
        maxTokens: settings?.max_tokens || 400,
        systemPrompt: "You are an expert at extracting contact information from email communications. Always respond with valid JSON only.",
        metadata: {
          email: email,
          feature: 'gmail_contact_analysis',
          operation: 'enrich_contact_data',
          knownName: knownName,
          signatureCount: emailSignatures.length,
          subjectCount: emailSubjects.length
        },
        tags: ['gmail-analysis', 'contact-enrichment', 'data-extraction']
      });

      const responseText = aiResponse.success ? aiResponse.data : aiResponse.error;
      if (!responseText) {
        throw new Error('No response from AI service');
      }

      const enrichment = this.parseLLMResponse<ContactEnrichment>(
        responseText,
        'contact enrichment'
      );

      logger.debug('Contact enrichment completed', {
        email,
        foundJobTitle: !!enrichment.job_title,
        foundCompany: !!enrichment.company_name,
        confidenceLevel: enrichment.confidence_level
      });

      return enrichment;

    } catch (error) {
      logger.warn('Contact enrichment failed', {
        email,
        error: error instanceof Error ? error.message : String(error)
      });

      return {
        full_name: null,
        job_title: null,
        company_name: null,
        phone_number: null,
        location: null,
        department: null,
        professional_interests: [],
        relationship_context: null,
        confidence_level: 0.0
      };
    }
  }

  /**
   * Calculate relationship signals from email data
   */
  calculateRelationshipSignals(
    emailContexts: EmailContext[],
    userEmail: string
  ): RelationshipSignals {
    if (emailContexts.length === 0) {
      return {
        responseRate: 0,
        initiationRate: 0,
        meetingFrequency: 0,
        projectCollaboration: false,
        personalConnection: false,
        avgResponseTime: 0,
        avgThreadDepth: 0,
        businessHoursPercent: 0,
        weekendCommunication: 0
      };
    }

    const sentEmails = emailContexts.filter(e => e.direction === 'sent');
    const receivedEmails = emailContexts.filter(e => e.direction === 'received');
    
    // Calculate response rate (received emails that required response / total received requiring response)
    const receivedRequiringResponse = receivedEmails.filter(e => e.requiresResponse);
    const respondedTo = sentEmails.filter(e => 
      receivedRequiringResponse.some(r => Math.abs(
        new Date(e.subject).getTime() - new Date(r.subject).getTime()
      ) < 24 * 60 * 60 * 1000) // Within 24 hours
    );
    
    const responseRate = receivedRequiringResponse.length > 0 
      ? (respondedTo.length / receivedRequiringResponse.length) * 100 
      : 0;

    // Calculate initiation rate
    const initiationRate = emailContexts.length > 0
      ? (sentEmails.length / emailContexts.length) * 100
      : 0;

    // Calculate average response time
    const responseTimes = emailContexts
      .filter(e => e.responseTime !== undefined)
      .map(e => e.responseTime!);
    const avgResponseTime = responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;

    // Calculate average thread depth
    const threadDepths = emailContexts
      .filter(e => e.threadLength !== undefined)
      .map(e => e.threadLength!);
    const avgThreadDepth = threadDepths.length > 0
      ? threadDepths.reduce((a, b) => a + b, 0) / threadDepths.length
      : 1;

    // Detect collaboration patterns
    const businessEmails = emailContexts.filter(e => 
      e.emailType === 'business_project' || e.emailType === 'business_meeting'
    );
    const projectCollaboration = businessEmails.length >= 3;

    const personalEmails = emailContexts.filter(e => e.emailType === 'personal');
    const personalConnection = personalEmails.length > 0;

    // Calculate business hours percentage (assuming 9 AM - 5 PM)
    // This would need actual timestamp data - placeholder for now
    const businessHoursPercent = 75; // Default assumption

    // Calculate weekend communication percentage
    // This would need actual timestamp data - placeholder for now
    const weekendCommunication = 15; // Default assumption

    return {
      responseRate: Math.round(responseRate),
      initiationRate: Math.round(initiationRate),
      meetingFrequency: businessEmails.length, // Approximate
      projectCollaboration,
      personalConnection,
      avgResponseTime: Math.round(avgResponseTime),
      avgThreadDepth: Math.round(avgThreadDepth),
      businessHoursPercent,
      weekendCommunication
    };
  }

  /**
   * Clear analysis cache
   */
  clearCache(): void {
    this.analysisCache.clear();
    this.classificationCache.clear();
    logger.info('LLM analysis cache cleared');
  }

  /**
   * Parse LLM response and handle errors
   */
  private parseLLMResponse<T>(response: string, context: string): T {
    try {
      // Clean up response - remove any text before/after JSON
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('No JSON found in response');
      }

      const cleanResponse = jsonMatch[0];
      return JSON.parse(cleanResponse) as T;
    } catch (error) {
      logger.error('Failed to parse LLM response', {
        context,
        response: response.substring(0, 200),
        error: error instanceof Error ? error.message : String(error)
      });
      throw new Error(`Invalid LLM response for ${context}`);
    }
  }

  /**
   * Validate contact analysis response
   */
  private validateContactAnalysis(analysis: ContactRelevanceAnalysis): void {
    const requiredFields = [
      'relationship_strength', 'business_relevance', 'engagement_quality',
      'relationship_type', 'priority_score', 'suggested_action', 'confidence'
    ];

    for (const field of requiredFields) {
      if (!(field in analysis)) {
        throw new Error(`Missing required field: ${field}`);
      }
    }

    // Validate score ranges
    const scoreFields = ['relationship_strength', 'business_relevance', 'engagement_quality', 'priority_score', 'confidence'];
    for (const field of scoreFields) {
      const value = (analysis as any)[field];
      if (typeof value !== 'number' || value < 0 || value > 1) {
        throw new Error(`Invalid score for ${field}: ${value}`);
      }
    }
  }

  /**
   * Generate fallback analysis when LLM fails
   */
  private generateFallbackAnalysis(contactData: EnhancedContactData): ContactRelevanceAnalysis {
    const frequencyScore = Math.min(contactData.frequency / 10, 1);
    const recencyScore = Math.max(0, 1 - (contactData.daysSinceLastContact / 30));
    const priorityScore = (frequencyScore * 0.6) + (recencyScore * 0.4);

    return {
      relationship_strength: frequencyScore,
      business_relevance: 0.7, // Default assumption
      engagement_quality: contactData.relationshipSignals.responseRate / 100,
      relationship_type: 'colleague',
      priority_score: priorityScore,
      key_indicators: [
        `${contactData.frequency} total interactions`,
        `Last contact ${contactData.daysSinceLastContact} days ago`,
        'Fallback analysis - LLM unavailable'
      ],
      suggested_action: priorityScore > 0.6 ? 'add_to_contacts' : 'monitor',
      confidence: 0.5 // Lower confidence for fallback
    };
  }

  /**
   * Generate fallback email classification
   */
  private generateFallbackEmailClassification(
    subject: string,
    snippet: string,
    fromDomain: string
  ): EmailClassification {
    // Simple rule-based classification
    const lowerSubject = subject.toLowerCase();
    const lowerSnippet = snippet.toLowerCase();
    const lowerFromDomain = fromDomain.toLowerCase();

    // Check for automated email patterns first
    const automatedPatterns = [
      'noreply@', 'no-reply@', 'donotreply@', 'do-not-reply@', 'newsletter@',
      'support@', 'admin@', 'system@', 'notifications@', 'alerts@', 'info@',
      'mailer@', 'bounce@'
    ];
    
    if (automatedPatterns.some(pattern => lowerFromDomain.includes(pattern))) {
      return {
        email_type: 'automated',
        urgency_level: 'low',
        sentiment_tone: 'neutral',
        requires_response: false,
        confidence: 0.9 // High confidence for automated patterns
      };
    }

    let email_type = 'business_casual';
    if (lowerSubject.includes('meeting') || lowerSubject.includes('calendar')) {
      email_type = 'business_meeting';
    } else if (lowerSubject.includes('project') || lowerSubject.includes('task')) {
      email_type = 'business_project';
    } else if (lowerSubject.includes('newsletter') || lowerSubject.includes('unsubscribe')) {
      email_type = 'marketing';
    }

    let urgency_level = 'medium';
    if (lowerSubject.includes('urgent') || lowerSubject.includes('asap')) {
      urgency_level = 'high';
    } else if (lowerSubject.includes('fyi') || lowerSubject.includes('update')) {
      urgency_level = 'low';
    }

    return {
      email_type,
      urgency_level,
      sentiment_tone: 'neutral',
      requires_response: !email_type.includes('automated'),
      confidence: 0.6 // Lower confidence for rule-based classification
    };
  }

  /**
   * Generate cache key for contact analysis
   */
  private generateCacheKey(contactData: EnhancedContactData): string {
    // Create a hash based on key contact data that affects analysis
    const keyData = {
      email: contactData.email,
      frequency: contactData.frequency,
      lastContact: contactData.lastContact.getTime(),
      emailCount: contactData.emailContexts.length,
      calendarCount: contactData.calendarEvents.length
    };
    
    return `contact_analysis:${JSON.stringify(keyData)}`;
  }
}

export default LLMContactAnalyzer;