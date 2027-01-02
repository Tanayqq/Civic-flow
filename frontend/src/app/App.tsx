import React, { Suspense, lazy, useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/ui/Button';
import { Navbar } from '../components/ui/Navbar';
import { ServerWarmupNotice } from '../components/ui/ServerWarmupNotice';
import { HomeView } from '../features/home/HomeView';
import { api } from '../services/api';

// Only the home screen ships in the first download; the rest follow in the background (see below).
const screens = {
  TrustView: () => import('../features/privacy/TrustView').then(m => ({ default: m.TrustView })),
  SharedIssue: () => import('../features/complaints/CommunityShare').then(m => ({ default: m.SharedIssue })),
  CaptureView: () => import('../features/capture/CaptureView').then(m => ({ default: m.CaptureView })),
  ReviewView: () => import('../features/review/ReviewView').then(m => ({ default: m.ReviewView })),
  HandoffView: () => import('../features/handoff/HandoffView').then(m => ({ default: m.HandoffView })),
  ComplaintDetailView: () => import('../features/complaints/ComplaintDetailView').then(m => ({ default: m.ComplaintDetailView })),
  ReportsListView: () => import('../features/reports/ReportsListView').then(m => ({ default: m.ReportsListView })),
  LoginView: () => import('../features/auth/LoginView').then(m => ({ default: m.LoginView })),
  RegisterView: () => import('../features/auth/RegisterView').then(m => ({ default: m.RegisterView })),
  GuestStart: () => import('../features/auth/GuestStart').then(m => ({ default: m.GuestStart })),
};
// A screen can fail to download when offline or just after a release; offer a reload instead of a blank page.
const LoadFailed = () => {
  const { t } = useTranslation();
  return <div role="alert" className="text-center py-10 space-y-3"><p>{t('common.error')}</p><Button size="sm" onClick={() => window.location.reload()}>{t('handoff.retry')}</Button></div>;
};
const screen = (load: () => Promise<{ default: React.ComponentType<any> }>) => lazy(() => load().catch(() => ({ default: LoadFailed as React.ComponentType<any> })));
const TrustView = screen(screens.TrustView);
const SharedIssue = screen(screens.SharedIssue);
const CaptureView = screen(screens.CaptureView);
const ReviewView = screen(screens.ReviewView);
const HandoffView = screen(screens.HandoffView);
const ComplaintDetailView = screen(screens.ComplaintDetailView);
const ReportsListView = screen(screens.ReportsListView);
const LoginView = screen(screens.LoginView);
const RegisterView = screen(screens.RegisterView);
const GuestStart = screen(screens.GuestStart);

/** A screen that sends the citizen here to resume something found the session expired, even if the app still shows them as signed in. */
const SignIn = ({ user, onLoginSuccess }: { user: any; onLoginSuccess: (user: any) => void }) => {
  const resuming = useLocation().state;
  return user && user.role !== 'guest' && !resuming ? <Navigate to="/" replace /> : <LoginView onLoginSuccess={onLoginSuccess} />;
};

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

  // Fetch the other screens once the first one is usable, so later steps work at once, even if the signal drops.
  useEffect(() => {
    if (serverReady) Object.values(screens).forEach(load => load().catch(() => {}));
  }, [serverReady]);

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
          <Suspense fallback={<p role="status">{t('common.loading')}</p>}>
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
                ) : (
                  <SignIn user={user} onLoginSuccess={setUser} />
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
          </Suspense>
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
