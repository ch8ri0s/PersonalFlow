# i18n Implementation Guide for PersonalFlow CRM

## Overview

PersonalFlow CRM now supports internationalization (i18n) with English and French languages. The implementation uses `react-i18next` for translation management and integrates with the existing settings system for language persistence.

## Architecture

### Core Components

1. **i18n Configuration** (`src/renderer/src/i18n/index.ts`)
   - Initializes react-i18next with language detection
   - Manages language switching and persistence
   - Integrates with the SettingsService

2. **Translation Files** (`src/renderer/src/i18n/locales/`)
   - `en.json` - English translations
   - `fr.json` - French translations
   - Organized by feature namespaces

3. **Custom Hook** (`src/renderer/src/hooks/useTranslation.ts`)
   - Wraps react-i18next's useTranslation
   - Provides convenience methods for different namespaces
   - Handles language switching

4. **Language Selector Component** (`src/renderer/src/components/LanguageSelector.tsx`)
   - Reusable dropdown for language selection
   - Can be used anywhere in the app

## Usage

### Basic Translation

```tsx
import { useTranslation } from '../hooks/useTranslation';

const MyComponent = () => {
  const { t } = useTranslation();
  
  return (
    <div>
      <h1>{t('common.save')}</h1>
      <p>{t('dashboard.welcome')}</p>
    </div>
  );
};
```

### Namespace-Specific Translations

```tsx
import { useTranslation } from '../hooks/useTranslation';

const ContactsPage = () => {
  const { tContacts, tCommon } = useTranslation();
  
  return (
    <div>
      <h1>{tContacts('title')}</h1>
      <button>{tCommon('save')}</button>
    </div>
  );
};
```

### Language Switching

```tsx
import { useTranslation } from '../hooks/useTranslation';

const LanguageSettings = () => {
  const { setLanguage, currentLanguage, supportedLanguages } = useTranslation();
  
  const handleLanguageChange = async (language) => {
    await setLanguage(language);
  };
  
  return (
    <select value={currentLanguage} onChange={(e) => handleLanguageChange(e.target.value)}>
      {Object.entries(supportedLanguages).map(([code, name]) => (
        <option key={code} value={code}>{name}</option>
      ))}
    </select>
  );
};
```

## Translation File Structure

### Namespace Organization

```json
{
  "common": {
    "save": "Save",
    "cancel": "Cancel",
    "delete": "Delete"
  },
  "navigation": {
    "dashboard": "Dashboard",
    "contacts": "Contacts",
    "settings": "Settings"
  },
  "contacts": {
    "title": "Contacts",
    "createContact": "Create Contact",
    "editContact": "Edit Contact"
  },
  "settings": {
    "title": "Settings",
    "language": "Language",
    "theme": "Theme"
  }
}
```

### Key Naming Conventions

- Use camelCase for keys
- Group related translations under namespaces
- Use descriptive names that indicate context
- Avoid abbreviations unless commonly understood

## Settings Integration

### Language Persistence

The language setting is automatically persisted to the encrypted settings database when changed:

```typescript
// Language changes are automatically saved
await setLanguage('fr'); // Saves to settings and updates UI immediately
```

### Initialization

The app automatically loads the saved language preference on startup:

```typescript
// In App.tsx
useEffect(() => {
  initializeLanguageFromSettings();
}, []);
```

## Adding New Languages

### 1. Add Language Support

Update `src/renderer/src/i18n/index.ts`:

```typescript
export const SUPPORTED_LANGUAGES = {
  en: 'English',
  fr: 'Français',
  es: 'Español', // New language
  de: 'Deutsch'  // New language
} as const;
```

### 2. Create Translation Files

Create new translation files:
- `src/renderer/src/i18n/locales/es.json`
- `src/renderer/src/i18n/locales/de.json`

### 3. Import in Configuration

Update the i18n configuration:

```typescript
import esTranslations from './locales/es.json';
import deTranslations from './locales/de.json';

i18n.init({
  resources: {
    en: { translation: enTranslations },
    fr: { translation: frTranslations },
    es: { translation: esTranslations },
    de: { translation: deTranslations }
  }
});
```

## Best Practices

### 1. Translation Keys

- Use meaningful, descriptive keys
- Group related translations under namespaces
- Avoid hardcoded strings in components

```tsx
// Good
{t('contacts.createNewContact')}

// Bad
{t('cnc')}
```

### 2. Pluralization

Use react-i18next's pluralization features:

```json
{
  "contacts": {
    "itemCount": "{{count}} contact",
    "itemCount_plural": "{{count}} contacts"
  }
}
```

```tsx
{t('contacts.itemCount', { count: contactCount })}
```

### 3. Interpolation

Use interpolation for dynamic content:

```json
{
  "messages": {
    "welcome": "Welcome, {{name}}!"
  }
}
```

```tsx
{t('messages.welcome', { name: user.name })}
```

### 4. Context-Specific Translations

Use different keys for the same word in different contexts:

```json
{
  "common": {
    "save": "Save"
  },
  "contacts": {
    "saveContact": "Save Contact"
  }
}
```

## Testing

### Unit Tests

Test components with different languages:

```tsx
import { render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';

const renderWithI18n = (component, language = 'en') => {
  i18n.changeLanguage(language);
  return render(
    <I18nextProvider i18n={i18n}>
      {component}
    </I18nextProvider>
  );
};

test('renders in French', () => {
  const { getByText } = renderWithI18n(<MyComponent />, 'fr');
  expect(getByText('Enregistrer')).toBeInTheDocument();
});
```

## Troubleshooting

### Common Issues

1. **Missing Translation Keys**
   - Check browser console for missing key warnings
   - Ensure keys exist in all language files

2. **Language Not Persisting**
   - Verify SettingsService is properly initialized
   - Check that `window.api.saveSettings` is available

3. **Translations Not Updating**
   - Ensure components are using the `useTranslation` hook
   - Check that language changes trigger re-renders

### Debug Mode

Enable i18n debug mode in development:

```typescript
i18n.init({
  debug: process.env.NODE_ENV === 'development',
  // ... other config
});
```

## Performance Considerations

### Lazy Loading

For larger applications, consider lazy loading translation files:

```typescript
// Future enhancement
const loadTranslations = async (language) => {
  const translations = await import(`./locales/${language}.json`);
  return translations.default;
};
```

### Bundle Size

Monitor translation file sizes and consider:
- Removing unused translations
- Splitting large namespaces
- Using translation management tools

## Future Enhancements

1. **RTL Language Support**
   - Add RTL detection to useTranslation hook
   - Update CSS for RTL layouts

2. **Translation Management**
   - Integration with translation services (Crowdin, Lokalise)
   - Automated translation updates

3. **Pluralization Rules**
   - Advanced pluralization for complex languages
   - Number formatting based on locale

4. **Date/Time Localization**
   - Locale-specific date formats
   - Time zone handling

## Conclusion

The i18n implementation in PersonalFlow CRM provides a solid foundation for multi-language support. It integrates seamlessly with the existing settings system and provides a developer-friendly API for adding translations throughout the application.

For questions or issues, refer to the [react-i18next documentation](https://react.i18next.com/) or check the implementation files in the `src/renderer/src/i18n/` directory. 