import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../services/api';

/** Lets a signed-out citizen start reporting with one consent tick instead of a full registration. */
export const GuestStart: React.FC<{ onStarted: (user: any) => void }> = ({ onStarted }) => {
  const { t } = useTranslation();
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const start = async () => {
    setBusy(true); setError('');
    try { onStarted((await api.startGuest()).data.user); }
    catch { setError(t('guest.error')); }
    finally { setBusy(false); }
  };
  return <div className="max-w-md mx-auto"><Card className="space-y-4">
    <h1 className="text-xl font-bold text-[#242424]">{t('guest.title')}</h1>
    <p className="text-sm">{t('guest.intro')}</p>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)}/><span>{t('guest.consent')}</span></label>
    <Link to="/trust" className="block text-sm underline">{t('guest.privacyLink')}</Link>
    <Button className="w-full" disabled={!consent || busy} onClick={() => void start()}>{busy ? t('common.loading') : t('guest.continue')}</Button>
    {error && <p role="alert" className="text-sm text-[#A80000]">{error}</p>}
    <p className="text-sm">{t('guest.haveAccount')} <Link to="/login" className="underline">{t('nav.login')}</Link> · <Link to="/register" className="underline">{t('nav.register')}</Link></p>
  </Card></div>;
};
