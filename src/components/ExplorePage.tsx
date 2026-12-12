import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import { WebsiteListing } from '../types';
import { EASE_OUT_EXPO } from './MotionPrimitives';
import { WebsiteCard } from './WebsiteCard';

interface ExplorePageProps {
  initialQuery?: string;
  initialCategory?: string;
}

const TECH_OPTIONS = [
  'All Technologies',
  'React',
  'TypeScript',
  'Next.js',
  'Node.js',
  'Express',
  'PostgreSQL',
  'Supabase',
  'Tailwind CSS',
  'Vite',
];

const PRICE_RANGES = [
  { value: 'all', label: 'Any Price', min: 0, max: 0 },
  { value: 'under1000', label: 'Under $1,000', min: 0, max: 1000 },
  { value: '1000to2500', label: '$1,000 – $2,500', min: 1000, max: 2500 },
  { value: 'over2500', label: '$2,500+', min: 2500, max: 0 },
];

export const ExplorePage: React.FC<ExplorePageProps> = ({ initialQuery = '', initialCategory = 'all' }) => {
  const { siteInfo, supabaseLive } = useAuth();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory || 'all');
  const [tech, setTech] = useState('All Technologies');
  const [priceRange, setPriceRange] = useState('all');
  const [sort, setSort] = useState('newest');
  const [websites, setWebsites] = useState<WebsiteListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resetSpin, setResetSpin] = useState(0);

  useEffect(() => {
    setQuery(initialQuery);
    setCategory(initialCategory || 'all');
  }, [initialQuery, initialCategory]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    const range = PRICE_RANGES.find((r) => r.value === priceRange) || PRICE_RANGES[0];

    marketplace
      .listWebsites({
        q: query,
        category,
        tech,
        minPrice: range.min,
        maxPrice: range.max,
        sort,
      })
      .then((list) => {
        if (!cancelled) setWebsites(list);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || 'Failed to load marketplace listings.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [query, category, tech, priceRange, sort, supabaseLive]);

  const categories = useMemo(() => siteInfo?.categories || [], [siteInfo]);

  const resetFilters = () => {
    setResetSpin((s) => s + 1);
    setQuery('');
    setCategory('all');
    setTech('All Technologies');
    setPriceRange('all');
    setSort('newest');
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
        className="flex flex-col md:flex-row md:items-end justify-between gap-4"
      >
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
            Explore Approved Websites
          </h1>
          <p className="text-sm text-slate-600 mt-1.5">
            Search verified ready-made websites, SaaS platforms, e-commerce stores, and templates.
          </p>
        </div>
        <div className="font-mono-num text-sm text-slate-500">
          {loading ? 'Loading...' : `${websites.length} listing${websites.length === 1 ? '' : 's'} found`}
        </div>
      </motion.div>

      {/* Filter Toolbar */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.06, ease: EASE_OUT_EXPO }}
        className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="md:col-span-5 relative flex items-center">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title, stack, or keyword..."
              aria-label="Search approved websites"
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
            />
          </div>

          {/* Technology Filter */}
          <div className="md:col-span-2">
            <select
              value={tech}
              onChange={(e) => setTech(e.target.value)}
              aria-label="Filter by technology"
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              {TECH_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Price Range Filter */}
          <div className="md:col-span-2">
            <select
              value={priceRange}
              onChange={(e) => setPriceRange(e.target.value)}
              aria-label="Filter by price range"
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              {PRICE_RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {/* Sort */}
          <div className="md:col-span-3 flex items-center gap-2">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort listings"
              className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              <option value="newest">Sort: Newest First</option>
              <option value="oldest">Sort: Oldest First</option>
              <option value="price_asc">Sort: Lowest Price</option>
              <option value="price_desc">Sort: Highest Price</option>
            </select>
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={resetFilters}
              title="Reset filters"
              aria-label="Reset filters"
              className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-600 hover:text-slate-900 hover:border-slate-300 shrink-0"
            >
              <motion.span
                animate={{ rotate: resetSpin * -360 }}
                transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
                className="inline-flex"
              >
                <RotateCcw className="w-4 h-4" />
              </motion.span>
            </motion.button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Category:
          </span>
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => setCategory('all')}
            className={`relative px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              category === 'all'
                ? 'text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800'
            }`}
          >
            {category === 'all' && (
              <motion.span
                layoutId="explore-category-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 bg-emerald-600 rounded-md"
              />
            )}
            <span className="relative z-10">All</span>
          </motion.button>
          {categories.map((cat) => {
            const selected = category === cat.id || category === cat.slug;
            return (
              <motion.button
                key={cat.id}
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setCategory(cat.id)}
                className={`relative px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="explore-category-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 bg-emerald-600 rounded-md"
                  />
                )}
                <span className="relative z-10">{cat.name}</span>
              </motion.button>
            );
          })}
        </div>
      </motion.div>

      {/* Results */}
      {error && (
        <div className="p-5 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-80 rounded-xl bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      ) : websites.length === 0 ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
          className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-4"
        >
          <h3 className="font-display text-xl font-semibold text-slate-900">
            No websites match these filters
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Try clearing your search keyword, selecting another category, or expanding your price
            budget.
          </p>
          <motion.button
            type="button"
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={resetFilters}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors"
          >
            Reset All Filters
          </motion.button>
        </motion.div>
      ) : (
        <motion.div layout className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <AnimatePresence mode="popLayout">
            {websites.map((item, idx) => (
              <WebsiteCard key={item.id} listing={item} index={idx} />
            ))}
          </AnimatePresence>
        </motion.div>
      )}
    </div>
  );
};
