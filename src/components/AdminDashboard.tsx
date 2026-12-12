import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { marketplace } from '../lib/marketplace';
import { createClient } from '../lib/supabase/client';
import {
  Category,
  MessageRecord,
  OrderRecord,
  ReviewRecord,
  SiteSettings,
  UserProfile,
  UserRole,
  WebsiteListing,
} from '../types';
import { UserAvatar } from './UserAvatar';

interface AdminOverview {
  stats: {
    total_users: number;
    total_sellers: number;
    total_buyers: number;
    total_listings: number;
    pending_listings: number;
    approved_listings: number;
    total_orders: number;
    pending_payments: number;
    verified_volume: number;
  };
  users: UserProfile[];
  listings: WebsiteListing[];
  orders: OrderRecord[];
  categories: Category[];
  reviews: ReviewRecord[];
  messages: MessageRecord[];
  settings: SiteSettings;
}

export const AdminDashboard: React.FC = () => {
  const {
    user,
    token,
    authReady,
    supabaseLive,
    refreshSupabaseConnection,
    navigate,
    notify,
    refreshSiteInfo,
    updateUser,
  } = useAuth();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<
    'listings' | 'orders' | 'users' | 'categories' | 'reviews' | 'settings'
  >('listings');
  const [listingFilter, setListingFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>(
    'all'
  );
  const [userSearch, setUserSearch] = useState('');

  // Categories
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [editCategory, setEditCategory] = useState<Category | null>(null);

  // Edit Listing Modal
  const [editListing, setEditListing] = useState<WebsiteListing | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTagline, setEditTagline] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editStatus, setEditStatus] = useState<'pending' | 'approved' | 'rejected'>('approved');

  // Reply to customer message modal
  const [replyMsg, setReplyMsg] = useState<MessageRecord | null>(null);
  const [replyBody, setReplyBody] = useState('');

  const [settingsForm, setSettingsForm] = useState<SiteSettings | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [supabaseInfo, setSupabaseInfo] = useState<{
    status: {
      configured: boolean;
      reachable: boolean;
      tablesReady: boolean;
      hasServiceRole: boolean;
      projectHost: string;
      emailAutoconfirm?: boolean | null;
      buckets?: Record<'website-images' | 'user-avatars' | 'payment-proofs', boolean>;
      message: string;
    };
    schemaSql: string;
    storageMigrationSql?: string;
  } | null>(null);

  const [rejectTarget, setRejectTarget] = useState<{
    type: 'listing' | 'payment';
    id: string;
  } | null>(null);
  const [rejectNotes, setRejectNotes] = useState('');

  const loadSupabaseStatus = useCallback(async () => {
    if (!token || user?.role !== 'admin') return;
    try {
      const res = await apiRequest<NonNullable<typeof supabaseInfo>>('/api/admin/supabase-status', {
        token,
      });
      setSupabaseInfo(res);
    } catch {
      const live = await marketplace.isSupabaseLive(true);
      setSupabaseInfo({
        status: {
          configured: true,
          reachable: true,
          tablesReady: live,
          hasServiceRole: false,
          projectHost: 'Connected Supabase Project',
          message: live
            ? 'Connected to Supabase and marketplace schema is initialized.'
            : 'Schema migration pending.',
        },
        schemaSql: '',
      });
    }
  }, [token, user]);

  const loadAdmin = useCallback(async () => {
    if (!token || !user) return;
    let effectiveRole = user.role;

    if (effectiveRole !== 'admin') {
      try {
        const isAllowed = await marketplace.isAuthorizedAdminEmail(user.email);
        if (isAllowed) {
          const claimed = await marketplace.claimAdminFromSession(token, user.full_name);
          if (claimed.role === 'admin') {
            updateUser(claimed);
            effectiveRole = 'admin';
          }
        }
      } catch {
        // Not authorized
      }
    }

    if (effectiveRole !== 'admin') return;

    setLoading(true);
    try {
      const res = await marketplace.getAdminOverview(token);
      setData(res);
      setSettingsForm(res.settings);
      loadSupabaseStatus();
    } catch (err: any) {
      notify('error', err.message || 'Failed to load Admin Console.');
    } finally {
      setLoading(false);
    }
  }, [token, user, notify, loadSupabaseStatus, updateUser]);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  useEffect(() => {
    if (!supabaseLive || user?.role !== 'admin') return;
    const client = createClient();
    if (!client) return;
    const channel = client
      .channel('admin-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'websites' }, () => loadAdmin())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => loadAdmin())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => loadAdmin())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => loadAdmin())
      .subscribe();
    return () => {
      client.removeChannel(channel);
    };
  }, [supabaseLive, user, loadAdmin]);

  useEffect(() => {
    if (authReady && (!user || !token)) {
      navigate({ page: 'auth', mode: 'admin' });
    }
  }, [authReady, user, token, navigate]);

  if (!authReady) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!user || !token || user.role !== 'admin') {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 text-emerald-700 mx-auto" />
        <h2 className="font-display text-2xl font-bold text-slate-900">Authorized Admin Only</h2>
        <p className="text-sm text-slate-600">
          Please sign in through the protected Admin Access portal.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'auth', mode: 'admin' })}
          className="px-5 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg"
        >
          Admin Sign In
        </button>
      </div>
    );
  }

  const updateListing = async (id: string, patch: Record<string, unknown>) => {
    try {
      await marketplace.adminUpdateListing(id, token, patch);
      notify('success', 'Listing updated.');
      loadAdmin();
      refreshSiteInfo();
    } catch (err: any) {
      notify('error', err.message || 'Could not update listing.');
    }
  };

  const openEditListing = (item: WebsiteListing) => {
    setEditListing(item);
    setEditTitle(item.title);
    setEditTagline(item.tagline);
    setEditPrice(String(item.price));
    setEditCatId(item.category_id);
    setEditStatus(item.status);
  };

  const handleSaveEditedListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editListing) return;
    await updateListing(editListing.id, {
      title: editTitle,
      tagline: editTagline,
      price: Number(editPrice),
      category_id: editCatId,
      status: editStatus,
    });
    setEditListing(null);
  };

  const deleteListing = async (id: string) => {
    try {
      await marketplace.adminDeleteListing(id, token);
      notify('success', 'Listing removed.');
      loadAdmin();
      refreshSiteInfo();
    } catch (err: any) {
      notify('error', err.message || 'Failed to delete listing.');
    }
  };

  const verifyPayment = async (
    paymentId: string,
    action: 'verify' | 'reject',
    admin_notes = ''
  ) => {
    try {
      await marketplace.adminVerifyPayment(user.id, token, paymentId, action, admin_notes);
      notify(
        'success',
        action === 'verify'
          ? 'Payment verified. Seller can now deliver the website.'
          : 'Payment rejected and returned to buyer.'
      );
      loadAdmin();
    } catch (err: any) {
      notify('error', err.message || 'Payment action failed.');
    }
  };

  const updateUserAccount = async (id: string, patch: Record<string, unknown>) => {
    try {
      await marketplace.adminUpdateUser(id, token, patch);
      notify('success', 'User updated.');
      loadAdmin();
    } catch (err: any) {
      notify('error', err.message || 'User update failed.');
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editCategory) {
        await marketplace.adminUpdateCategory(editCategory.id, token, catName, catDesc);
        notify('success', 'Category updated.');
        setEditCategory(null);
      } else {
        await marketplace.adminCreateCategory(token, catName, catDesc);
        notify('success', 'Category added.');
      }
      setCatName('');
      setCatDesc('');
      loadAdmin();
      refreshSiteInfo();
    } catch (err: any) {
      notify('error', err.message || 'Could not save category.');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await marketplace.adminDeleteCategory(id, token);
      notify('success', 'Category removed.');
      loadAdmin();
      refreshSiteInfo();
    } catch (err: any) {
      notify('error', err.message || 'Could not delete category.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsForm) return;
    try {
      await marketplace.adminUpdateSettings(token, settingsForm);
      notify('success', 'Marketplace settings saved.');
      refreshSiteInfo();
      loadAdmin();
    } catch (err: any) {
      notify('error', err.message || 'Failed to save settings.');
    }
  };

  const handleReplyMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyMsg) return;
    try {
      await marketplace.sendMessage(user.id, token, {
        recipient_id: replyMsg.sender_id,
        website_id: replyMsg.website_id,
        order_id: replyMsg.order_id,
        subject: `Re: ${replyMsg.subject}`,
        body: replyBody,
      });
      notify('success', 'Reply sent.');
      setReplyMsg(null);
      setReplyBody('');
      loadAdmin();
    } catch (err: any) {
      notify('error', err.message || 'Could not send reply.');
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (rejectTarget.type === 'listing') {
      await updateListing(rejectTarget.id, { status: 'rejected', rejection_reason: rejectNotes });
    } else {
      await verifyPayment(rejectTarget.id, 'reject', rejectNotes);
    }
    setRejectTarget(null);
    setRejectNotes('');
  };

  const handleRecheckSchema = async () => {
    const ready = await refreshSupabaseConnection();
    await loadSupabaseStatus();
    if (ready) {
      notify('success', 'Supabase tables detected! Live Supabase mode active.');
      loadAdmin();
    } else {
      notify('info', 'Supabase tables not detected yet. Paste & run supabase/schema.sql in SQL Editor.');
    }
  };

  const handleSeedSupabase = async () => {
    setSeeding(true);
    try {
      const count = await marketplace.adminSeedSupabaseShowcase(user.id);
      notify('success', `Inserted ${count} curated website listings into Supabase.`);
      loadAdmin();
      refreshSiteInfo();
    } catch (err: any) {
      notify('error', err.message || 'Could not seed showcase listings.');
    } finally {
      setSeeding(false);
    }
  };

  const stats = data?.stats;
  const filteredListings = (data?.listings || []).filter((l) =>
    listingFilter === 'all' ? true : l.status === listingFilter
  );
  const filteredUsers = (data?.users || []).filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.trim().toLowerCase();
    return (
      u.full_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="border-b border-slate-200 pb-6 flex items-center gap-4">
        <UserAvatar src={user.avatar_url} name={user.full_name} size="lg" />
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 mb-1">
            <ShieldCheck className="w-4 h-4" />
            Protected Administrator Console
          </div>
          <h1 className="font-display text-3xl font-bold text-slate-900">WebMarket Operations</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Signed in as {user.full_name} ({user.email})
          </p>
        </div>
      </div>

      {/* Stats Grid */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Verified Volume</div>
            <div className="font-mono-num text-xl font-bold text-slate-900 mt-1">
              ${stats.verified_volume.toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Pending Listings</div>
            <div className="font-mono-num text-xl font-bold text-amber-600 mt-1">
              {stats.pending_listings}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Pending Payments</div>
            <div className="font-mono-num text-xl font-bold text-emerald-700 mt-1">
              {stats.pending_payments}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Total Users</div>
            <div className="font-mono-num text-xl font-bold text-slate-900 mt-1">
              {stats.total_users}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Total Orders</div>
            <div className="font-mono-num text-xl font-bold text-slate-900 mt-1">
              {stats.total_orders}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'listings', label: 'Listings Moderation' },
          { id: 'orders', label: 'Orders & Payments' },
          { id: 'users', label: 'Users' },
          { id: 'categories', label: 'Categories' },
          { id: 'reviews', label: 'Reviews & Messages' },
          { id: 'settings', label: 'Site Settings' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading || !data ? (
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <>
          {/* 1. Listings Moderation */}
          {tab === 'listings' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setListingFilter(f)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize ${
                        listingFilter === f
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                {supabaseLive && data.listings.length === 0 && (
                  <button
                    type="button"
                    onClick={handleSeedSupabase}
                    disabled={seeding}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {seeding ? 'Seeding...' : 'Seed Starter Showcase Listings'}
                  </button>
                )}
              </div>

              {filteredListings.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No listings match this filter.
                </div>
              ) : (
                filteredListings.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      <img
                        src={item.thumbnail_url}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-24 h-18 object-cover rounded-lg border border-slate-200 shrink-0"
                      />
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="text-emerald-700 font-semibold">{item.category_name}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.seller?.full_name}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold uppercase ${
                              item.status === 'approved'
                                ? 'text-emerald-700'
                                : item.status === 'rejected'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <div className="font-display text-lg font-semibold text-slate-900">
                          {item.title}
                        </div>
                        <div className="font-mono-num text-sm text-slate-700">
                          ${item.price.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => updateListing(item.id, { status: 'approved' })}
                          className="inline-flex items-center gap-1 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Approve
                        </button>
                      )}
                      {item.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget({ type: 'listing', id: item.id });
                            setRejectNotes('');
                          }}
                          className="px-3 py-2 bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold rounded-lg"
                        >
                          Reject
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditListing(item)}
                        className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:border-emerald-500"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => updateListing(item.id, { is_featured: !item.is_featured })}
                        className={`px-3 py-2 text-xs font-semibold rounded-lg border ${
                          item.is_featured
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {item.is_featured ? 'Featured' : 'Set Featured'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateListing(item.id, { is_trending: !item.is_trending })}
                        className={`px-3 py-2 text-xs font-semibold rounded-lg border ${
                          item.is_trending
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {item.is_trending ? 'Trending' : 'Set Trending'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteListing(item.id)}
                        className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg"
                        aria-label="Delete listing"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 2. Orders & Payments */}
          {tab === 'orders' && (
            <div className="space-y-4">
              {data.orders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No orders have been placed yet.
                </div>
              ) : (
                data.orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono-num text-slate-900 font-semibold">
                            {ord.order_number}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Buyer: {ord.buyer_name}</span>
                          <span aria-hidden="true">·</span>
                          <span>Seller: {ord.seller_name}</span>
                        </div>
                        <h3 className="font-display text-lg font-semibold text-slate-900 mt-0.5">
                          {ord.website_title}
                        </h3>
                        <div className="text-xs text-emerald-700 font-semibold mt-0.5">
                          Order Status: {ord.status}
                        </div>
                      </div>
                      <div className="font-mono-num text-xl font-bold text-slate-900">
                        ${ord.amount.toLocaleString()}
                      </div>
                    </div>

                    {ord.payment && (
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1 text-xs text-slate-700">
                          <div>
                            Method:{' '}
                            <strong className="text-slate-900 uppercase">
                              {ord.payment.method}
                            </strong>{' '}
                            · TID:{' '}
                            <strong className="font-mono-num text-emerald-700">
                              {ord.payment.transaction_ref}
                            </strong>
                          </div>
                          <div>Sender: {ord.payment.sender_account}</div>
                          <div>
                            Verification Status:{' '}
                            <span
                              className={
                                ord.payment.status === 'verified'
                                  ? 'text-emerald-700 font-semibold'
                                  : ord.payment.status === 'rejected'
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                              }
                            >
                              {ord.payment.status}
                            </span>
                          </div>
                          {ord.payment.proof_url && (
                            <a
                              href={ord.payment.proof_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-medium pt-1"
                            >
                              View Payment Proof Image
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>

                        {ord.payment.status === 'pending_verification' && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => verifyPayment(ord.payment!.id, 'verify')}
                              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                            >
                              Verify Payment
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget({ type: 'payment', id: ord.payment!.id });
                                setRejectNotes('');
                              }}
                              className="px-4 py-2 bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold rounded-lg"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* 3. Users Management */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="max-w-sm">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter users by name, email, or role..."
                  className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50">
                    <tr>
                      <th className="py-3.5 px-5">User</th>
                      <th className="py-3.5 px-5">Role</th>
                      <th className="py-3.5 px-5">Verified</th>
                      <th className="py-3.5 px-5">Status</th>
                      <th className="py-3.5 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/80">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <UserAvatar src={u.avatar_url} name={u.full_name} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 truncate">{u.full_name}</div>
                              <div className="text-xs text-slate-500 truncate">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-5">
                          {u.id === user.id ? (
                            <span className="capitalize font-semibold text-emerald-700">
                              {u.role}
                            </span>
                          ) : (
                            <select
                              value={u.role}
                              onChange={(e) =>
                                updateUserAccount(u.id, { role: e.target.value as UserRole })
                              }
                              aria-label={`Change role for ${u.full_name}`}
                              className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800 capitalize"
                            >
                              <option value="buyer">buyer</option>
                              <option value="seller">seller</option>
                              <option value="admin">admin</option>
                            </select>
                          )}
                        </td>
                        <td className="py-3.5 px-5">
                          <button
                            type="button"
                            onClick={() => updateUserAccount(u.id, { verified: !u.verified })}
                            className={`text-xs font-semibold ${
                              u.verified ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {u.verified ? 'Verified' : 'Unverified'}
                          </button>
                        </td>
                        <td className="py-3.5 px-5">
                          <span
                            className={`text-xs font-semibold ${
                              u.status === 'active' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right space-x-2">
                          {u.id !== user.id && (
                            <button
                              type="button"
                              onClick={() =>
                                updateUserAccount(u.id, {
                                  status: u.status === 'active' ? 'suspended' : 'active',
                                })
                              }
                              className="px-3 py-1.5 bg-white border border-slate-300 rounded text-xs text-slate-700 hover:border-emerald-500"
                            >
                              {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. Categories Management */}
          {tab === 'categories' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-3">
                {data.categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className="font-display text-base font-semibold text-slate-900">
                        {cat.name}
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">{cat.description}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditCategory(cat);
                          setCatName(cat.name);
                          setCatDesc(cat.description);
                        }}
                        className="p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat.id)}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg"
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <form
                onSubmit={handleSaveCategory}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 self-start"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    {editCategory ? `Edit "${editCategory.name}"` : 'Add Category'}
                  </h3>
                  {editCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditCategory(null);
                        setCatName('');
                        setCatDesc('');
                      }}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Category Name"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
                <textarea
                  rows={3}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Short description"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                >
                  {editCategory ? 'Save Category Changes' : 'Create Category'}
                </button>
              </form>
            </div>
          )}

          {/* 5. Reviews & Messages */}
          {tab === 'reviews' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h3 className="font-display text-lg font-bold text-slate-900">Customer Reviews</h3>
                {data.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">
                        {rev.author_name || 'Buyer'} ({rev.rating}/5)
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await marketplace.adminUpdateReview(rev.id, token, !rev.approved);
                            loadAdmin();
                          }}
                          className="text-emerald-700 font-semibold hover:underline"
                        >
                          {rev.approved ? 'Hide' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await marketplace.adminDeleteReview(rev.id, token);
                            loadAdmin();
                          }}
                          className="text-rose-600 font-semibold hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-slate-700">{rev.comment}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-lg font-bold text-slate-900">Platform Messages</h3>
                {data.messages.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
                    No customer messages recorded.
                  </div>
                ) : (
                  data.messages.map((m) => (
                    <div
                      key={m.id}
                      className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>
                          {m.sender_name} &rarr; {m.recipient_name}
                        </span>
                        <span>{new Date(m.created_at).toLocaleDateString()}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900">{m.subject}</div>
                      <p className="text-sm text-slate-700">{m.body}</p>
                      {m.sender_id !== user.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyMsg(m);
                            setReplyBody('');
                          }}
                          className="text-xs font-semibold text-emerald-700 hover:underline pt-1"
                        >
                          Reply
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 6. Site Settings */}
          {tab === 'settings' && settingsForm && (
            <form
              onSubmit={handleSaveSettings}
              className="max-w-3xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
            >
              <h2 className="font-display text-xl font-bold text-slate-900">
                Marketplace &amp; Payment Account Settings
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Marketplace Name</label>
                  <input
                    type="text"
                    value={settingsForm.marketplace_name}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, marketplace_name: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Commission Rate (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={35}
                    value={settingsForm.commission_rate}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, commission_rate: Number(e.target.value) })
                    }
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">Hero Headline</label>
                <input
                  type="text"
                  value={settingsForm.hero_headline}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, hero_headline: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">Hero Subheadline</label>
                <textarea
                  rows={2}
                  value={settingsForm.hero_subheadline}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, hero_subheadline: e.target.value })
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Manual Payment Receiving Accounts
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={settingsForm.bank_name}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, bank_name: e.target.value })
                    }
                    placeholder="Bank Name"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                  <input
                    type="text"
                    value={settingsForm.bank_account_title}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, bank_account_title: e.target.value })
                    }
                    placeholder="Account Title"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                  <input
                    type="text"
                    value={settingsForm.bank_iban}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, bank_iban: e.target.value })
                    }
                    placeholder="IBAN"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={settingsForm.jazzcash_title}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, jazzcash_title: e.target.value })
                    }
                    placeholder="JazzCash Title"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                  <input
                    type="text"
                    value={settingsForm.jazzcash_number}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, jazzcash_number: e.target.value })
                    }
                    placeholder="JazzCash Number"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                  <input
                    type="text"
                    value={settingsForm.easypaisa_title}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, easypaisa_title: e.target.value })
                    }
                    placeholder="Easypaisa Title"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                  <input
                    type="text"
                    value={settingsForm.easypaisa_number}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, easypaisa_number: e.target.value })
                    }
                    placeholder="Easypaisa Number"
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
              >
                Save Settings
              </button>

              {supabaseInfo && (
                <div className="pt-6 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Database className="w-4 h-4 text-emerald-700" />
                      Supabase Project Integration
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRecheckSchema}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-700 hover:border-emerald-500"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Re-check Schema
                      </button>
                      {supabaseInfo.storageMigrationSql &&
                        (!supabaseInfo.status.buckets?.['user-avatars'] ||
                          !supabaseInfo.status.buckets?.['payment-proofs']) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(supabaseInfo.storageMigrationSql || '');
                              notify('success', 'Copied supabase/storage_migration.sql to clipboard.');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 rounded-lg text-xs font-semibold text-white"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy Storage SQL
                          </button>
                        )}
                      {supabaseInfo.schemaSql && (
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(supabaseInfo.schemaSql);
                            notify('success', 'Copied supabase/schema.sql to clipboard.');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-xs font-semibold text-white"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Copy Schema SQL
                        </button>
                      )}
                      {supabaseLive && data.listings.length === 0 && (
                        <button
                          type="button"
                          onClick={handleSeedSupabase}
                          disabled={seeding}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 rounded-lg text-xs font-semibold text-white"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {seeding ? 'Seeding...' : 'Seed Showcase Listings'}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                    <div className="text-slate-600">
                      Host:{' '}
                      <span className="font-mono-num text-slate-900 font-medium">
                        {supabaseInfo.status.projectHost || 'Not configured'}
                      </span>
                    </div>
                    <div className="text-slate-600">
                      Schema Status:{' '}
                      <span
                        className={
                          supabaseInfo.status.tablesReady || supabaseLive
                            ? 'text-emerald-700 font-semibold'
                            : 'text-amber-700 font-semibold'
                        }
                      >
                        {supabaseInfo.status.tablesReady || supabaseLive
                          ? 'Tables Initialized (Live Supabase Mode)'
                          : 'Schema Migration Pending'}
                      </span>
                    </div>
                    {supabaseInfo.status.buckets && (
                      <div className="text-slate-600">
                        Storage Buckets:{' '}
                        <span className="font-mono-num text-slate-900">
                          {(['website-images', 'user-avatars', 'payment-proofs'] as const)
                            .map(
                              (b) =>
                                `${b}: ${supabaseInfo.status.buckets?.[b] ? 'ready' : 'missing — run schema.sql'}`
                            )
                            .join(' · ')}
                        </span>
                      </div>
                    )}
                    {typeof supabaseInfo.status.emailAutoconfirm === 'boolean' && (
                      <div className="text-slate-600">
                        Email Confirmation:{' '}
                        <span className="font-medium text-slate-900">
                          {supabaseInfo.status.emailAutoconfirm
                            ? 'Auto-confirmed on signup'
                            : 'Confirmation email required on signup'}
                        </span>
                      </div>
                    )}
                    <p className="text-slate-600">{supabaseInfo.status.message}</p>
                    <div className="pt-2 mt-2 border-t border-slate-200 text-slate-600 space-y-1">
                      <div className="font-semibold text-slate-800">
                        Magic Link URL Configuration (Supabase Auth → URL Configuration):
                      </div>
                      <div>
                        Site URL:{' '}
                        <span className="font-mono-num text-slate-900">
                          {typeof window !== 'undefined' ? window.location.origin : ''}
                        </span>
                      </div>
                      <div>
                        Redirect URL:{' '}
                        <span className="font-mono-num text-slate-900">
                          {typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Magic Link Template: use <code className="text-slate-700">{'{{ .ConfirmationURL }}'}</code> or{' '}
                        <code className="text-slate-700">{'{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=magiclink'}</code>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </form>
          )}
        </>
      )}

      {/* Edit Listing Modal */}
      {editListing && data && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">Edit Listing</h3>
              <button
                type="button"
                onClick={() => setEditListing(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditedListing} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Title</label>
                <input
                  type="text"
                  required
                  minLength={4}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Tagline</label>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={editTagline}
                  onChange={(e) => setEditTagline(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Price ($)</label>
                  <input
                    type="number"
                    min={10}
                    required
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Category</label>
                  <select
                    value={editCatId}
                    onChange={(e) => setEditCatId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  >
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Status</label>
                  <select
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(e.target.value as 'pending' | 'approved' | 'rejected')
                    }
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  >
                    <option value="pending">pending</option>
                    <option value="approved">approved</option>
                    <option value="rejected">rejected</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
              >
                Save Listing Changes
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Admin Reply Modal */}
      {replyMsg && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Reply to {replyMsg.sender_name}
              </h3>
              <button
                type="button"
                onClick={() => setReplyMsg(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReplyMessage} className="space-y-4">
              <textarea
                rows={4}
                required
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Write your administrative response..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
              >
                Send Reply
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {rejectTarget.type === 'listing' ? 'Reject Website Listing' : 'Reject Payment Proof'}
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="space-y-4">
              <textarea
                rows={3}
                required
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                placeholder="Provide clear feedback..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-lg"
              >
                Confirm Rejection
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
