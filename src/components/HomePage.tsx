import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Search, ShieldCheck, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import { WebsiteListing } from '../types';
import { AnimatedCounter, EASE_OUT_EXPO } from './MotionPrimitives';
import { WebsiteCard } from './WebsiteCard';

interface HomePageProps {
  introDelay?: number;
}

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Select & Inspect',
    desc: 'Review live previews, tech stack specs, and revenue metrics or message the seller directly.',
  },
  {
    num: '02',
    title: 'Place Order & Submit Proof',
    desc: 'Pay via Bank Transfer, JazzCash, or Easypaisa and upload your transaction receipt.',
  },
  {
    num: '03',
    title: 'Admin Payment Verification',
    desc: 'Our verification desk confirms receipt of funds before authorizing asset release.',
  },
  {
    num: '04',
    title: 'Seller Asset Delivery',
    desc: 'Access repository archives, deployment guides, and transfer credentials in your dashboard.',
  },
];

export const HomePage: React.FC<HomePageProps> = ({ introDelay = 0 }) => {
  const { siteInfo, navigate, user, supabaseLive } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [listings, setListings] = useState<WebsiteListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'trending' | 'recent'>('trending');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    marketplace
      .listWebsites({ sort: 'newest' })
      .then((websites) => {
        if (!cancelled) setListings(websites);
      })
      .catch((err) => console.error('Failed to load listings:', err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [supabaseLive]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({
      page: 'explore',
      query: searchQuery.trim() || undefined,
      category: selectedCategory !== 'all' ? selectedCategory : undefined,
    });
  };

  const featuredWebsites = listings.filter((w) => w.is_featured).slice(0, 3);
  const trendingWebsites = listings.filter((w) => w.is_trending).slice(0, 3);
  const recentWebsites = listings.slice(0, 3);
  const displayTabWebsites = activeTab === 'trending' ? trendingWebsites : recentWebsites;

  const categories = siteInfo?.categories || [];
  const metrics = siteInfo?.metrics || {
    active_listings: listings.length,
    categories_count: categories.length,
    verified_sellers: 2,
    completed_transfers: 42,
  };
  const testimonials = siteInfo?.testimonials || [];

  return (
    <div className="space-y-20 pb-20">
      {/* 1. Split-Column Hero + Integrated Search */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-b from-emerald-50/70 via-white to-white">
        <motion.div
          aria-hidden="true"
          animate={{ scale: [1, 1.08, 1], opacity: [0.35, 0.55, 0.35] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-emerald-200/40 blur-3xl"
        />
        <div className="relative max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 lg:pt-16 lg:pb-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Hero Left */}
            <div className="lg:col-span-7 flex flex-col justify-center">
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: introDelay + 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="text-xs font-semibold text-emerald-700 tracking-wide mb-4"
              >
                Escrow-Protected Digital Asset Exchange
              </motion.p>
              <motion.h1
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: introDelay + 0.12, ease: [0.16, 1, 0.3, 1] }}
                className="font-display font-bold text-slate-900 tracking-tight leading-[1.08] mb-5 max-w-2xl"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                {siteInfo?.settings.hero_headline ||
                  'Acquire production-ready websites and profitable web apps.'}
              </motion.h1>
              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: introDelay + 0.19, ease: [0.16, 1, 0.3, 1] }}
                className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8"
              >
                {siteInfo?.settings.hero_subheadline ||
                  'Curated SaaS platforms, e-commerce storefronts, and bespoke digital businesses vetted for clean code and verified transfer.'}
              </motion.p>

              {/* Hero Search Form */}
              <motion.form
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: introDelay + 0.26, ease: [0.16, 1, 0.3, 1] }}
                onSubmit={handleHeroSearch}
                className="bg-white border border-slate-300 rounded-xl p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 max-w-2xl shadow-sm"
              >
                <div className="flex items-center gap-2.5 flex-1 px-3 py-2">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search SaaS, React, e-commerce, fintech..."
                    aria-label="Search websites"
                    className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  aria-label="Filter by category"
                  className="bg-slate-50 text-slate-700 text-sm px-3 py-2.5 rounded-lg border border-slate-200 focus:outline-none focus:border-emerald-600"
                >
                  <option value="all">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <motion.button
                  type="submit"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Search Listings
                </motion.button>
              </motion.form>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: introDelay + 0.34, ease: EASE_OUT_EXPO }}
                className="mt-6 flex flex-wrap items-center gap-6 text-sm text-slate-600"
              >
                <button
                  type="button"
                  onClick={() => navigate({ page: 'explore' })}
                  className="group inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 font-semibold transition-colors"
                >
                  Explore all {metrics.active_listings} live listings
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      user?.role === 'seller' || user?.role === 'admin'
                        ? { page: 'seller' }
                        : { page: 'auth', mode: 'register' }
                    )
                  }
                  className="text-slate-700 hover:text-emerald-700 font-medium transition-colors"
                >
                  List your website for sale
                </button>
              </motion.div>
            </div>

            {/* Hero Right Visual */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.65, delay: introDelay + 0.16, ease: EASE_OUT_EXPO }}
              className="lg:col-span-5 flex"
            >
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                whileHover={{ scale: 1.015 }}
                className="w-full rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm min-h-[260px]"
              >
                <img
                  src="/src/assets/images/hero_marketplace_showcase_1796728114754.jpg"
                  alt="WebMarket flagship SaaS and e-commerce showcase"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </motion.div>
            </motion.div>
          </div>

          {/* 4-Column Marketplace Metrics Strip with Animated Counters */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: introDelay + 0.4, ease: EASE_OUT_EXPO }}
            className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 pt-8"
          >
            <div>
              <div className="font-mono-num text-2xl font-semibold text-slate-900">
                <AnimatedCounter value={metrics.active_listings} delay={introDelay + 0.35} />
              </div>
              <div className="text-xs text-slate-500 mt-1">Verified Active Listings</div>
            </div>
            <div>
              <div className="font-mono-num text-2xl font-semibold text-slate-900">
                <AnimatedCounter value={metrics.categories_count} delay={introDelay + 0.42} />
              </div>
              <div className="text-xs text-slate-500 mt-1">Marketplace Categories</div>
            </div>
            <div>
              <div className="font-mono-num text-2xl font-semibold text-slate-900">
                <AnimatedCounter value={metrics.verified_sellers} delay={introDelay + 0.49} />
              </div>
              <div className="text-xs text-slate-500 mt-1">Approved Product Studios</div>
            </div>
            <div>
              <div className="font-mono-num text-2xl font-semibold text-emerald-700">
                <AnimatedCounter
                  value={metrics.completed_transfers}
                  suffix="+"
                  delay={introDelay + 0.56}
                />
              </div>
              <div className="text-xs text-slate-500 mt-1">Escrow-Verified Transfers</div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 2. Featured Websites */}
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8"
        >
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Featured Websites
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Hand-reviewed SaaS products, storefronts, and portals vetted for clean engineering.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'explore' })}
            className="group inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
          >
            Browse full catalog
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
          </button>
        </motion.div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 rounded-xl bg-white border border-slate-200 animate-pulse"
              />
            ))}
          </div>
        ) : featuredWebsites.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredWebsites.map((item, idx) => (
              <WebsiteCard key={item.id} listing={item} index={idx} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {listings.slice(0, 3).map((item, idx) => (
              <WebsiteCard key={item.id} listing={item} index={idx} />
            ))}
          </div>
        )}
      </section>

      {/* 3. Trending & Recently Added (Segmented Control) + Categories */}
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        <div>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8"
          >
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Market Activity
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                High-demand acquisitions and newly approved submissions.
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-white border border-slate-200 rounded-lg self-start">
              {[
                { id: 'trending' as const, label: 'Trending Websites' },
                { id: 'recent' as const, label: 'Recently Added' },
              ].map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      selected ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {selected && (
                      <motion.span
                        layoutId="market-activity-tab"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 bg-emerald-600 rounded-md"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </motion.div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {displayTabWebsites.map((item, idx) => (
                <WebsiteCard key={item.id} listing={item} index={idx} />
              ))}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Category Directory */}
        <div className="pt-8 border-t border-slate-200">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
            className="mb-8"
          >
            <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Browse by Category
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Select a vertical to filter approved websites and turnkey codebases.
            </p>
          </motion.div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {categories.map((cat, idx) => (
              <motion.button
                key={cat.id}
                type="button"
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.12 }}
                transition={{ duration: 0.4, delay: idx * 0.06, ease: EASE_OUT_EXPO }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => navigate({ page: 'explore', category: cat.id })}
                className="group text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-emerald-500 hover:bg-emerald-50/40 hover:shadow-sm transition-colors flex flex-col justify-between"
              >
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 mb-1.5 group-hover:text-emerald-800 transition-colors">
                    {cat.name}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {cat.description}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  Explore
                  <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                </span>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. How It Works + Sell Your Website + Verified Reviews */}
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
          className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start bg-white border border-slate-200 rounded-2xl p-8 lg:p-10"
        >
          <div className="lg:col-span-7 space-y-6">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                How WebMarket Transfers Work
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Every transaction follows an admin-verified escrow workflow before code delivery.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
              {WORKFLOW_STEPS.map((step, idx) => (
                <motion.div
                  key={step.num}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: idx * 0.08, ease: EASE_OUT_EXPO }}
                  whileHover={{ x: 2 }}
                  className="space-y-1.5 p-3 -m-3 rounded-xl hover:bg-slate-50/80 transition-colors"
                >
                  <div className="font-display text-base font-semibold text-slate-900">
                    <span className="font-mono-num text-emerald-700 mr-1.5">{step.num}.</span>
                    {step.title}
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Sell Your Website CTA Column */}
          <motion.div
            initial={{ opacity: 0, x: 18 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.55, delay: 0.1, ease: EASE_OUT_EXPO }}
            className="lg:col-span-5 bg-emerald-950 text-white border border-emerald-900 rounded-xl p-7 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                For Builders &amp; Studios
              </div>
              <h3 className="font-display text-2xl font-bold text-white leading-snug">
                Sell your website or SaaS to qualified buyers.
              </h3>
              <p className="text-sm text-emerald-100/90 leading-relaxed">
                Submit your codebase, screenshots, and live demo URL. Listings go live on the
                marketplace once approved by our review team, with a transparent{' '}
                <span className="font-mono-num text-white font-semibold">
                  {siteInfo?.settings.commission_rate ?? 8}%
                </span>{' '}
                platform fee.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() =>
                  navigate(
                    user?.role === 'seller' || user?.role === 'admin'
                      ? { page: 'seller' }
                      : { page: 'auth', mode: 'register' }
                  )
                }
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {user?.role === 'seller' ? 'Open Seller Studio' : 'Register as Seller'}
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => navigate({ page: 'explore' })}
                className="px-5 py-2.5 bg-transparent border border-emerald-700 hover:border-emerald-500 text-emerald-100 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                View Market Benchmarks
              </motion.button>
            </div>
          </motion.div>
        </motion.div>

        {/* Customer Testimonials */}
        {testimonials.length > 0 && (
          <div>
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
              className="mb-8"
            >
              <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                Buyer &amp; Studio Reviews
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Verified feedback from recent website acquisitions on{' '}
                {siteInfo?.settings.marketplace_name || 'WebMarket'}.
              </p>
            </motion.div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.slice(0, 3).map((review, idx) => (
                <motion.div
                  key={review.id}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.45, delay: idx * 0.08, ease: EASE_OUT_EXPO }}
                  whileHover={{ y: -3 }}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4 hover:border-emerald-300 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-1 text-emerald-600">
                      {Array.from({ length: review.rating }).map((_, starIdx) => (
                        <Star key={starIdx} className="w-4 h-4 fill-current" />
                      ))}
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">"{review.comment}"</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-sm font-semibold text-slate-900">{review.author_name}</div>
                    <div className="text-xs text-slate-500">{review.author_role}</div>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
