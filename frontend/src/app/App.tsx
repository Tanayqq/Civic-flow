import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Navbar } from '../components/ui/Navbar';
import { HomeView } from '../features/home/HomeView';
import { CaptureView } from '../features/capture/CaptureView';
import { ReviewView } from '../features/review/ReviewView';
import { HandoffView } from '../features/handoff/HandoffView';
import { ComplaintDetailView } from '../features/complaints/ComplaintDetailView';
import { ReportsListView } from '../features/reports/ReportsListView';
import { LoginView } from '../features/auth/LoginView';
import { RegisterView } from '../features/auth/RegisterView';
import { api } from '../services/api';

export const App: React.FC = () => {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getMe()
      .then((res) => {
        if (res.data?.user) setUser(res.data.user);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {}
    setUser(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA] text-[#616161] text-sm">
        Loading CivicFlow...
      </div>
    );
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen flex flex-col bg-[#F8F9FA]">
        <Navbar user={user} onLogout={handleLogout} />

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6">
          <Routes>
            <Route path="/" element={<HomeView />} />
            <Route path="/capture" element={<CaptureView />} />
            <Route path="/review" element={<ReviewView />} />
            <Route path="/handoff/:id" element={<HandoffView />} />
            <Route path="/complaints/:id" element={<ComplaintDetailView />} />
            <Route path="/reports" element={<ReportsListView />} />
            <Route
              path="/login"
              element={user ? <Navigate to="/" replace /> : <LoginView onLoginSuccess={setUser} />}
            />
            <Route
              path="/register"
              element={user ? <Navigate to="/" replace /> : <RegisterView onRegisterSuccess={setUser} />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <footer className="bg-white border-t border-[#E0E0E0] py-4 text-center text-xs text-[#616161]">
          <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <div>CivicFlow Bengaluru Pilot — Greater Bengaluru Authority Area</div>
            <div className="text-[11px] text-[#8A8886]">
              DPDP Act 2023 Compliant • Assisted Filing by Default
            </div>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
};
export default App;
