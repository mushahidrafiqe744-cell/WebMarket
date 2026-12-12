import React from 'react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import { EASE_OUT_EXPO } from './MotionPrimitives';

export const Footer: React.FC = () => {
  const { siteInfo, navigate, user, token, updateUser, notify } = useAuth();
  const brandName = siteInfo?.settings.marketplace_name || 'WebMarket';
  const supportEmail = siteInfo?.settings.support_email || 'desk@webmarket.io';
  const categories = siteInfo?.categories || [];

  const handleAdminConsoleClick = async () => {
    if (user?.role === 'admin') {
      navigate({ page: 'admin' });
      return;
    }
    if (user && token) {
      try {
        const claimed = await marketplace.claimAdminFromSession(token, user.full_name);
        if (claimed.role === 'admin') {
          updateUser(claimed);
          notify('success', 'Admin access confirmed.');
          navigate({ page: 'admin' });
          return;
        }
      } catch {
        // Fall through to auth page
      }
    }
    navigate({ page: 'auth', mode: 'admin' });
  };

  return (
    <footer className="border-t border-slate-200 bg-white text-slate-600">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
        className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-14"
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="space-y-3">
            <div className="font-display text-lg font-bold text-emerald-700">{brandName}</div>
            <p className="text-sm leading-relaxed text-slate-600">
              Curated marketplace for acquiring and selling verified SaaS platforms, e-commerce
              storefronts, and production websites.
            </p>
            <p className="text-xs text-slate-500">{supportEmail}</p>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-900 tracking-wide mb-4">
              Marketplace
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'explore' })}
                  className="hover:text-emerald-700 transition-colors"
                >
                  Browse All Websites
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      user?.role === 'seller' || user?.role === 'admin'
                        ? { page: 'seller' }
                        : { page: 'auth', mode: 'register' }
                    )
                  }
                  className="hover:text-emerald-700 transition-colors"
                >
                  Submit a Listing
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'auth', mode: 'login' })}
                  className="hover:text-emerald-700 transition-colors"
                >
                  Buyer &amp; Seller Sign In
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-900 tracking-wide mb-4">
              Categories
            </h4>
            <ul className="space-y-2.5 text-sm">
              {categories.slice(0, 5).map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'explore', category: cat.id })}
                    className="hover:text-emerald-700 transition-colors"
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-900 tracking-wide mb-4">
              Verification &amp; Trust
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>Manual Bank, JazzCash &amp; Easypaisa verification</li>
              <li>Admin-reviewed website listings</li>
              <li>Protected code &amp; domain transfer workflow</li>
              {user?.role === 'admin' && (
                <li>
                  <button
                    type="button"
                    onClick={handleAdminConsoleClick}
                    className="text-emerald-700 font-medium hover:text-emerald-800 transition-colors"
                  >
                    Admin Console
                  </button>
                </li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <span>
            &copy; {new Date().getFullYear()} {brandName}. All rights reserved.
          </span>
          <span>Escrow-verified digital asset marketplace</span>
        </div>
      </motion.div>
    </footer>
  );
};
