/**
 * LinkedIn Profile Parser
 *
 * Handles extraction and parsing of profile data from LinkedIn pages
 */

import { BrowserWindow } from 'electron';
import { logger } from '../../../utils/logger';
import {
  ScrapedProfile,
  Experience,
  Education,
  Certification,
  Language,
  Publication,
  Project,
  LinkedInError,
  LinkedInErrorType
} from './types';

export interface ParserConfig {
  timeout?: number;
  debug?: boolean;
}

export interface ParserStatus {
  profilesParsed: number;
  parseErrors: number;
  lastParseTime?: Date;
  averageParseTime?: number;
}

/**
 * Parses LinkedIn profile data from web pages
 */
export class LinkedInProfileParser {
  private config: Required<ParserConfig>;
  private stats: ParserStatus;

  constructor(config: ParserConfig = {}) {
    this.config = {
      timeout: config.timeout || 30000,
      debug: config.debug || false
    };

    this.stats = {
      profilesParsed: 0,
      parseErrors: 0
    };
  }

  /**
   * Parse profile data from a browser window
   */
  async parseProfile(browser: BrowserWindow, profileUrl?: string): Promise<ScrapedProfile> {
    const startTime = Date.now();

    try {
      logger.info('[LinkedInParser] Starting profile parse', { profileUrl });

      // Wait for profile to load
      await this.waitForProfileLoad(browser);

      // Extract all profile sections
      const [
        basicInfo,
        experience,
        education,
        skills,
        certifications,
        languages,
        publications,
        projects,
        recommendations
      ] = await Promise.all([
        this.extractBasicInfo(browser),
        this.extractExperience(browser),
        this.extractEducation(browser),
        this.extractSkills(browser),
        this.extractCertifications(browser),
        this.extractLanguages(browser),
        this.extractPublications(browser),
        this.extractProjects(browser),
        this.extractRecommendations(browser)
      ]);

      const profile = {
        ...basicInfo,
        profileUrl: profileUrl || browser.webContents.getURL(),
        experience,
        education,
        skills,
        certifications,
        languages,
        publications,
        projects,
        recommendations
      };

      // Update stats
      this.stats.profilesParsed++;
      this.stats.lastParseTime = new Date();

      const parseTime = Date.now() - startTime;
      this.updateAverageParseTime(parseTime);

      logger.info('[LinkedInParser] Profile parsed successfully', {
        name: `${profile.firstName} ${profile.lastName}`,
        parseTime
      });

      return profile as ScrapedProfile;

    } catch (error) {
      this.stats.parseErrors++;
      logger.error('[LinkedInParser] Failed to parse profile:', { error: error instanceof Error ? error.message : String(error) });

      throw new LinkedInError(
        LinkedInErrorType.PARSING_ERROR,
        'Failed to parse LinkedIn profile',
        { profileUrl, error }
      );
    }
  }

  /**
   * Wait for profile page to load
   */
  private async waitForProfileLoad(browser: BrowserWindow): Promise<void> {
    const maxWaitTime = this.config.timeout;
    const checkInterval = 500;
    const startTime = Date.now();

    while (Date.now() - startTime < maxWaitTime) {
      try {
        const isLoaded = await browser.webContents.executeJavaScript(`
          (function() {
            const profileSection = document.querySelector('.pv-top-card');
            const nameElement = document.querySelector('.pv-text-details__left-panel h1');
            return !!(profileSection && nameElement);
          })()
        `);

        if (isLoaded) {
          logger.debug('[LinkedInParser] Profile page loaded');
          return;
        }
      } catch {
        logger.debug('[LinkedInParser] Waiting for profile to load...');
      }

      await new Promise(resolve => setTimeout(resolve, checkInterval));
    }

    throw new LinkedInError(
      LinkedInErrorType.TIMEOUT_ERROR,
      'Profile page did not load in time'
    );
  }

