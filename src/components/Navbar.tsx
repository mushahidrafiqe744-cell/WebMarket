import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserAvatar } from './UserAvatar';

export const Navbar: React.FC = () => {
  const { user, siteInfo, route, navigate, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const brandName = siteInfo?.settings.marketplace_name || 'WebMarket';

  const handleNav = (next: Parameters<typeof navigate>[0]) => {
    setMobileOpen(false);
    navigate(next);
  };

  const navButtonClass = (active: boolean) =>
    `relative whitespace-nowrap shrink-0 text-sm font-medium transition-colors pb-1 ${
      active ? 'text-emerald-700' : 'text-slate-600 hover:text-slate-900'
    }`;

  const homeActive = route.page === 'home';
  const exploreActive = route.page === 'explore' || route.page === 'details';
  const sellActive = route.page === 'seller' && user?.role !== 'seller' && user?.role !== 'admin';
  const portalActive =
    Boolean(user) && (route.page === 'buyer' || route.page === 'seller' || route.page === 'admin');

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand wordmark */}
        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => handleNav({ page: 'home' })}
          className="font-display text-xl font-bold tracking-tight text-emerald-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded"
        >
          {brandName}
        </motion.button>

        {/* Zone 2: Concise single-line navigation links with sliding active indicator */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          <button
            type="button"
            onClick={() => handleNav({ page: 'home' })}
            className={navButtonClass(homeActive)}
          >
            Home
            {homeActive && (
              <motion.span
                layoutId="navbar-active-underline"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute left-0 right-0 -bottom-0.5 h-0.5 bg-emerald-600 rounded-full"
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => handleNav({ page: 'explore' })}
            className={navButtonClass(exploreActive)}
          >
            Explore
            {exploreActive && (
              <motion.span
                layoutId="navbar-active-underline"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute left-0 right-0 -bottom-0.5 h-0.5 bg-emerald-600 rounded-full"
              />
            )}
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
            className={navButtonClass(sellActive)}
          >
            Sell Website
            {sellActive && (
              <motion.span
                layoutId="navbar-active-underline"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute left-0 right-0 -bottom-0.5 h-0.5 bg-emerald-600 rounded-full"
              />
            )}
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
              className={navButtonClass(portalActive)}
            >
              {user.role === 'admin'
                ? 'Admin Panel'
                : user.role === 'seller'
                  ? 'Seller Studio'
                  : 'Buyer Portal'}
              {portalActive && (
                <motion.span
                  layoutId="navbar-active-underline"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute left-0 right-0 -bottom-0.5 h-0.5 bg-emerald-600 rounded-full"
                />
              )}
            </button>
          )}
        </nav>

        {/* Zone 3: User avatar & primary action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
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
                className="inline-flex items-center gap-2 pr-1 py-1 rounded-full hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                title={user.email}
              >
                <UserAvatar src={user.avatar_url} name={user.full_name} size="sm" />
                <span className="text-xs font-semibold text-slate-800 max-w-[130px] truncate">
                  {user.full_name}
                </span>
              </button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={logout}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out
              </motion.button>
            </>
          ) : (
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => handleNav({ page: 'auth', mode: 'login' })}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 shadow-xs"
            >
              Sign In
            </motion.button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2.5 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-700 hover:text-slate-900 rounded-lg border border-slate-200"
          aria-label="Toggle navigation menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </motion.button>
      </div>

      {/* Animated Mobile Drawer */}
      <AnimatePresence initial={false}>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="md:hidden overflow-hidden border-t border-slate-200 bg-white"
          >
            <div className="px-4 py-4 space-y-2">
              <button
                type="button"
                onClick={() => handleNav({ page: 'home' })}
                className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg transition-colors"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => handleNav({ page: 'explore' })}
                className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg transition-colors"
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
                className="block w-full text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 rounded-lg transition-colors"
              >
                Sell Website
              </button>
              {user ? (
                <>
                  <div className="flex items-center gap-3 px-3 py-2.5 mb-1 border-b border-slate-100">
                    <UserAvatar src={user.avatar_url} name={user.full_name} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {user.full_name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{user.email}</div>
                    </div>
                  </div>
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
                    className="block w-full text-left px-3 py-2.5 text-sm font-medium text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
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
                    className="block w-full text-left px-3 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleNav({ page: 'auth', mode: 'login' })}
                  className="block w-full text-center px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 rounded-lg"
                >
                  Sign In
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

