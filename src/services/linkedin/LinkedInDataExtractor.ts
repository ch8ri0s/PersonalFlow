/**
 * LinkedIn Data Extractor
 *
 * Extracts and parses data from LinkedIn pages using DOM manipulation.
 * Provides multiple selector strategies to handle LinkedIn's dynamic HTML structure.
 */

import { BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { LinkedInProfileData, LinkedInCompanyData } from './LinkedInSessionService';

/**
 * Extracts structured data from LinkedIn pages
 */
export class LinkedInDataExtractor {
  /**
   * Extract profile data from a LinkedIn profile page
   */
  async extractProfileData(window: BrowserWindow): Promise<LinkedInProfileData | null> {
    try {
      const profileData = await window.webContents.executeJavaScript(`
        (() => {
          // Helper function to safely get text content with fallback selectors
          const getTextWithFallback = (selectors) => {
            for (const selector of selectors) {
              try {
                const element = document.querySelector(selector);
                if (element && element.innerText && element.innerText.trim()) {
                  return element.innerText.trim();
                }
              } catch (e) {
                // Continue to next selector if this one fails
              }
            }
            return null;
          };

          // Helper function to get all matching elements' text
          const getAllText = (selector) => {
            const elements = document.querySelectorAll(selector);
            return Array.from(elements).map(el => el.innerText.trim()).filter(t => t);
          };

          // Define fallback selector strategies for each field
          const selectorStrategies = {
            name: [
              '.pv-text-details__left-panel h1',
              '.text-heading-xlarge',
              '[data-anonymize="person-name"]',
              'h1[class*="profile"]',
              '.pv-top-card h1',
              'h1.inline'
            ],
            headline: [
              '.pv-text-details__left-panel .text-body-medium',
              '.pv-text-details__left-panel [class*="headline"]',
              '[data-anonymize="headline"]',
              '.pv-top-card--list-bullet li:first-child',
              'div[class*="headline"]',
              '.mt1.t-18'
            ],
            location: [
              '.pv-text-details__left-panel .text-body-small:last-child',
              '[class*="location"]',
              '[data-anonymize="location"]',
              '.pv-top-card--list-bullet li:nth-child(2)',
              'span[class*="t-14 t-normal"]',
              '.pv-top-card__location'
            ],
            about: [
              '.pv-about__summary-text',
              '[class*="pv-about"] span[aria-hidden="true"]',
              '#about-section div.display-flex span',
              '.pv-shared-text-with-see-more span[aria-hidden="true"]'
            ]
          };

          // Extract basic profile information with fallback strategies
          const profileData = {
            profileUrl: window.location.href,
            name: getTextWithFallback(selectorStrategies.name),
            headline: getTextWithFallback(selectorStrategies.headline),
            location: getTextWithFallback(selectorStrategies.location),
            about: getTextWithFallback(selectorStrategies.about) ||
                  getText('[class*="summary"]') ||
                  getText('.pv-about-section .pv-about__summary-text'),

            imageUrl: document.querySelector('.pv-top-card__photo img')?.src ||
                     document.querySelector('.profile-photo-edit__preview')?.src ||
                     document.querySelector('.pv-top-card--photo img')?.src
          };

          // Extract current company and position
          const currentExperience = document.querySelector('.pv-text-details__right-panel li:first-child');
          if (currentExperience) {
            const companyLink = currentExperience.querySelector('a[href*="/company/"]');
            profileData.company = companyLink ? companyLink.innerText.trim() :
                                 getText('.pv-text-details__right-panel li:first-child span');
            profileData.companyUrl = companyLink ? companyLink.href : null;

            // Try to get position from the experience section
            const positionElement = currentExperience.querySelector('span[aria-hidden="true"]');
            profileData.position = positionElement ? positionElement.innerText.trim() : null;
          }

          // Extract experience with multiple selector strategies
          profileData.experience = [];
          const experienceSelectors = [
            '.pv-profile-section__section-info.experience-section',
            '#experience-section',
            'section[data-section="experience"]',
            '[class*="experience"] ul'
          ];

          let experienceSection = null;
          for (const selector of experienceSelectors) {
            experienceSection = document.querySelector(selector);
            if (experienceSection) break;
          }

          if (experienceSection) {
            const experiences = experienceSection.querySelectorAll('li.pv-entity__position-group-pager, li[class*="artdeco-list__item"], li[class*="experience-item"]');
            experiences.forEach(exp => {
              const title = getText('.t-bold span:not(.visually-hidden)', exp) ||
                           getText('.pv-entity__summary-info h3', exp) ||
                           getText('[data-anonymize="job-title"]', exp);
              const company = getText('.pv-entity__secondary-title', exp) ||
                             getText('[data-anonymize="company-name"]', exp) ||
                             getText('[class*="company-name"]', exp);
              const duration = getText('.pv-entity__date-range span:nth-child(2)', exp) ||
                              getText('[class*="date-range"]', exp);
              const description = getText('.pv-entity__description', exp);

              if (title || company) {
                profileData.experience.push({
                  title: title || '',
                  company: company || '',
                  duration: duration || '',
                  description: description || ''
                });
              }
            });
          }

          // Alternative experience extraction for new LinkedIn UI
          if (!profileData.experience.length) {
            const expItems = document.querySelectorAll('[data-view-name="profile-component-entity"]');
            expItems.forEach(item => {
              const title = getText('.t-bold span', item);
              const company = getText('.t-normal span', item);
              const duration = getText('.t-black--light span', item);

              if (title && company) {
                profileData.experience.push({
                  title,
                  company,
                  duration: duration || ''
                });
              }
            });
          }

          // Extract education
          profileData.education = [];
          const educationSection = document.querySelector('.pv-profile-section.education-section');
          if (educationSection) {
            const schools = educationSection.querySelectorAll('li');
            schools.forEach(school => {
              const schoolName = getText('.pv-entity__school-name', school) ||
                                getText('.pv-entity__degree-name span:nth-child(2)', school);
              const degree = getText('.pv-entity__degree-name span:first-child', school) ||
                            getText('.pv-entity__secondary-title', school);
              const field = getText('.pv-entity__fos span:nth-child(2)', school) ||
                           getText('[class*="field-of-study"]', school);
              const dates = getText('.pv-entity__dates span:nth-child(2)', school);

              if (schoolName) {
                profileData.education.push({
                  school: schoolName,
                  degree: degree || '',
                  field: field || '',
                  dates: dates || ''
                });
              }
            });
          }

          // Extract skills
          profileData.skills = getAllText('.pv-skill-category-entity__name span') ||
                              getAllText('[class*="skill-name"]') ||
                              [];

          // Extract contact info if visible
          const contactInfo = {};
          const emailElement = document.querySelector('.pv-contact-info__ci-container a[href^="mailto:"]');
          if (emailElement) {
            contactInfo.email = emailElement.href.replace('mailto:', '');
          }

          const phoneElement = document.querySelector('.pv-contact-info__ci-container span[class*="phone"]');
          if (phoneElement) {
            contactInfo.phone = phoneElement.innerText.trim();
          }

          const websiteElement = document.querySelector('.pv-contact-info__ci-container a[class*="website"]');
          if (websiteElement) {
            contactInfo.website = websiteElement.href;
          }

          if (Object.keys(contactInfo).length > 0) {
            profileData.contactInfo = contactInfo;
          }

          return profileData;
        })()
      `);

      logger.info('Successfully extracted LinkedIn profile data', {
        name: profileData?.name,
        hasExperience: profileData?.experience?.length > 0,
        hasEducation: profileData?.education?.length > 0
      });

      return profileData;
    } catch (error) {
      logger.error('Failed to extract LinkedIn profile data', { error });
      return null;
    }
  }

  /**
   * Extract company data from a LinkedIn company page
   */
  async extractCompanyData(window: BrowserWindow): Promise<LinkedInCompanyData | null> {
    try {
      const companyData = await window.webContents.executeJavaScript(`
        (() => {
          // Helper function to safely get text content
          const getText = (selector) => {
            const element = document.querySelector(selector);
            return element ? element.innerText.trim() : null;
          };

          // Helper function to get all matching elements' text
          const getAllText = (selector) => {
            const elements = document.querySelectorAll(selector);
            return Array.from(elements).map(el => el.innerText.trim()).filter(t => t);
          };

          // Extract company information
          const companyData = {
            companyUrl: window.location.href,
            name: getText('.org-top-card__primary-content h1') ||
                  getText('[class*="org-top-card"] h1') ||
                  getText('.org-top-card-summary__title'),

            industry: getText('.org-top-card-summary-info-list__info-item:first-child') ||
                     getText('[class*="industry"]') ||
                     getText('.org-top-card-summary__industry'),

            description: getText('.org-about-us__description') ||
                        getText('.org-about-company-module__description') ||
                        getText('[class*="about"][class*="description"]'),

            imageUrl: document.querySelector('.org-top-card__logo img')?.src ||
                     document.querySelector('.org-top-card-primary-content__logo')?.src
          };

          // Extract company details from the about section
          const aboutSection = document.querySelector('.org-page-details__definition-list') ||
                              document.querySelector('.org-about-company-module__details');

          if (aboutSection) {
            // Company size
            const sizeElement = Array.from(aboutSection.querySelectorAll('dt'))
              .find(dt => dt.innerText.includes('Company size'));
            if (sizeElement) {
              companyData.size = sizeElement.nextElementSibling?.innerText.trim();
            }

            // Headquarters
            const hqElement = Array.from(aboutSection.querySelectorAll('dt'))
              .find(dt => dt.innerText.includes('Headquarters'));
            if (hqElement) {
              companyData.headquarters = hqElement.nextElementSibling?.innerText.trim();
            }

            // Founded
            const foundedElement = Array.from(aboutSection.querySelectorAll('dt'))
              .find(dt => dt.innerText.includes('Founded'));
            if (foundedElement) {
              companyData.founded = foundedElement.nextElementSibling?.innerText.trim();
            }

            // Website
            const websiteElement = Array.from(aboutSection.querySelectorAll('dt'))
              .find(dt => dt.innerText.includes('Website'));
            if (websiteElement) {
              const link = websiteElement.nextElementSibling?.querySelector('a');
              companyData.website = link ? link.href : websiteElement.nextElementSibling?.innerText.trim();
            }

            // Specialties
            const specialtiesElement = Array.from(aboutSection.querySelectorAll('dt'))
              .find(dt => dt.innerText.includes('Specialties'));
            if (specialtiesElement) {
              const specialtiesText = specialtiesElement.nextElementSibling?.innerText.trim();
              companyData.specialties = specialtiesText ?
                specialtiesText.split(',').map(s => s.trim()) : [];
            }
          }

          // Alternative extraction for new UI
          if (!companyData.size) {
            const statsItems = document.querySelectorAll('.org-top-card-summary-info-list__info-item');
            statsItems.forEach(item => {
              const text = item.innerText.toLowerCase();
              if (text.includes('employees')) {
                companyData.size = item.innerText.trim();
              } else if (!companyData.industry && !text.includes('followers')) {
                companyData.industry = item.innerText.trim();
              }
            });
          }

          return companyData;
        })()
      `);

      logger.info('Successfully extracted LinkedIn company data', {
        name: companyData?.name,
        industry: companyData?.industry,
        hasDescription: !!companyData?.description
      });

      return companyData;
    } catch (error) {
      logger.error('Failed to extract LinkedIn company data', { error });
      return null;
    }
  }

  /**
   * Wait for specific element to appear
   */
  async waitForElement(
    window: BrowserWindow,
    selector: string,
    timeout: number = 5000
  ): Promise<boolean> {
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      const exists = await window.webContents.executeJavaScript(`
        !!document.querySelector('${selector}')
      `);

      if (exists) {
        return true;
      }

      await new Promise(resolve => setTimeout(resolve, 500));
    }

    return false;
  }

  /**
   * Scroll to load dynamic content
   */
  async scrollToLoadContent(window: BrowserWindow): Promise<void> {
    await window.webContents.executeJavaScript(`
      window.scrollTo(0, document.body.scrollHeight);
    `);
    await new Promise(resolve => setTimeout(resolve, 1000));

    await window.webContents.executeJavaScript(`
      window.scrollTo(0, 0);
    `);
  }
}