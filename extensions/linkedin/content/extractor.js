// extensions/linkedin/content/extractor.js
/**
 * LinkedIn Profile Data Extractor
 * Extracts visible contact data from LinkedIn profile pages via DOM parsing.
 * Uses multiple fallback selectors for resilience against LinkedIn DOM changes.
 */

/**
 * Detect if current page is a LinkedIn profile
 */
function isProfilePage() {
  return /linkedin\.com\/in\/[^/]+/.test(window.location.href);
}

/**
 * Detect if current page is My Network
 */
function isNetworkPage() {
  return /linkedin\.com\/mynetwork/.test(window.location.href);
}

/**
 * Extract contact data from an individual LinkedIn profile page
 */
function extractProfileData() {
  const data = {
    first_name: '',
    last_name: '',
    headline: '',
    job_title: '',
    company: '',
    location: '',
    linkedin_url: '',
    profile_photo_url: '',
    company_logo_url: '',
    email: '',
    phone: '',
  };

  // LinkedIn URL (always available)
  data.linkedin_url = cleanLinkedInUrl(window.location.href);

  // Name — multiple selectors for resilience
  const nameEl =
    document.querySelector('h1.text-heading-xlarge') ||
    document.querySelector('h1.inline.t-24') ||
    document.querySelector('.pv-top-card h1') ||
    document.querySelector('[data-anonymize="person-name"]');

  if (nameEl) {
    const fullName = nameEl.textContent.trim();
    const parts = splitName(fullName);
    data.first_name = parts.first;
    data.last_name = parts.last;
  }

  // Headline
  const headlineEl =
    document.querySelector('.text-body-medium.break-words') ||
    document.querySelector('.pv-top-card--list .text-body-medium') ||
    document.querySelector('[data-anonymize="headline"]');

  if (headlineEl) {
    data.headline = headlineEl.textContent.trim();
    const parsed = parseHeadline(data.headline);
    data.job_title = parsed.jobTitle;
    data.company = parsed.company;
  }

  // Location
  const locationEl =
    document.querySelector(
      '.text-body-small.inline.t-black--light.break-words'
    ) ||
    document.querySelector('.pv-top-card--list-bullet .text-body-small') ||
    document.querySelector('[data-anonymize="location"]');

  if (locationEl) {
    data.location = locationEl.textContent.trim();
  }

  // Profile photo
  const photoEl =
    document.querySelector('.pv-top-card-profile-picture__image--show') ||
    document.querySelector('.pv-top-card__photo') ||
    document.querySelector('img.profile-photo-edit__preview');

  if (photoEl && photoEl.src && !photoEl.src.includes('ghost')) {
    data.profile_photo_url = photoEl.src;
  }

  // Experience section — more accurate job title, company, and company logo
  const experienceData = extractCurrentExperience();
  if (experienceData.jobTitle && !data.job_title) {
    data.job_title = experienceData.jobTitle;
  }
  if (experienceData.company && !data.company) {
    data.company = experienceData.company;
  }
  if (experienceData.companyLogoUrl) {
    data.company_logo_url = experienceData.companyLogoUrl;
  }

  // Contact info (if the section is open/visible)
  const contactInfo = extractContactInfo();
  data.email = contactInfo.email || '';
  data.phone = contactInfo.phone || '';

  return data;
}

/**
 * Extract contacts from My Network page
 */
function extractNetworkContacts() {
  const contacts = [];
  const cards = document.querySelectorAll(
    '.mn-connection-card, ' +
      '.discover-entity-type-card, ' +
      '[data-view-name="profile-card"], ' +
      '.scaffold-finite-scroll__content li'
  );

  cards.forEach((card) => {
    const nameEl = card.querySelector(
      '.mn-connection-card__name, ' +
        '.discover-person-card__name, ' +
        '.entity-result__title-text a span[aria-hidden="true"]'
    );
    const headlineEl = card.querySelector(
      '.mn-connection-card__occupation, ' +
        '.discover-person-card__occupation, ' +
        '.entity-result__primary-subtitle'
    );
    const linkEl = card.querySelector('a[href*="/in/"]');
    const imgEl = card.querySelector(
      'img.presence-entity__image, img.EntityPhoto-circle-4'
    );

    if (nameEl) {
      const fullName = nameEl.textContent.trim();
      const parts = splitName(fullName);

      contacts.push({
        first_name: parts.first,
        last_name: parts.last,
        headline: headlineEl ? headlineEl.textContent.trim() : '',
        linkedin_url: linkEl ? cleanLinkedInUrl(linkEl.href) : '',
        profile_photo_url: imgEl ? imgEl.src : '',
      });
    }
  });

  return contacts;
}

