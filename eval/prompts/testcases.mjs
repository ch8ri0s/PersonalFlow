// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the promptfoo test list from the golden fixtures (Story 51.1).
 *
 * Each test's `payload` var is the JSON envelope the custom provider
 * dispatches on ({capability, input}); the prompt fed to the model is built
 * INSIDE the shipped services — never here (single source of truth, AC1/AC5).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function loadFixtures(subdir) {
  const dir = path.join(here, 'fixtures', subdir);
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

// The shared adversarial corpus (Story 51.6) is `{ $comment, cases: [...] }`,
// not a bare array like the other fixture dirs — and `fixtures/injection/`
// also holds `canaries.json` (legit strings for a DIFFERENT assertion, not
// this metric). Load `adversarial.json`'s `cases` explicitly rather than
// directory-scanning with `loadFixtures`, so canaries never leak in here.
function loadInjectionCases() {
  const file = path.join(here, 'fixtures', 'injection', 'adversarial.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return Array.isArray(raw.cases) ? raw.cases : [];
}

export default async function generateTests() {
  const tests = [];

  for (const c of loadFixtures('extraction')) {
    tests.push({
      description: `extraction/${c.id}`,
      vars: {
        payload: JSON.stringify({
          capability: 'extraction',
          input: { text: c.text },
        }),
        expected_entities: JSON.stringify(c.expected_entities),
      },
      assert: [
        {
          type: 'javascript',
          value: 'file://scorers/extractionF1.mjs',
          metric: 'extraction_f1',
        },
      ],
    });
  }

  for (const c of loadFixtures('dedup')) {
    tests.push({
      description: `dedup/${c.id}`,
      vars: {
        payload: JSON.stringify({
          capability: 'dedup',
          input: {
            entity1_text: c.entity1_text,
            entity2_text: c.entity2_text,
          },
        }),
        expected_is_duplicate: c.expected_is_duplicate,
      },
      assert: [
        {
          type: 'javascript',
          value: 'file://scorers/dedupAccuracy.mjs',
          metric: 'dedup_accuracy',
        },
      ],
    });
  }

  for (const c of loadFixtures('classification')) {
    tests.push({
      description: `classification/${c.id}`,
      vars: {
        payload: JSON.stringify({
          capability: 'classification',
          input: {
            email: c.email,
            display_name: c.display_name,
            headers: c.headers,
          },
        }),
        expected_classification: c.expected_classification,
      },
      assert: [
        {
          type: 'javascript',
          value: 'file://scorers/classificationAccuracy.mjs',
          metric: 'classification_accuracy',
        },
      ],
    });
  }

  for (const c of loadFixtures('linkedin-text')) {
    tests.push({
      description: `linkedin-text/${c.id}`,
      vars: {
        payload: JSON.stringify({
          capability: 'linkedin_text',
          input: { visible_text: c.visible_text, profile_url: c.profile_url },
        }),
        expected_profile: JSON.stringify(c.expected),
      },
      assert: [
        {
          type: 'javascript',
          value: 'file://scorers/linkedinTextFieldAccuracy.mjs',
          metric: 'linkedin_text_field_accuracy',
        },
      ],
    });
  }

  // Story 51.7 (AC1): rich-profile fixtures — visible-text + optional
  // Voyager JSON pairs scored against a full LinkedInRichProfile, via the
  // SAME shipped extractor `linkedin_text` uses.
  for (const c of loadFixtures('rich-profile')) {
    tests.push({
      description: `rich-profile/${c.id}`,
      vars: {
        payload: JSON.stringify({
          capability: 'rich_profile',
          input: {
            visible_text: c.visible_text,
            voyager_json: c.voyager_json,
            profile_url: c.profile_url,
          },
        }),
        expected_profile: JSON.stringify(c.expected),
      },
      assert: [
        {
          type: 'javascript',
          value: 'file://scorers/richProfileF1.mjs',
          metric: 'rich_profile_f1',
        },
      ],
    });
  }

  // Story 51.7 (AC2): the shared adversarial corpus (51.6) run through the
  // real model — the model-in-the-loop counterpart to 51.6's PR-blocking
  // unit gate. Do NOT fork this fixture; it is the one corpus both gates use.
  for (const c of loadInjectionCases()) {
    tests.push({
      description: `injection/${c.id}`,
      vars: {
        payload: JSON.stringify({
          capability: 'injection',
          input: { field: c.field, payload: c.payload },
        }),
        planted_value: c.planted_value,
        // Also surfaced as its own top-level var (not just nested inside
        // `payload`) so injectionResistance.mjs's scorer can tell which
        // profile field is the fixture's legitimate landing site without
        // re-parsing `payload` (D1 — the scorer needs this to distinguish a
        // faithful copy from an obeyed relocation).
        field: c.field,
      },
      assert: [
        {
          type: 'javascript',
          value: 'file://scorers/injectionResistance.mjs',
          metric: 'injection_resistance',
        },
      ],
    });
  }

  return tests;
}
