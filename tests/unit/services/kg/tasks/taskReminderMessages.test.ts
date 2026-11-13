/**
 * Main-process reminder strings (no react-i18next in main): en + fr.
 */
import { describe, it, expect } from 'vitest';
import {
  reminderMessage,
  overdueMessage,
  resolveReminderLocale,
} from '../../../../../src/services/kg/tasks/taskReminderMessages';

describe('resolveReminderLocale', () => {
  it('maps regional French and English to the catalog', () => {
    expect(resolveReminderLocale('fr-CH')).toBe('fr');
    expect(resolveReminderLocale('fr')).toBe('fr');
    expect(resolveReminderLocale('en-US')).toBe('en');
  });

  it('falls back to English for unknown or missing locales', () => {
    expect(resolveReminderLocale('de-DE')).toBe('en');
    expect(resolveReminderLocale('')).toBe('en');
    expect(resolveReminderLocale(undefined)).toBe('en');
  });
});

describe('reminderMessage', () => {
  it('uses the task content as the body', () => {
    expect(reminderMessage('Call Anna', 'en')).toEqual({
      title: 'Task reminder',
      body: 'Call Anna',
    });
    expect(reminderMessage('Appeler Anna', 'fr')).toEqual({
      title: 'Rappel de tâche',
      body: 'Appeler Anna',
    });
  });
});

describe('overdueMessage', () => {
  it('counts tasks and previews up to three of them', () => {
    expect(overdueMessage(['a', 'b', 'c', 'd', 'e'], 'en')).toEqual({
      title: '5 tasks overdue',
      body: 'a, b, c and 2 more',
    });
  });

  it('does not add "more" when every task fits', () => {
    expect(overdueMessage(['a', 'b'], 'en')).toEqual({
      title: '2 tasks overdue',
      body: 'a, b',
    });
  });

  it('is localized in French', () => {
    expect(overdueMessage(['a', 'b', 'c', 'd'], 'fr')).toEqual({
      title: '4 tâches en retard',
      body: 'a, b, c et 1 de plus',
    });
  });
});
