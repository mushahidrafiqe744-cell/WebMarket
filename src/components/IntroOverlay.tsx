import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

interface IntroOverlayProps {
  enabled: boolean;
  onComplete?: () => void;
}

export const IntroOverlay: React.FC<IntroOverlayProps> = ({ enabled, onComplete }) => {
  const prefersReducedMotion = useReducedMotion();
  const [visible, setVisible] = useState<boolean>(enabled && !prefersReducedMotion);

  useEffect(() => {
    if (!enabled || prefersReducedMotion) {
      setVisible(false);
      onComplete?.();
      return;
    }

    const timer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 950);

    return () => window.clearTimeout(timer);
  }, [enabled, prefersReducedMotion, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="webmarket-intro"
          initial={{ opacity: 1, y: 0 }}
          exit={{
            y: '-100%',
            opacity: 0.98,
            transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white border-b border-slate-200 pointer-events-none select-none"
          aria-hidden="true"
        >
          <div className="flex flex-col items-center gap-4 px-6">
            <motion.div
              initial={{ scale: 0.82, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center gap-3.5"
            >
              <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center shadow-sm">
                <svg
                  viewBox="0 0 64 64"
                  className="w-7 h-7 text-white"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M14 20L22.5 44L32 24.5L41.5 44L50 20"
                    stroke="currentColor"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <motion.span
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.45, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900"
              >
                Web<span className="text-emerald-600">Market</span>
              </motion.span>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="text-xs font-medium tracking-wide text-slate-500"
            >
              Escrow-Verified Digital Asset Marketplace
            </motion.div>

            <div className="w-40 h-0.5 bg-slate-100 rounded-full overflow-hidden mt-1">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.85, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'left center' }}
                className="w-full h-full bg-emerald-600"
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
