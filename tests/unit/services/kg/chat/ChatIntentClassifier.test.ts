// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { classifyIntent } from '../../../../../src/services/kg/chat/ChatIntentClassifier';

describe('ChatIntentClassifier', () => {
  describe('query intent detection', () => {
    // Question-word openers
    it.each([
      'Who did I meet last week?',
      'who works at Google',
      'Who is John Doe?',
    ])('should detect "who" opener: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    it.each([
      'What contacts do I have at Acme?',
      'what people work in finance',
      'What companies are in my network?',
    ])('should detect "what contacts/people/companies": "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    it.each([
      'Which contacts are tagged investor?',
      'which company does Sarah work at',
    ])('should detect "which" opener: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    it.each([
      'How many contacts do I have?',
      'how many companies are tagged startup',
    ])('should detect "how many" opener: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    // Command-style query openers
    it.each([
      'Show me contacts at Google',
      'show me everyone I met last month',
    ])('should detect "show me" opener: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    it.each(['List all investors', 'list contacts tagged VIP'])(
      'should detect "list" opener: "%s"',
      (msg) => {
        expect(classifyIntent(msg)).toBe('query');
      }
    );

    it.each([
      'Find John Doe',
      'find contacts from last week',
      'Find people at Stripe',
    ])('should detect "find" opener: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    it.each(['Display all contacts', 'display companies in tech'])(
      'should detect "display" opener: "%s"',
      (msg) => {
        expect(classifyIntent(msg)).toBe('query');
      }
    );

    it.each(['Search for Sarah', 'search for investors'])(
      'should detect "search for" opener: "%s"',
      (msg) => {
        expect(classifyIntent(msg)).toBe('query');
      }
    );

    it.each(['Look up John Smith', 'look up contacts at Acme'])(
      'should detect "look up" opener: "%s"',
      (msg) => {
        expect(classifyIntent(msg)).toBe('query');
      }
    );

    it.each(['Get all contacts', 'get me the VIP list', 'get my contacts'])(
      'should detect "get all/me/my" opener: "%s"',
      (msg) => {
        expect(classifyIntent(msg)).toBe('query');
      }
    );

    // Entity-type + preposition patterns
    it.each([
      'Contacts at Google',
      'people from the YC dinner',
      'companies in tech',
      'contacts who are investors',
      'people that I met',
      'contacts with tag VIP',
    ])('should detect entity+preposition pattern: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    // Question mark
    it.each([
      'Did I meet anyone at the party?',
      'Is Sarah in my contacts?',
      'Any investors?',
    ])('should detect question mark: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });

    // "do I know" / "have I met"
    it.each([
      'Do I know anyone at Stripe?',
      'have I met Sarah before',
      'Do I know John',
    ])('should detect "do I know"/"have I met": "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('query');
    });
  });

  describe('write intent (default)', () => {
    it.each([
      'Just met John Doe at a conference',
      'Met Sarah from Acme today',
      'Had coffee with Tom, he works at Google',
      'Add Jane Smith from Stripe',
      'I met a new investor named Bob',
      'Ran into an old friend at the event',
      "She's the CEO of NewCo",
      'His email is john@example.com',
      'Tag them as VIP',
      'Met Sarah and Tom at YC dinner #investor',
      'Add note about the meeting',
    ])('should default to write for: "%s"', (msg) => {
      expect(classifyIntent(msg)).toBe('write');
    });

    it('should return write for empty string', () => {
      expect(classifyIntent('')).toBe('write');
    });

    it('should return write for whitespace-only string', () => {
      expect(classifyIntent('   ')).toBe('write');
    });
  });

  describe('edge cases', () => {
    it('should classify "What a great meeting with John!" as write (no entity keyword)', () => {
      expect(classifyIntent('What a great meeting with John!')).toBe('write');
    });

    it('should classify "List of things to do" as query (starts with "list")', () => {
      // "List" is a query opener — conservative bias toward query for list commands
      expect(classifyIntent('List of things to do')).toBe('query');
    });

    it('should classify "Finding new contacts is hard" as write (not exact "find")', () => {
      // "Finding" is not the same as "find" — word boundary prevents false positives
      expect(classifyIntent('Finding new contacts is hard')).toBe('write');
    });

    it('should handle messages with leading/trailing whitespace', () => {
      expect(classifyIntent('  Who works at Google  ')).toBe('query');
      expect(classifyIntent('  Met John yesterday  ')).toBe('write');
    });
  });

  // Epic 38 review finding #25: a write that happens to end with `?`
  // must not get silently routed to the read path.
  describe('write openers win over trailing-? (finding #25)', () => {
    it.each([
      'Add Bob to my contacts?',
      'Create a contact for Sarah Chen?',
      'Remember Tom from yesterday?',
      'Tag them as investor?',
      'Remove Bob?',
    ])('classifies "%s" as write even with trailing "?"', (msg) => {
      expect(classifyIntent(msg)).toBe('write');
    });

    it.each(['Bob at Acme?', 'Sarah Chen?', 'anyone at Google?'])(
      'classifies free-form trailing-? as query: "%s"',
      (msg) => {
        expect(classifyIntent(msg)).toBe('query');
      }
    );
  });
});
