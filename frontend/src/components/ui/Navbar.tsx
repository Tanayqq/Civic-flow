import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Shield, FileText, PlusCircle, LogOut } from 'lucide-react';
import { LanguageSwitch } from './LanguageSwitch';
import { Button } from './Button';

interface NavbarProps {
  user: any;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ user, onLogout }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <header className="bg-white border-b border-[#E0E0E0] sticky top-0 z-50">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        {/* Brand */}
        <Link to="/" className="flex items-center space-x-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0078D4] flex items-center justify-center text-white shadow-sm">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-lg text-[#242424] leading-tight flex items-center space-x-2">
              <span>{t('app.name')}</span>
              <span className="text-xs bg-[#EFF6FC] text-[#0078D4] font-semibold px-2 py-0.5 rounded border border-[#C7E0F4] hidden sm:inline-block">
                {t('app.subtitle')}
              </span>
            </div>
            <div className="text-xs text-[#616161] hidden sm:block">{t('app.tagline')}</div>
          </div>
        </Link>

        {/* Navigation links & controls */}
        <div className="flex items-center space-x-1.5 sm:space-x-3">
          <LanguageSwitch />

          {user ? (
            <>
              <Button size="sm" className="hidden sm:inline-flex items-center space-x-1" onClick={() => navigate('/capture')}>
                <PlusCircle className="w-4 h-4 mr-1" aria-hidden="true" />
                <span>{t('nav.report')}</span>
              </Button>
              {/* Icon-only on phones so the header stays on one line; the label keeps it named for screen readers. */}
              <Button variant="subtle" size="sm" aria-label={t('nav.myReports')} className="inline-flex items-center space-x-1 px-2 py-1 text-xs sm:px-3 sm:py-1.5 sm:text-sm" onClick={() => navigate('/reports')}>
                <FileText className="w-4 h-4 sm:mr-1" aria-hidden="true" />
                <span className="hidden sm:inline">{t('nav.myReports')}</span>
              </Button>
              {user.role === 'guest' && (
                <Button size="sm" variant="outline" className="px-2 py-1 text-xs sm:px-3 sm:py-1.5 sm:text-sm" onClick={() => navigate('/register')}>
                  {t('guest.saveReports')}
                </Button>
              )}
              <Button
                variant="subtle"
                size="sm"
                onClick={onLogout}
                title={t('nav.logout')}
                aria-label={t('nav.logout')}
                className="text-[#A80000] px-2"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
              </Button>
            </>
          ) : (
            <div className="flex items-center space-x-1 sm:space-x-2">
              <Button variant="subtle" size="sm" className="px-2 py-1 text-xs sm:px-3 sm:py-1.5 sm:text-sm" onClick={() => navigate('/login')}>
                {t('nav.login')}
              </Button>
              <Button size="sm" className="px-2 py-1 text-xs sm:px-3 sm:py-1.5 sm:text-sm" onClick={() => navigate('/register')}>
                {t('nav.register')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
