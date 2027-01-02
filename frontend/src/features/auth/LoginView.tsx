import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Shield } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../services/api';

interface LoginViewProps {
  onLoginSuccess: (user: any) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await api.login({ email, password });
      onLoginSuccess(res.data.user);
      navigate(/^\/shared\/[a-f0-9]{64}$/.test(location.state?.resumeShare||'')?location.state.resumeShare:location.state?.resumeReview === true ? '/review' : location.state?.resumeReports === true ? '/reports' : '/');
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <Card className="space-y-6">
        <div className="text-center space-y-1">
          <div className="w-12 h-12 rounded-full bg-[#EFF6FC] text-[#0078D4] flex items-center justify-center mx-auto mb-2">
            <Shield className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#242424]">{t('auth.loginTitle')}</h1>
          <p className="text-xs text-[#616161]">Citizen Portal for Bengaluru Municipal Redressal</p>
        </div>

        {error && (
          <div role="alert" className="bg-[#FDE7E9] text-[#A80000] p-3 rounded text-xs border border-[#F19999]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-[#242424] mb-1">
              {t('auth.email')}
            </label>
            <input
              id="login-email"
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
            <label htmlFor="login-password" className="block text-xs font-semibold text-[#242424] mb-1">
              {t('auth.password')}
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full text-sm p-2.5 rounded border border-[#E0E0E0] focus:ring-2 focus:ring-[#0078D4]"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? t('common.loading') : t('auth.submitLogin')}
          </Button>
        </form>

        <div className="text-center text-xs text-[#616161] pt-2 border-t border-[#E0E0E0]">
          <Link to="/register" className="text-[#0078D4] font-medium hover:underline">
            {t('auth.needAccount')}
          </Link>
        </div>
      </Card>
    </div>
  );
};
