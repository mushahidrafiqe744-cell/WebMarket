import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, Globe, Heart } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { WebsiteListing } from '../types';
import { EASE_OUT_EXPO } from './MotionPrimitives';

interface WebsiteCardProps {
  listing: WebsiteListing;
  index?: number;
}

export const WebsiteCard: React.FC<WebsiteCardProps> = ({ listing, index = 0 }) => {
  const { navigate, favoriteIds, toggleFavorite } = useAuth();
  const [imgError, setImgError] = useState(false);
  const isFav = favoriteIds.includes(listing.id);

  const primaryTech = listing.tech_stack.slice(0, 2).join(' · ');

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{
        duration: 0.45,
        delay: Math.min((index % 3) * 0.08, 0.24),
        ease: EASE_OUT_EXPO,
      }}
      whileHover={{ y: -4 }}
      className="group bg-white border border-slate-200 rounded-xl overflow-hidden transition-colors duration-200 hover:border-emerald-500/70 hover:shadow-md flex flex-col"
    >
      {/* 4:3 Studio Preview Image */}
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        {!imgError && listing.thumbnail_url ? (
          <img
            src={listing.thumbnail_url}
            alt={listing.title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-slate-100 p-6 text-center">
            <Globe className="w-8 h-8 text-emerald-600 mb-2 transition-transform duration-300 group-hover:scale-110" />
            <span className="text-sm font-medium text-slate-800 line-clamp-2">{listing.title}</span>
          </div>
        )}
        <motion.button
          type="button"
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.85 }}
          onClick={(e) => {
            e.stopPropagation();
            toggleFavorite(listing.id);
          }}
          aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
          className={`absolute top-3 right-3 w-10 h-10 rounded-lg flex items-center justify-center backdrop-blur-md border transition-colors ${
            isFav
              ? 'bg-emerald-600 border-emerald-500 text-white'
              : 'bg-white/90 border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300'
          }`}
        >
          <motion.span
            animate={{ scale: isFav ? [1, 1.32, 1] : 1 }}
            transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            className="inline-flex"
          >
            <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
          </motion.span>
        </motion.button>
      </div>

      {/* Card Body - Zero-pill clean metadata */}
      <div
        onClick={() => navigate({ page: 'details', id: listing.id })}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate({ page: 'details', id: listing.id });
          }
        }}
        className="p-5 flex-1 flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
      >
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-2 truncate">
            <span className="text-emerald-700 font-semibold">{listing.category_name}</span>
            {primaryTech && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{primaryTech}</span>
              </>
            )}
          </div>

          <h3 className="font-display text-lg font-semibold text-slate-900 group-hover:text-emerald-700 transition-colors line-clamp-1 mb-1.5">
            {listing.title}
          </h3>

          <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">{listing.tagline}</p>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
          <div>
            <div className="font-mono-num text-lg font-semibold text-slate-900">
              ${listing.price.toLocaleString()}
            </div>
            <div className="text-xs text-slate-500 truncate max-w-[160px]">
              {listing.seller?.company || listing.seller?.full_name || 'Verified Seller'}
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 group-hover:text-emerald-800 whitespace-nowrap shrink-0">
            View Listing
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </span>
        </div>
      </div>
    </motion.article>
  );
};

