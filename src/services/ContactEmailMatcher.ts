/**
 * ContactEmailMatcher Service
 * Handles matching email addresses to existing contacts for Gmail integration
 */

import { logger } from '../utils/logger';
import { Contact } from '../types/database';
import type { DatabaseService as DatabaseServiceType } from '../types/services';
import { randomUUID } from 'crypto';

export interface ContactMatch {
  contact: Contact;
  matchType: 'exact' | 'fuzzy' | 'domain';
  confidence: number; // 0-1 scale
  matchedEmail: string;
}

export interface EmailExtraction {
  email: string;
  name?: string;
  domain: string;
}

export interface SyncResult {
  success: boolean;
  contactsUpdated: number;
  interactionsCreated: number;
  errors: string[];
  message?: string;
}

export interface ContactInteraction {
  id?: string;
  contact_id: string;
  interaction_type: 'email_sent' | 'email_received' | 'meeting' | 'calendar_event';
  interaction_date: Date;
  metadata: {
    subject?: string;
    from?: string;
    to?: string;
    message_id?: string;
    event_title?: string;
    attendees?: string[];
  };
  created_at?: Date;
}

/**
 * Service for matching email addresses to contacts and managing email interactions
 */
export class ContactEmailMatcher {
  private db: DatabaseServiceType;
  private initialized = false;

  constructor(db: DatabaseServiceType) {
    if (!db) {
      throw new Error('Database service is required for ContactEmailMatcher');
    }
    this.db = db;
  }

  /**
   * Initialize the service
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Verify database connection
      if (!this.db.isConnected()) {
        await this.db.initialize();
      }

      // Verify contacts table exists
      const tableExists = await this.db.dbGet(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='contacts'"
      );
      
      if (!tableExists) {
        throw new Error('Contacts table not found in database');
      }

      this.initialized = true;
      logger.info('ContactEmailMatcher initialized successfully');
    } catch (error) {
      this.initialized = false;
      logger.error('Failed to initialize ContactEmailMatcher:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      throw error;
    }
  }

  /**
   * Extract email address and domain from email string
   */
  public extractEmailInfo(emailString: string): EmailExtraction | null {
    try {
      // Handle format: "Name <email@domain.com>" or just "email@domain.com"
      const emailRegex = /(?:([^<>]+?)\s*<)?([^<>\s]+@[^<>\s]+\.[^<>\s]+)>?/;
      const match = emailString.match(emailRegex);
      
      if (!match || !match[2]) {
        return null;
      }

      const email = match[2].toLowerCase().trim();
      const name = match[1] ? match[1].trim().replace(/^"(.*)"$/, '$1') : undefined;
      const domain = email.split('@')[1];

      return {
        email,
        name,
        domain
      };
    } catch (error) {
      logger.warn('Failed to extract email info:', { 
        emailString, 
        error: error instanceof Error ? error.message : String(error) 
      });
      return null;
    }
  }