  /**
   * Extract basic profile information
   */
  private async extractBasicInfo(browser: BrowserWindow): Promise<Partial<ScrapedProfile>> {
    try {
      const basicInfo = await browser.webContents.executeJavaScript(`
        (function() {
          const getTextContent = (selector) => {
            const element = document.querySelector(selector);
            return element ? element.textContent.trim() : '';
          };

          const getImageSrc = (selector) => {
            const element = document.querySelector(selector);
            return element ? element.src : '';
          };

          // Extract name
          const nameElement = document.querySelector('.pv-text-details__left-panel h1');
          const fullName = nameElement ? nameElement.textContent.trim() : '';
          const nameParts = fullName.split(' ');
          const firstName = nameParts[0] || '';
          const lastName = nameParts.slice(1).join(' ') || '';

          // Extract other basic info
          const headline = getTextContent('.pv-text-details__left-panel [data-field="headline"]');
          const location = getTextContent('.pv-text-details__left-panel [data-field="location"]');
          const about = getTextContent('#about ~ div .pv-shared-text-with-see-more span[aria-hidden="true"]');
          const connections = getTextContent('.pv-top-card--list-bullet li span').replace(/[^0-9]/g, '');

          // Extract profile picture
          const profilePicture = getImageSrc('.pv-top-card-profile-picture__image');

          // Extract background image
          const backgroundImage = getImageSrc('.profile-background-image img');

          // Extract current company
          const companyElement = document.querySelector('.pv-text-details__right-panel [aria-label*="Current company"]');
          const companyName = companyElement ? companyElement.textContent.trim() : '';

          // Extract industry from about section or experience
          const industryElement = document.querySelector('.pv-text-details__left-panel + * .text-body-small');
          const industry = industryElement ? industryElement.textContent.trim() : '';

          return {
            firstName,
            lastName,
            headline,
            location: { name: location },
            about,
            connections: connections ? parseInt(connections) : undefined,
            profilePicture,
            backgroundImage,
            company: companyName ? { name: companyName } : undefined,
            industry
          };
        })()
      `);

      return basicInfo;
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract basic info:', { error: error instanceof Error ? error.message : String(error) });
      return { firstName: '', lastName: '' };
    }
  }

