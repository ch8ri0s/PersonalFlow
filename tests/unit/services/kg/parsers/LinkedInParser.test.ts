// SPDX-License-Identifier: EUPL-1.2
/**
 * Fixtures test for the Cheerio / HTML-STRING LinkedIn parser
 * (`src/services/kg/parsers/LinkedInParser.ts`).
 *
 * Story 57.3 (AC2 = Keep-with-role-separation): the reachability audit
 * flagged the dead `processLinkedInProfile` facade method (removed), but
 * this parser stays LIVE via the generic HTML-entity path
 * (`extractEntities`/`extractEntitiesFromHTML` → `HTMLParserService.parseLinkedInProfile`).
 * It previously had no dedicated tests; these pin the actual return
 * shapes so its documented distinct role (HTML-string, NOT live-DOM)
 * cannot silently regress. This is the SERVER-side parser — it is
 * separate from the live-DOM surface `src/shared/linkedin/profileExtractor.ts`.
 */

import { describe, it, expect } from 'vitest';
import * as cheerio from 'cheerio';
import {
  parseLinkedInBasicInfo,
  parseLinkedInExperience,
  parseLinkedInSkills,
} from '../../../../../src/services/kg/parsers/LinkedInParser';

describe('LinkedInParser (Cheerio / HTML-string)', () => {
  describe('parseLinkedInBasicInfo', () => {
    it('extracts name, headline, location, about, url and image from a full profile', () => {
      const html = `
        <html>
          <head>
            <link rel="canonical" href="https://www.linkedin.com/in/ada-lovelace" />
          </head>
          <body>
            <h1 class="text-heading-xlarge">Ada Lovelace</h1>
            <div class="text-body-medium break-words">Analytical Engine Programmer</div>
            <span class="text-body-small inline t-black--light break-words">London, UK</span>
            <section class="core-section-container__content">
              <div class="break-words">First computer programmer.</div>
            </section>
            <img class="presence-entity__image" src="https://media.example.com/ada.jpg" />
          </body>
        </html>
      `;
      const $ = cheerio.load(html);
      const profile = parseLinkedInBasicInfo($);

      expect(profile.name).toBe('Ada Lovelace');
      expect(profile.headline).toBe('Analytical Engine Programmer');
      expect(profile.location).toBe('London, UK');
      expect(profile.about).toBe('First computer programmer.');
      expect(profile.profileUrl).toBe(
        'https://www.linkedin.com/in/ada-lovelace'
      );
      expect(profile.imageUrl).toBe('https://media.example.com/ada.jpg');
    });

    it('falls back to top-card selectors when the modern classes are absent', () => {
      const html = `
        <html>
          <body>
            <h1 class="top-card-layout__title">Grace Hopper</h1>
            <div class="top-card-layout__headline">Rear Admiral, Computer Scientist</div>
            <div class="top-card-layout__first-subline">Arlington, VA</div>
          </body>
        </html>
      `;
      const $ = cheerio.load(html);
      const profile = parseLinkedInBasicInfo($);

      expect(profile.name).toBe('Grace Hopper');
      expect(profile.headline).toBe('Rear Admiral, Computer Scientist');
      expect(profile.location).toBe('Arlington, VA');
    });

    it('returns undefined headline and non-linkedin canonical is ignored', () => {
      const html = `
        <html>
          <head><link rel="canonical" href="https://example.com/not-linkedin" /></head>
          <body><h1 class="text-heading-xlarge">Alan Turing</h1></body>
        </html>
      `;
      const $ = cheerio.load(html);
      const profile = parseLinkedInBasicInfo($);

      expect(profile.name).toBe('Alan Turing');
      expect(profile.headline).toBeUndefined();
      expect(profile.profileUrl).toBeUndefined();
    });
  });

  describe('parseLinkedInExperience', () => {
    it('collects experience items with title, company, duration and description', () => {
      const html = `
        <div class="experience-section">
          <div class="core-section-container__content">
            <div class="experience-item">
              <div class="experience-item__title">Staff Engineer</div>
              <div class="experience-item__subtitle">Acme Corp</div>
              <div class="experience-item__duration">2020 - Present</div>
              <div class="experience-item__description">Built the platform.</div>
            </div>
            <div class="experience-item">
              <div class="experience-item__title">Engineer</div>
              <div class="experience-item__subtitle">Globex</div>
            </div>
          </div>
        </div>
      `;
      const $ = cheerio.load(html);
      const experience = parseLinkedInExperience($);

      expect(experience).toEqual([
        {
          title: 'Staff Engineer',
          company: 'Acme Corp',
          duration: '2020 - Present',
          description: 'Built the platform.',
        },
        { title: 'Engineer', company: 'Globex', duration: '', description: '' },
      ]);
    });

    it('returns an empty array when no experience section exists', () => {
      const $ = cheerio.load('<div>no experience here</div>');
      expect(parseLinkedInExperience($)).toEqual([]);
    });
  });

  describe('parseLinkedInSkills', () => {
    it('collects skill names, skipping empties', () => {
      const html = `
        <div class="skills-section">
          <span class="skill-category-entity__name">TypeScript</span>
          <span class="skill-category-entity__name">  </span>
          <span class="skill-category-entity__name">SQLite</span>
        </div>
      `;
      const $ = cheerio.load(html);
      expect(parseLinkedInSkills($)).toEqual(['TypeScript', 'SQLite']);
    });

    it('returns an empty array when no skills section exists', () => {
      const $ = cheerio.load('<div>no skills</div>');
      expect(parseLinkedInSkills($)).toEqual([]);
    });
  });
});
