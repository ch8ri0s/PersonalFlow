import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import { useTranslation } from '../hooks/useTranslation';
import { type SupportedLanguage } from '../i18n';

interface LanguageSelectorProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Language selector component that can be used anywhere in the app
 */
export const LanguageSelector: React.FC<LanguageSelectorProps> = ({ 
  className = '',
  size = 'md'
}) => {
  const { t, setLanguage, currentLanguage, supportedLanguages } = useTranslation();

  const handleLanguageChange = async (language: SupportedLanguage) => {
    await setLanguage(language);
  };

  const sizeClasses = {
    sm: 'h-8 text-sm',
    md: 'h-10',
    lg: 'h-12 text-lg'
  };

  return (
    <Select
      value={currentLanguage}
      onValueChange={handleLanguageChange}
    >
      <SelectTrigger className={`${sizeClasses[size]} ${className}`}>
        <SelectValue placeholder={t('settings.language')} />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(supportedLanguages).map(([code, name]) => (
          <SelectItem key={code} value={code}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export default LanguageSelector; 