  /**
   * Extract work experience
   */
  private async extractExperience(browser: BrowserWindow): Promise<Experience[]> {
    try {
      const experience = await browser.webContents.executeJavaScript(`
        (function() {
          const experiences = [];
          const experienceSection = document.querySelector('#experience');

          if (!experienceSection) return experiences;

          const items = experienceSection.parentElement.querySelectorAll('.pvs-entity');

          items.forEach(item => {
            const titleElement = item.querySelector('.t-bold span[aria-hidden="true"]');
            const companyElement = item.querySelector('.t-normal span[aria-hidden="true"]');
            const dateElement = item.querySelector('.pvs-entity__caption-wrapper');
            const locationElement = item.querySelector('.t-black--light span[aria-hidden="true"]');
            const descriptionElement = item.querySelector('.pvs-list__outer-container span[aria-hidden="true"]');

            if (titleElement && companyElement) {
              const dateText = dateElement ? dateElement.textContent.trim() : '';
              const dates = dateText.match(/([A-Za-z]+ \\d{4}|Present)/g) || [];

              experiences.push({
                title: titleElement.textContent.trim(),
                company: companyElement.textContent.trim().split('·')[0].trim(),
                startDate: dates[0] || '',
                endDate: dates[1] || '',
                isCurrent: dates[1] === 'Present',
                location: locationElement ? locationElement.textContent.trim() : '',
                description: descriptionElement ? descriptionElement.textContent.trim() : ''
              });
            }
          });

          return experiences;
        })()
      `);

      return experience || [];
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract experience:', { error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  /**
   * Extract education
   */
  private async extractEducation(browser: BrowserWindow): Promise<Education[]> {
    try {
      const education = await browser.webContents.executeJavaScript(`
        (function() {
          const educationList = [];
          const educationSection = document.querySelector('#education');

          if (!educationSection) return educationList;

          const items = educationSection.parentElement.querySelectorAll('.pvs-entity');

          items.forEach(item => {
            const schoolElement = item.querySelector('.t-bold span[aria-hidden="true"]');
            const degreeElement = item.querySelector('.t-normal span[aria-hidden="true"]');
            const dateElement = item.querySelector('.pvs-entity__caption-wrapper');
            const activitiesElement = item.querySelector('.pvs-list__outer-container');

            if (schoolElement) {
              const degreeText = degreeElement ? degreeElement.textContent.trim() : '';
              const degreeParts = degreeText.split(',');
              const dateText = dateElement ? dateElement.textContent.trim() : '';
              const dates = dateText.match(/(\\d{4})/g) || [];

              educationList.push({
                school: schoolElement.textContent.trim(),
                degree: degreeParts[0] || '',
                fieldOfStudy: degreeParts[1] ? degreeParts[1].trim() : '',
                startDate: dates[0] || '',
                endDate: dates[1] || '',
                activities: activitiesElement ? activitiesElement.textContent.trim() : ''
              });
            }
          });

          return educationList;
        })()
      `);

      return education || [];
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract education:', { error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  /**
   * Extract skills
   */
  private async extractSkills(browser: BrowserWindow): Promise<string[]> {
    try {
      const skills = await browser.webContents.executeJavaScript(`
        (function() {
          const skillsList = [];
          const skillsSection = document.querySelector('#skills');

          if (!skillsSection) return skillsList;

          const skillElements = skillsSection.parentElement.querySelectorAll('.pvs-entity .t-bold span[aria-hidden="true"]');

          skillElements.forEach(skill => {
            const skillText = skill.textContent.trim();
            if (skillText && !skillText.includes('endorsement')) {
              skillsList.push(skillText);
            }
          });

          return skillsList;
        })()
      `);

      return skills || [];
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract skills:', { error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  /**
   * Extract certifications
   */
  private async extractCertifications(browser: BrowserWindow): Promise<Certification[]> {
    try {
      const certifications = await browser.webContents.executeJavaScript(`
        (function() {
          const certList = [];
          const certSection = document.querySelector('[id*="certification"], [id*="license"]');

          if (!certSection) return certList;

          const items = certSection.parentElement.querySelectorAll('.pvs-entity');

          items.forEach(item => {
            const nameElement = item.querySelector('.t-bold span[aria-hidden="true"]');
            const issuerElement = item.querySelector('.t-normal span[aria-hidden="true"]');
            const dateElement = item.querySelector('.pvs-entity__caption-wrapper');

            if (nameElement) {
              certList.push({
                name: nameElement.textContent.trim(),
                issuingOrganization: issuerElement ? issuerElement.textContent.trim() : '',
                issueDate: dateElement ? dateElement.textContent.trim() : ''
              });
            }
          });

          return certList;
        })()
      `);

      return certifications || [];
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract certifications:', { error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  /**
   * Extract languages
   */
  private async extractLanguages(browser: BrowserWindow): Promise<Language[]> {
    try {
      const languages = await browser.webContents.executeJavaScript(`
        (function() {
          const langList = [];
          const langSection = document.querySelector('[id*="language"]');

          if (!langSection) return langList;

          const items = langSection.parentElement.querySelectorAll('.pvs-entity');

          items.forEach(item => {
            const nameElement = item.querySelector('.t-bold span[aria-hidden="true"]');
            const proficiencyElement = item.querySelector('.t-normal span[aria-hidden="true"]');

            if (nameElement) {
              langList.push({
                name: nameElement.textContent.trim(),
                proficiency: proficiencyElement ? proficiencyElement.textContent.trim() : ''
              });
            }
          });

          return langList;
        })()
      `);

      return languages || [];
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract languages:', { error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  /**
   * Extract publications
   */
  private async extractPublications(browser: BrowserWindow): Promise<Publication[]> {
    try {
      const publications = await browser.webContents.executeJavaScript(`
        (function() {
          const pubList = [];
          const pubSection = document.querySelector('[id*="publication"]');

          if (!pubSection) return pubList;

          const items = pubSection.parentElement.querySelectorAll('.pvs-entity');

          items.forEach(item => {
            const titleElement = item.querySelector('.t-bold span[aria-hidden="true"]');
            const publisherElement = item.querySelector('.t-normal span[aria-hidden="true"]');
            const dateElement = item.querySelector('.pvs-entity__caption-wrapper');
            const descElement = item.querySelector('.pvs-list__outer-container span[aria-hidden="true"]');

            if (titleElement) {
              pubList.push({
                title: titleElement.textContent.trim(),
                publisher: publisherElement ? publisherElement.textContent.trim() : '',
                publicationDate: dateElement ? dateElement.textContent.trim() : '',
                description: descElement ? descElement.textContent.trim() : ''
              });
            }
          });

          return pubList;
        })()
      `);

      return publications || [];
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract publications:', { error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  /**
   * Extract projects
   */
  private async extractProjects(browser: BrowserWindow): Promise<Project[]> {
    try {
      const projects = await browser.webContents.executeJavaScript(`
        (function() {
          const projectList = [];
          const projectSection = document.querySelector('[id*="project"]');

          if (!projectSection) return projectList;

          const items = projectSection.parentElement.querySelectorAll('.pvs-entity');

          items.forEach(item => {
            const nameElement = item.querySelector('.t-bold span[aria-hidden="true"]');
            const dateElement = item.querySelector('.pvs-entity__caption-wrapper');
            const descElement = item.querySelector('.pvs-list__outer-container span[aria-hidden="true"]');

            if (nameElement) {
              const dateText = dateElement ? dateElement.textContent.trim() : '';
              const dates = dateText.match(/([A-Za-z]+ \\d{4}|Present)/g) || [];

              projectList.push({
                name: nameElement.textContent.trim(),
                startDate: dates[0] || '',
                endDate: dates[1] || '',
                description: descElement ? descElement.textContent.trim() : ''
              });
            }
          });

          return projectList;
        })()
      `);

      return projects || [];
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract projects:', { error: error instanceof Error ? error.message : String(error) });
      return [];
    }
  }

  /**
   * Extract recommendations count
   */
  private async extractRecommendations(browser: BrowserWindow): Promise<number> {
    try {
      const count = await browser.webContents.executeJavaScript(`
        (function() {
          const recSection = document.querySelector('[id*="recommendation"]');
          if (!recSection) return 0;

          const countElement = recSection.querySelector('.pvs-header__subtitle');
          if (!countElement) return 0;

          const match = countElement.textContent.match(/(\\d+)/);
          return match ? parseInt(match[1]) : 0;
        })()
      `);

      return count || 0;
    } catch (error) {
      logger.error('[LinkedInParser] Failed to extract recommendations:', { error: error instanceof Error ? error.message : String(error) });
      return 0;
    }
  }

  /**
   * Parse search results page
   */
  async parseSearchResults(browser: BrowserWindow): Promise<ScrapedProfile[]> {
    try {
      logger.info('[LinkedInParser] Parsing search results');

      const results = await browser.webContents.executeJavaScript(`
        (function() {
          const profiles = [];
          const resultItems = document.querySelectorAll('.search-results-container .entity-result');

          resultItems.forEach(item => {
            const linkElement = item.querySelector('.entity-result__title-text a');
            const nameElement = item.querySelector('.entity-result__title-text span[aria-hidden="true"]');
            const headlineElement = item.querySelector('.entity-result__primary-subtitle');
            const locationElement = item.querySelector('.entity-result__secondary-subtitle');

            if (linkElement && nameElement) {
              const name = nameElement.textContent.trim();
              const nameParts = name.split(' ');

              profiles.push({
                profileUrl: linkElement.href,
                firstName: nameParts[0] || '',
                lastName: nameParts.slice(1).join(' ') || '',
                headline: headlineElement ? headlineElement.textContent.trim() : '',
                location: locationElement ? { name: locationElement.textContent.trim() } : undefined
              });
            }
          });

          return profiles;
        })()
      `);

      logger.info('[LinkedInParser] Found search results:', { count: results.length });
      return results || [];

    } catch (error) {
      logger.error('[LinkedInParser] Failed to parse search results:', { error: error instanceof Error ? error.message : String(error) });
      throw new LinkedInError(
        LinkedInErrorType.PARSING_ERROR,
        'Failed to parse search results',
        error
      );
    }
  }

  /**
   * Update average parse time
   */
  private updateAverageParseTime(newTime: number): void {
    if (!this.stats.averageParseTime) {
      this.stats.averageParseTime = newTime;
    } else {
      // Calculate running average
      const weight = 0.9; // Weight for existing average
      this.stats.averageParseTime =
        this.stats.averageParseTime * weight + newTime * (1 - weight);
    }
  }

  /**
   * Get parser status
   */
  getStatus(): ParserStatus {
    return { ...this.stats };
  }

  /**
   * Reset statistics
   */
  resetStats(): void {
    this.stats = {
      profilesParsed: 0,
      parseErrors: 0
    };
  }
}