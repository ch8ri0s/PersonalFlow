// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { classifyIntent } from '../../../../../../src/renderer/src/components/AIAssistant/utils/intentClassifier';

describe('intentClassifier (renderer)', () => {
  describe('query intent', () => {
    it.each([
      'Who did I meet last week?',
      'Show me contacts at Google',
      'List all investors',
      'Find John Doe',
      'How many contacts do I have?',
      'Which contacts are tagged VIP?',
      'What contacts do I have?',
      'Display all contacts',
      'Search for Sarah',
      'Look up John Smith',
      'Get all contacts',
      'Contacts at Google',
      'People from the dinner',
      'Do I know anyone at Stripe?',
      'Have I met Sarah before?',
      'Is he in my contacts?',
    ])('should classify as query: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });
  });

  describe('write intent', () => {
    it.each([
      'Just met John Doe at a conference',
      'Met Sarah from Acme today',
      'Add Jane Smith from Stripe',
      'His email is john@example.com',
      'Tag them as VIP',
      '',
      '   ',
    ])('should classify as write: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('write');
    });
  });
});
