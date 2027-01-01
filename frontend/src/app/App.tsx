import {TrustView} from '../features/privacy/TrustView';
import {SharedIssue} from '../features/complaints/CommunityShare';
import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Navbar } from '../components/ui/Navbar';
import { ServerWarmupNotice } from '../components/ui/ServerWarmupNotice';
import { HomeView } from '../features/home/HomeView';
import { CaptureView } from '../features/capture/CaptureView';
import { ReviewView } from '../features/review/ReviewView';
import { HandoffView } from '../features/handoff/HandoffView';
import { ComplaintDetailView } from '../features/complaints/ComplaintDetailView';
import { ReportsListView } from '../features/reports/ReportsListView';
import { LoginView } from '../features/auth/LoginView';
import { RegisterView } from '../features/auth/RegisterView';
import { GuestStart } from '../features/auth/GuestStart';
import { api } from '../services/api';

export const App: React.FC = () => {
  const { t } = useTranslation();
  const [user, setUser] = useState<any>(null);
  const [serverReady, setServerReady] = useState(false);
  const [serverError, setServerError] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  const runHealthCheck = () => {
    setServerError(false);
    setAuthChecked(false);
    api.checkHealth()
      .then((isHealthy) => {
        if (isHealthy) {
          setServerReady(true);
          setServerError(false);
          return api.getMe();
        } else {
          setServerReady(false);
          setServerError(true);
          return null;
        }
      })
      .then((res) => {
        if (res?.data?.user) setUser(res.data.user);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  };

  useEffect(() => {
    runHealthCheck();
  }, []);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {}
    // The unsaved photo, text and location must not stay behind for the next person on a shared device.
    sessionStorage.clear();
    setUser(null);
  };

  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col bg-[#F8F9FA] overflow-x-hidden w-full max-w-full">
        {/* Banner shown if server is waking up or failed to respond */}
        {!serverReady && (
          <ServerWarmupNotice
            isBlocking={false}
            isError={serverError}
            onRetry={runHealthCheck}
          />
        )}

        <Navbar user={user} onLogout={handleLogout} />

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
          <Routes>
            <Route path="/" element={<HomeView />} />
            <Route path="/trust" element={<TrustView signedIn={!!user} onDeleted={()=>setUser(null)}/>} />
            {/* Capture blocked until /health succeeds (Requirement 7) */}
            <Route
              path="/capture"
              element={
                !serverReady ? (
                  <ServerWarmupNotice
                    isBlocking={true}
                    isError={serverError}
                    onRetry={runHealthCheck}
                  />
                ) : !authChecked ? (
                  <p role="status">{t('common.loading')}</p>
                ) : user ? (
                  <CaptureView />
                ) : (
                  <GuestStart onStarted={setUser} />
                )
              }
            />
            <Route path="/review" element={<ReviewView />} />
            <Route path="/handoff/:id" element={<HandoffView />} />
            <Route path="/complaints/:id" element={<ComplaintDetailView />} />
            <Route path="/shared/:token" element={<SharedIssue/>}/>
            <Route path="/reports" element={<ReportsListView />} />
            {/* Login blocked until /health succeeds (Requirement 7) */}
            <Route
              path="/login"
              element={
                !serverReady ? (
                  <ServerWarmupNotice
                    isBlocking={true}
                    isError={serverError}
                    onRetry={runHealthCheck}
                  />
                ) : user && user.role !== 'guest' ? (
                  <Navigate to="/" replace />
                ) : (
                  <LoginView onLoginSuccess={setUser} />
                )
              }
            />
            <Route
              path="/register"
              element={
                !serverReady ? (
                  <ServerWarmupNotice
                    isBlocking={true}
                    isError={serverError}
                    onRetry={runHealthCheck}
                  />
                ) : user && user.role !== 'guest' ? (
                  <Navigate to="/" replace />
                ) : (
                  <RegisterView onRegisterSuccess={setUser} />
                )
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <footer className="bg-white border-t border-[#E0E0E0] py-4 text-center text-xs text-[#616161]">
          <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <div>{t('app.footerPilot')}</div><Link to="/trust" className="underline">{t('trust.title')}</Link>
            <div className="text-[11px] text-[#8A8886]">
              {t('app.footerTagline')}
            </div>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
};
export default App;
