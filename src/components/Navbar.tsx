import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Navbar: React.FC = () => {
  const { user, siteInfo, route, navigate, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName = siteInfo?.settings.marketplace_name || 'WebMarket';

  const handleNav = (next: Parameters<typeof navigate>[0]) => {
    setMobileOpen(false);
    navigate(next);
  };

  const navLinkClass = (active: boolean) =>
    `whitespace-nowrap shrink-0 text-sm font-medium transition-colors pb-0.5 border-b-2 ${
      active
        ? 'text-emerald-700 border-emerald-600'
        : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand wordmark */}
        <button
          type="button"
          onClick={() => handleNav({ page: 'home' })}
          className="font-display text-xl font-bold tracking-tight text-emerald-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
        >
          {brandName}
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          <button
            type="button"
            onClick={() => handleNav({ page: 'home' })}
            className={navLinkClass(route.page === 'home')}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleNav({ page: 'explore' })}
            className={navLinkClass(route.page === 'explore' || route.page === 'details')}
          >
            Explore
          </button>
          <button
            type="button"
            onClick={() =>
              handleNav(
                user?.role === 'seller' || user?.role === 'admin'
                  ? { page: 'seller' }
                  : { page: 'auth', mode: 'register' }
              )
            }
            className={navLinkClass(route.page === 'seller' && user?.role !== 'seller')}
          >
            Sell Website
          </button>
          {user && (
            <button
              type="button"
              onClick={() =>
                handleNav({
                  page:
                    user.role === 'admin'
                      ? 'admin'
                      : user.role === 'seller'
                        ? 'seller'
                        : 'buyer',
                })
              }
              className={navLinkClass(
                route.page === 'buyer' || route.page === 'seller' || route.page === 'admin'
              )}
            >
              {user.role === 'admin'
                ? 'Admin Panel'
                : user.role === 'seller'
                  ? 'Seller Studio'
                  : 'Buyer Portal'}
            </button>
          )}
          {!user && (
            <button
              type="button"
              onClick={() => handleNav({ page: 'auth', mode: 'admin' })}
              className={navLinkClass(route.page === 'auth' && route.mode === 'admin')}
            >
              Admin
            </button>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNav({ page: 'auth', mode: 'login' })}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
          <button
            type="button"
            onClick={() => handleNav({ page: 'home' })}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg"
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => handleNav({ page: 'explore' })}
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg"
          >
            Explore Websites
          </button>
          <button
            type="button"
            onClick={() =>
              handleNav(
                user?.role === 'seller' || user?.role === 'admin'
                  ? { page: 'seller' }
                  : { page: 'auth', mode: 'register' }
              )
            }
            className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg"
          >
            Sell Website
          </button>
          {user ? (
            <>
              <button
                type="button"
                onClick={() =>
                  handleNav({
                    page:
                      user.role === 'admin'
                        ? 'admin'
                        : user.role === 'seller'
                          ? 'seller'
                          : 'buyer',
                  })
                }
                className="block w-full text-left px-3 py-2.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 rounded-lg"
              >
                {user.role === 'admin'
                  ? 'Admin Panel'
                  : user.role === 'seller'
                    ? 'Seller Studio'
                    : 'Buyer Portal'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                }}
                className="block w-full text-left px-3 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 rounded-lg"
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleNav({ page: 'auth', mode: 'admin' })}
                className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 rounded-lg"
              >
                Admin Access
              </button>
              <button
                type="button"
                onClick={() => handleNav({ page: 'auth', mode: 'login' })}
                className="block w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-lg"
              >
                Sign In
              </button>
            </>
          )}
        </div>
      )}
    </header>
  );
};