// --- Helper functions ---

/**
 * Split full name into first and last
 */
function splitName(fullName) {
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  return {
    first: parts[0],
    last: parts.slice(1).join(' '),
  };
}

/**
 * Parse headline to extract job title and company
 * Common patterns: "Software Engineer at Acme Corp", "CEO | Acme Corp"
 */
function parseHeadline(headline) {
  // Pattern: "Title at Company"
  const atMatch = headline.match(/^(.+?)\s+at\s+(.+?)$/i);
  if (atMatch) {
    return { jobTitle: atMatch[1].trim(), company: atMatch[2].trim() };
  }

  // Pattern: "Title | Company" or "Title - Company"
  const sepMatch = headline.match(/^(.+?)\s*[|–—-]\s*(.+?)$/);
  if (sepMatch) {
    return { jobTitle: sepMatch[1].trim(), company: sepMatch[2].trim() };
  }

  // Pattern: "Title, Company"
  const commaMatch = headline.match(/^(.+?),\s+(.+?)$/);
  if (commaMatch) {
    return { jobTitle: commaMatch[1].trim(), company: commaMatch[2].trim() };
  }

  // No pattern match — treat entire headline as job title
  return { jobTitle: headline, company: '' };
}

/**
 * Extract current job from Experience section
 */
function extractCurrentExperience() {
  // Look for the first experience entry (most recent)
  const expSection =
    document.querySelector('#experience') ||
    document.querySelector('section.experience-section');

  if (!expSection) return { jobTitle: '', company: '', companyLogoUrl: '' };

  // Navigate to the experience list
  const parent = expSection.closest('section') || expSection.parentElement;
  if (!parent) return { jobTitle: '', company: '', companyLogoUrl: '' };

  const firstExp = parent.querySelector(
    '.pvs-list__paged-list-item, li.pv-entity__position-group-role-item'
  );
  if (!firstExp) return { jobTitle: '', company: '', companyLogoUrl: '' };

  const titleEl = firstExp.querySelector(
    '.t-bold span[aria-hidden="true"], ' +
      '.pv-entity__summary-info h3'
  );
  const companyEl = firstExp.querySelector(
    '.t-14.t-normal span[aria-hidden="true"], ' +
      '.pv-entity__secondary-title'
  );

  // Company logo from experience section
  const logoEl = firstExp.querySelector(
    'img.ivm-view-attr__img--centered, ' +
      'img.EntityPhoto-square-3, ' +
      'img.pv-entity__logo-img'
  );
  let companyLogoUrl = '';
  if (logoEl && logoEl.src && !logoEl.src.includes('ghost')) {
    companyLogoUrl = logoEl.src;
  }

  return {
    jobTitle: titleEl ? titleEl.textContent.trim() : '',
    company: companyEl
      ? companyEl.textContent.trim().replace(/^·\s*/, '')
      : '',
    companyLogoUrl,
  };
}

/**
 * Extract contact info from the contact info overlay (if visible)
 */
function extractContactInfo() {
  const info = { email: '', phone: '' };

  // Contact info section
  const contactSection =
    document.querySelector('.pv-contact-info') ||
    document.querySelector('[data-view-name="profile-card-contact-info"]');

  if (!contactSection) return info;

  // Email
  const emailLink = contactSection.querySelector('a[href^="mailto:"]');
  if (emailLink) {
    info.email = emailLink.href.replace('mailto:', '').trim();
  }

  // Phone
  const phoneEl = contactSection.querySelector(
    '.ci-phone .t-14, .pv-contact-info__ci-container .t-14'
  );
  if (phoneEl) {
    info.phone = phoneEl.textContent.trim();
  }

  return info;
}

/**
 * Clean LinkedIn URL (remove query params, trailing slash)
 */
function cleanLinkedInUrl(url) {
  try {
    const parsed = new URL(url);
    return `https://www.linkedin.com${parsed.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}
