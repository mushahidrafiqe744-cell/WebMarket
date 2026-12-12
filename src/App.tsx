/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { X } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthCallbackPage } from './components/AuthCallbackPage';
import { AuthPage } from './components/AuthPage';
import { BuyerDashboard } from './components/BuyerDashboard';
import { ExplorePage } from './components/ExplorePage';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { IntroOverlay } from './components/IntroOverlay';
import { Navbar } from './components/Navbar';
import { SellerDashboard } from './components/SellerDashboard';
import { WebsiteDetailsPage } from './components/WebsiteDetailsPage';
import { AuthProvider, useAuth } from './context/AuthContext';

const MarketplaceShell: React.FC = () => {
  const { route, toasts, dismissToast } = useAuth();
  const [introAnimating, setIntroAnimating] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
    return cleanPath === '/';
  });

  const renderPage = () => {
    switch (route.page) {
      case 'home':
        return <HomePage introDelay={introAnimating ? 0.9 : 0} />;
      case 'explore':
        return <ExplorePage initialQuery={route.query} initialCategory={route.category} />;
      case 'details':
        return <WebsiteDetailsPage listingId={route.id} />;
      case 'auth':
        return <AuthPage initialMode={route.mode} />;
      case 'auth-callback':
        return <AuthCallbackPage />;
      case 'buyer':
        return <BuyerDashboard />;
      case 'seller':
        return <SellerDashboard />;
      case 'admin':
        return <AdminDashboard />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <IntroOverlay
        enabled={introAnimating && route.page === 'home'}
        onComplete={() => setIntroAnimating(false)}
      />
      <Navbar />

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${route.page}-${'id' in route ? route.id : 'mode' in route ? route.mode : ''}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            {renderPage()}
          </motion.div>
        </AnimatePresence>
      </main>

      <Footer />

      {/* Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 18, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, scale: 0.94 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-medium shadow-lg backdrop-blur-md ${
                toast.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : toast.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <span>{toast.text}</span>
              <motion.button
                type="button"
                whileTap={{ scale: 0.85 }}
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700 shrink-0"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected application error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
            <h1 className="font-display text-xl font-bold text-slate-900">Something went wrong</h1>
            <p className="text-xs text-slate-600">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppErrorBoundary>
        <AuthProvider>
          <MarketplaceShell />
        </AuthProvider>
      </AppErrorBoundary>
    </MotionConfig>
  );
}