  /**
   * Find contacts by exact email match
   */
  public async findContactsByEmail(emails: string[]): Promise<ContactMatch[]> {
    await this.ensureInitialized();

    if (!emails.length) {
      return [];
    }

    try {
      const placeholders = emails.map(() => '?').join(',');
      const normalizedEmails = emails.map(email => {
        const extracted = this.extractEmailInfo(email);
        return extracted ? extracted.email : email.toLowerCase().trim();
      });

      const contacts = await this.db.dbAll(
        `SELECT * FROM contacts WHERE LOWER(email) IN (${placeholders})`,
        normalizedEmails
      ) as Contact[];

      const matches: ContactMatch[] = [];
      
      for (const contact of contacts) {
        if (contact.email) {
          const matchedEmail = normalizedEmails.find(email => 
            email === contact.email!.toLowerCase()
          );
          
          if (matchedEmail) {
            matches.push({
              contact,
              matchType: 'exact',
              confidence: 1.0,
              matchedEmail
            });
          }
        }
      }

      logger.debug('Found exact email matches:', { 
        emailCount: emails.length, 
        matchCount: matches.length 
      });

      return matches;
    } catch (error) {
      logger.error('Error finding contacts by email:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      return [];
    }
  }

  /**
   * Find contacts by company domain
   */
  public async findContactsByDomain(domain: string): Promise<Contact[]> {
    await this.ensureInitialized();

    try {
      const normalizedDomain = domain.toLowerCase().trim();
      
      // Find contacts with email addresses from this domain
      const contacts = await this.db.dbAll(
        'SELECT * FROM contacts WHERE email LIKE ? OR company LIKE ?',
        [`%@${normalizedDomain}`, `%${normalizedDomain}%`]
      ) as Contact[];

      logger.debug('Found domain matches:', { 
        domain: normalizedDomain, 
        contactCount: contacts.length 
      });

      return contacts;
    } catch (error) {
      logger.error('Error finding contacts by domain:', { 
        domain,
        error: error instanceof Error ? error.message : String(error) 
      });
      return [];
    }
  }

  /**
   * Suggest potential contact matches using fuzzy matching
   */
  public async suggestContactMatches(emailString: string): Promise<ContactMatch[]> {
    await this.ensureInitialized();

    const extracted = this.extractEmailInfo(emailString);
    if (!extracted) {
      return [];
    }

    try {
      const matches: ContactMatch[] = [];

      // 1. Try exact email match first
      const exactMatches = await this.findContactsByEmail([extracted.email]);
      matches.push(...exactMatches);

      // 2. If no exact match, try domain-based matching
      if (matches.length === 0) {
        const domainContacts = await this.findContactsByDomain(extracted.domain);
        
        for (const contact of domainContacts) {
          matches.push({
            contact,
            matchType: 'domain',
            confidence: 0.6,
            matchedEmail: extracted.email
          });
        }
      }

      // 3. If we have a name, try fuzzy name matching
      if (matches.length === 0 && extracted.name) {
        const nameMatches = await this.findContactsByName(extracted.name);
        
        for (const contact of nameMatches) {
          matches.push({
            contact,
            matchType: 'fuzzy',
            confidence: 0.4,
            matchedEmail: extracted.email
          });
        }
      }

      // Sort by confidence (highest first)
      matches.sort((a, b) => b.confidence - a.confidence);

      logger.debug('Contact match suggestions:', { 
        email: extracted.email, 
        matchCount: matches.length 
      });

      return matches;
    } catch (error) {
      logger.error('Error suggesting contact matches:', { 
        emailString,
        error: error instanceof Error ? error.message : String(error) 
      });
      return [];
    }
  }

  /**
   * Find contacts by name using fuzzy matching
   */
  private async findContactsByName(name: string): Promise<Contact[]> {
    try {
      const nameParts = name.toLowerCase().split(/\s+/);
      const conditions: string[] = [];
      const params: string[] = [];

      // Build search conditions for first and last name
      for (const part of nameParts) {
        if (part.length >= 2) {
          conditions.push('(LOWER(first_name) LIKE ? OR LOWER(last_name) LIKE ?)');
          params.push(`%${part}%`, `%${part}%`);
        }
      }

      if (conditions.length === 0) {
        return [];
      }

      const whereClause = conditions.join(' OR ');
      const contacts = await this.db.dbAll(
        `SELECT * FROM contacts WHERE ${whereClause}`,
        params
      ) as Contact[];

      return contacts;
    } catch (error) {
      logger.error('Error finding contacts by name:', { 
        name,
        error: error instanceof Error ? error.message : String(error) 
      });
      return [];
    }
  }

  /**
   * Create or update contact interaction record
   */
  public async recordInteraction(interaction: ContactInteraction): Promise<boolean> {
    await this.ensureInitialized();

    try {
      const interactionId = interaction.id || this.generateId();
      
      await this.db.dbRun(
        `INSERT OR REPLACE INTO contact_interactions 
         (id, contact_id, interaction_type, interaction_date, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          interactionId,
          interaction.contact_id,
          interaction.interaction_type,
          interaction.interaction_date.toISOString(),
          JSON.stringify(interaction.metadata),
          (interaction.created_at || new Date()).toISOString()
        ]
      );

      // Update contact's last_contacted date if this is more recent
      await this.updateContactLastContacted(
        interaction.contact_id, 
        interaction.interaction_date
      );

      logger.debug('Recorded contact interaction:', { 
        contactId: interaction.contact_id,
        type: interaction.interaction_type,
        date: interaction.interaction_date 
      });

      return true;
    } catch (error) {
      logger.error('Error recording contact interaction:', { 
        interaction,
        error: error instanceof Error ? error.message : String(error) 
      });
      return false;
    }
  }

  /**
   * Update contact's last contacted date if the new date is more recent
   */
  private async updateContactLastContacted(contactId: string, interactionDate: Date): Promise<void> {
    try {
      // Get current last_contacted date
      const contact = await this.db.dbGet(
        'SELECT last_contacted FROM contacts WHERE id = ?',
        [contactId]
      ) as { last_contacted?: string } | undefined;

      if (!contact) {
        logger.warn('Contact not found for last_contacted update:', { contactId });
        return;
      }

      const currentLastContacted = contact.last_contacted 
        ? new Date(contact.last_contacted) 
        : null;

      // Update if this interaction is more recent
      if (!currentLastContacted || interactionDate > currentLastContacted) {
        await this.db.dbRun(
          'UPDATE contacts SET last_contacted = ?, updated_at = ? WHERE id = ?',
          [
            interactionDate.toISOString(),
            new Date().toISOString(),
            contactId
          ]
        );

        logger.debug('Updated contact last_contacted:', { 
          contactId, 
          lastContacted: interactionDate.toISOString() 
        });
      }
    } catch (error) {
      logger.error('Error updating contact last_contacted:', { 
        contactId,
        interactionDate,
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }

  /**
   * Get recent interactions for a contact
   */
  public async getContactInteractions(
    contactId: string, 
    limit: number = 50
  ): Promise<ContactInteraction[]> {
    await this.ensureInitialized();

    try {
      const rows = await this.db.dbAll(
        `SELECT * FROM contact_interactions 
         WHERE contact_id = ? 
         ORDER BY interaction_date DESC 
         LIMIT ?`,
        [contactId, limit]
      ) as any[];

      return rows.map(row => ({
        id: row.id,
        contact_id: row.contact_id,
        interaction_type: row.interaction_type,
        interaction_date: new Date(row.interaction_date),
        metadata: JSON.parse(row.metadata || '{}'),
        created_at: new Date(row.created_at)
      }));
    } catch (error) {
      logger.error('Error getting contact interactions:', { 
        contactId,
        error: error instanceof Error ? error.message : String(error) 
      });
      return [];
    }
  }

  /**
   * Ensure service is initialized
   */
  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  /**
   * Generate unique ID for interactions
   */
  private generateId(): string {
    return randomUUID();
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('ContactEmailMatcher shut down');
  }
}

export default ContactEmailMatcher;