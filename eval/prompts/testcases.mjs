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

  return tests;
}
