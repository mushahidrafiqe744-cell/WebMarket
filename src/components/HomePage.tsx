import React, { useEffect, useState } from 'react';
import { ArrowRight, Search, ShieldCheck, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import { WebsiteListing } from '../types';
import { WebsiteCard } from './WebsiteCard';

export const HomePage: React.FC = () => {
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
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-14 lg:pt-16 lg:pb-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Hero Left */}
            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-xs font-semibold text-emerald-700 tracking-wide mb-4">
                Escrow-Protected Digital Asset Exchange
              </p>
              <h1
                className="font-display font-bold text-slate-900 tracking-tight leading-[1.08] mb-5 max-w-2xl"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                {siteInfo?.settings.hero_headline ||
                  'Acquire production-ready websites and profitable web apps.'}
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                {siteInfo?.settings.hero_subheadline ||
                  'Curated SaaS platforms, e-commerce storefronts, and bespoke digital businesses vetted for clean code and verified transfer.'}
              </p>

              {/* Hero Search Form */}
              <form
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
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Search Listings
                </button>
              </form>

              <div className="mt-6 flex flex-wrap items-center gap-6 text-sm text-slate-600">
                <button
                  type="button"
                  onClick={() => navigate({ page: 'explore' })}
                  className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 font-semibold transition-colors"
                >
                  Explore all {metrics.active_listings} live listings
                  <ArrowRight className="w-4 h-4" />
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
              </div>
            </div>

            {/* Hero Right Visual */}
            <div className="lg:col-span-5 flex">
              <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-white shadow-sm min-h-[260px]">
                <img
                  src="/src/assets/images/hero_marketplace_showcase_1796728114754.jpg"
                  alt="WebMarket flagship SaaS and e-commerce showcase"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 4-Column Marketplace Metrics Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 pt-8">
            <div>
              <div className="font-mono-num text-2xl font-semibold text-slate-900">
                {metrics.active_listings}
              </div>
              <div className="text-xs text-slate-500 mt-1">Verified Active Listings</div>
            </div>
            <div>
              <div className="font-mono-num text-2xl font-semibold text-slate-900">
                {metrics.categories_count}
              </div>
              <div className="text-xs text-slate-500 mt-1">Marketplace Categories</div>
            </div>
            <div>
              <div className="font-mono-num text-2xl font-semibold text-slate-900">
                {metrics.verified_sellers}
              </div>
              <div className="text-xs text-slate-500 mt-1">Approved Product Studios</div>
            </div>
            <div>
              <div className="font-mono-num text-2xl font-semibold text-emerald-700">
                {metrics.completed_transfers}+
              </div>
              <div className="text-xs text-slate-500 mt-1">Escrow-Verified Transfers</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Featured Websites */}
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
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
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
          >
            Browse full catalog
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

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
            {featuredWebsites.map((item) => (
              <WebsiteCard key={item.id} listing={item} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {listings.slice(0, 3).map((item) => (
              <WebsiteCard key={item.id} listing={item} />
            ))}
          </div>
        )}
      </section>

      {/* 3. Trending & Recently Added (Segmented Control) + Categories */}
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Market Activity
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                High-demand acquisitions and newly approved submissions.
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-white border border-slate-200 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setActiveTab('trending')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'trending'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Trending Websites
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('recent')}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'recent'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Recently Added
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayTabWebsites.map((item) => (
              <WebsiteCard key={item.id} listing={item} />
            ))}
          </div>
        </div>

        {/* Category Directory */}
        <div className="pt-8 border-t border-slate-200">
          <div className="mb-8">
            <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Browse by Category
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Select a vertical to filter approved websites and turnkey codebases.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigate({ page: 'explore', category: cat.id })}
                className="text-left p-5 bg-white border border-slate-200 rounded-xl hover:border-emerald-500 hover:bg-emerald-50/40 transition-colors flex flex-col justify-between"
              >
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 mb-1.5">
                    {cat.name}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {cat.description}
                  </p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  Explore <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. How It Works + Sell Your Website + Verified Reviews */}
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start bg-white border border-slate-200 rounded-2xl p-8 lg:p-10">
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
              <div className="space-y-1.5">
                <div className="font-display text-base font-semibold text-slate-900">
                  01. Select &amp; Inspect
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Review live previews, tech stack specs, and revenue metrics or message the seller
                  directly.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-display text-base font-semibold text-slate-900">
                  02. Place Order &amp; Submit Proof
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Pay via Bank Transfer, JazzCash, or Easypaisa and upload your transaction receipt.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-display text-base font-semibold text-slate-900">
                  03. Admin Payment Verification
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Our verification desk confirms receipt of funds before authorizing asset release.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-display text-base font-semibold text-slate-900">
                  04. Seller Asset Delivery
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Access repository archives, deployment guides, and transfer credentials in your
                  dashboard.
                </p>
              </div>
            </div>
          </div>

          {/* Sell Your Website CTA Column */}
          <div className="lg:col-span-5 bg-emerald-950 text-white border border-emerald-900 rounded-xl p-7 flex flex-col justify-between space-y-6">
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
              <button
                type="button"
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
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'explore' })}
                className="px-5 py-2.5 bg-transparent border border-emerald-700 hover:border-emerald-500 text-emerald-100 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                View Market Benchmarks
              </button>
            </div>
          </div>
        </div>

        {/* Customer Testimonials */}
        {testimonials.length > 0 && (
          <div>
            <div className="mb-8">
              <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                Buyer &amp; Studio Reviews
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Verified feedback from recent website acquisitions on {siteInfo?.settings.marketplace_name || 'WebMarket'}.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {testimonials.slice(0, 3).map((review) => (
                <div
                  key={review.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-1 text-emerald-600">
                      {Array.from({ length: review.rating }).map((_, idx) => (
                        <Star key={idx} className="w-4 h-4 fill-current" />
                      ))}
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">"{review.comment}"</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-sm font-semibold text-slate-900">{review.author_name}</div>
                    <div className="text-xs text-slate-500">{review.author_role}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
