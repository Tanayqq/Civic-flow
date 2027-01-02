import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheck, Lock } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../services/api';

import { validateIndianPhone, validatePassword } from './auth-validation';

interface RegisterViewProps {
  onRegisterSuccess: (user: any) => void;
}

export const RegisterView: React.FC<RegisterViewProps> = ({ onRegisterSuccess }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentGiven) {
      setError('You must accept the DPDP informed consent to register.');
      return;
    }

    // Client-side phone validation
    const phoneCheck = validateIndianPhone(phone);
    if (!phoneCheck.isValid) {
      setError(t(phoneCheck.errorKey || 'auth.invalidPhone'));
      return;
    }

    // Client-side password validation (min 15 chars, max 72 bytes, blocklist)
    const passwordCheck = validatePassword(password);
    if (!passwordCheck.isValid) {
      setError(t(passwordCheck.errorKey || 'auth.passwordMinLength'));
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await api.register({
        name,
        email,
        phone: phoneCheck.normalized || (phone.trim() || undefined),
        password,
        consentGiven: true,
      });
      onRegisterSuccess(res.data.user);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <Card className="space-y-6">
        <div className="text-center space-y-1">
          <div className="w-12 h-12 rounded-full bg-[#EFF6FC] text-[#0078D4] flex items-center justify-center mx-auto mb-2">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#242424]">{t('auth.registerTitle')}</h1>
          <p className="text-xs text-[#616161]">Empowering Bengaluru citizens with transparent civic action</p>
        </div>

        {error && (
          <div role="alert" className="bg-[#FDE7E9] text-[#A80000] p-3 rounded text-xs border border-[#F19999]">
            {error}
          </div>
        )}

        <Link to="/trust?from=signup" className="underline">{t('trust.title')}</Link>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="register-name" className="block text-xs font-semibold text-[#242424] mb-1">
              {t('auth.name')}
            </label>
            <input
              id="register-name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
              placeholder="e.g. Ramesh Kumar"
            />
          </div>

          <div>
            <label htmlFor="register-email" className="block text-xs font-semibold text-[#242424] mb-1">
              {t('auth.email')}
            </label>
            <input
              id="register-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
              placeholder="citizen@bengaluru.in"
            />
          </div>

          <div>
            <label htmlFor="register-phone" className="block text-xs font-semibold text-[#242424] mb-1">
              {t('auth.phone')}
            </label>
            <input
              id="register-phone"
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
              placeholder={t('auth.phonePlaceholder')}
            />
            <p className="text-xs text-[#616161] mt-1">{t('auth.phoneUnverifiedNote')}</p>
          </div>

          <div>
            <label htmlFor="register-password" className="block text-xs font-semibold text-[#242424] mb-1">
              {t('auth.password')}
            </label>
            <input
              id="register-password"
              type="password"
              required
              autoComplete="new-password"
              minLength={15}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
              placeholder={t('auth.passwordPlaceholder')}
            />
          </div>

          {/* Mandatory DPDP Informed Consent Checkbox */}
          <div className="bg-[#F8F9FA] p-3 rounded border border-[#E0E0E0] text-xs">
            <label className="flex items-start space-x-2.5 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 rounded border-[#8A8886] text-[#0078D4] focus:ring-[#0078D4]"
              />
              <span className="text-[#616161] leading-relaxed">
                <Lock className="w-3.5 h-3.5 inline mr-1 text-[#0078D4]" />
                {t('auth.dpdpConsent')}
              </span>
            </label>
          </div>

          <Button type="submit" disabled={loading || !consentGiven} className="w-full">
            {loading ? t('common.loading') : t('auth.submitRegister')}
          </Button>
        </form>

        <div className="text-center text-xs text-[#616161] pt-2 border-t border-[#E0E0E0]">
          <Link to="/login" className="text-[#0078D4] font-medium hover:underline">
            {t('auth.haveAccount')}
          </Link>
        </div>
      </Card>
    </div>
  );
};
