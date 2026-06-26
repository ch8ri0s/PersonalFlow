// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact-info (email + phone) and profile-photo extraction for the
 * shared LinkedIn profile extractor.
 *
 * Requires a `document` in scope (browser / happy-dom).
 *
 * @module shared/linkedin/profileExtractor/contact
 */

import { findMainColumn } from './domShared';

export function extractContactInfo(): { email: string; phone: string } {
  const info = { email: '', phone: '' };
  const contactSection =
    document.querySelector('.pv-contact-info') ??
    document.querySelector('[data-view-name="profile-card-contact-info"]');
  if (!contactSection) return info;

  const emailLink = contactSection.querySelector('a[href^="mailto:"]');
  if (emailLink instanceof HTMLAnchorElement) {
    info.email = emailLink.href.replace('mailto:', '').trim();
  }

  const phoneEl = contactSection.querySelector(
    '.ci-phone .t-14, .pv-contact-info__ci-container .t-14'
  );
  if (phoneEl?.textContent) info.phone = phoneEl.textContent.trim();

  return info;
}

function findDirectPhotoEl(): HTMLImageElement | null {
  const direct =
    document.querySelector('.pv-top-card-profile-picture__image--show') ??
    document.querySelector('.pv-top-card__photo') ??
    document.querySelector('img.profile-photo-edit__preview') ??
    document.querySelector('img[data-anonymize="headshot-photo"]');
  if (direct instanceof HTMLImageElement && !direct.src.includes('ghost')) {
    return direct;
  }
  return null;
}

function findStructuralPhotoFallback(): string {
  const topSection = findMainColumn()?.querySelector('section');
  if (!topSection) return '';

  for (const img of Array.from(topSection.querySelectorAll('img'))) {
    if (!(img instanceof HTMLImageElement)) continue;
    if (!img.src || img.src.includes('ghost')) continue;
    const w = img.width || img.naturalWidth || 0;
    const h = img.height || img.naturalHeight || 0;
    if (w >= 48 || h >= 48) return img.src;
  }
  return '';
}

export function extractProfilePhoto(): string {
  const direct = findDirectPhotoEl();
  if (direct) return direct.src;
  return findStructuralPhotoFallback();
}
