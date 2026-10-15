import React from 'react';
import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';

export const LanguageSwitch: React.FC = () => {
  const { i18n } = useTranslation();

  const toggleLanguage = () => {
    const nextLang = i18n.language === 'en' ? 'kn' : 'en';
    i18n.changeLanguage(nextLang);
    if (typeof window !== 'undefined') {
      localStorage.setItem('civicflow_lang', nextLang);
    }
  };

  return (
    <button
      onClick={toggleLanguage}
      className="inline-flex items-center space-x-1 px-2 py-1 text-xs sm:space-x-1.5 sm:px-3 sm:py-1.5 sm:text-sm rounded font-medium border border-[#E0E0E0] bg-white hover:bg-[#F3F2F1] transition-colors"
      title="Switch Language / ಭಾಷೆಯನ್ನು ಬದಲಾಯಿಸಿ"
    >
      <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#0078D4]" />
      <span>{i18n.language === 'en' ? 'ಕನ್ನಡ' : 'English'}</span>
    </button>
  );
};
