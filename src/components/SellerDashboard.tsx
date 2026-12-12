import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Plus, Trash2, Truck, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { compressAvatarFile, dataUrlToFile } from '../lib/avatarHelper';
import { marketplace } from '../lib/marketplace';
import { createClient } from '../lib/supabase/client';
import { MessageRecord, OrderRecord, WebsiteListing } from '../types';
import { UserAvatar } from './UserAvatar';

export const SellerDashboard: React.FC = () => {
  const { user, token, authReady, siteInfo, supabaseLive, updateUser, navigate, notify } = useAuth();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [tab, setTab] = useState<'listings' | 'form' | 'orders' | 'messages'>('listings');
  const [listings, setListings] = useState<WebsiteListing[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('950');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [techStackText, setTechStackText] = useState('React, TypeScript, Tailwind CSS');
  const [featuresText, setFeaturesText] = useState('');
  const [livePreviewUrl, setLivePreviewUrl] = useState('');
  const [monthlyRevenue, setMonthlyRevenue] = useState('0');
  const [monthlyTraffic, setMonthlyTraffic] = useState('0');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [galleryUrls, setGalleryUrls] = useState<string[]>([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [savingListing, setSavingListing] = useState(false);

  const [deliverOrder, setDeliverOrder] = useState<OrderRecord | null>(null);
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [delivering, setDelivering] = useState(false);

  const [replyTo, setReplyTo] = useState<MessageRecord | null>(null);
  const [replyBody, setReplyBody] = useState('');

  const categories = siteInfo?.categories || [];

  const loadSellerData = useCallback(async () => {
    if (!token || !user || (user.role !== 'seller' && user.role !== 'admin')) return;
    setLoading(true);
    try {
      const [listData, ordData, msgData] = await Promise.all([
        marketplace.getSellerListings(user.id, token),
        marketplace.getSellerOrders(user.id, token),
        marketplace.getMessages(token),
      ]);
      setListings(listData);
      setOrders(ordData);
      setMessages(msgData);
    } catch (err: any) {
      notify('error', err.message || 'Could not load seller data.');
    } finally {
      setLoading(false);
    }
  }, [token, user, notify]);

  useEffect(() => {
    loadSellerData();
  }, [loadSellerData]);

  useEffect(() => {
    if (!supabaseLive || !user || (user.role !== 'seller' && user.role !== 'admin')) return;
    const client = createClient();
    if (!client) return;
    const channel = client
      .channel(`seller-realtime-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'websites', filter: `seller_id=eq.${user.id}` }, () => {
        loadSellerData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `seller_id=eq.${user.id}` }, () => {
        loadSellerData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `recipient_id=eq.${user.id}` }, () => {
        loadSellerData();
      })
      .subscribe();
    return () => {
      client.removeChannel(channel);
    };
  }, [supabaseLive, user, loadSellerData]);

  useEffect(() => {
    if (!categoryId && categories.length > 0) {
      setCategoryId(categories[0].id);
    }
  }, [categories, categoryId]);

  useEffect(() => {
    if (authReady && (!user || !token)) {
      navigate({ page: 'auth', mode: 'register' });
    }
  }, [authReady, user, token, navigate]);

  if (!authReady) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!user || !token || (user.role !== 'seller' && user.role !== 'admin')) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold text-slate-900">Seller Account Required</h2>
        <p className="text-sm text-slate-600">
          Register or sign in with a seller account to publish website listings and manage sales.
        </p>
        <button
          type="button"
          onClick={() => navigate({ page: 'auth', mode: 'register' })}
          className="px-5 py-2.5 bg-emerald-600 text-white text-sm font-semibold rounded-lg"
        >
          Register as Seller
        </button>
      </div>
    );
  }

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategoryId(categories[0]?.id || '');
    setPrice('950');
    setTagline('');
    setDescription('');
    setTechStackText('React, TypeScript, Tailwind CSS');
    setFeaturesText('');
    setLivePreviewUrl('');
    setMonthlyRevenue('0');
    setMonthlyTraffic('0');
    setThumbnailUrl('');
    setGalleryUrls([]);
  };

  const startEdit = (item: WebsiteListing) => {
    setEditingId(item.id);
    setTitle(item.title);
    setCategoryId(item.category_id);
    setPrice(String(item.price));
    setTagline(item.tagline);
    setDescription(item.description);
    setTechStackText(item.tech_stack.join(', '));
    setFeaturesText(item.features.join('\n'));
    setLivePreviewUrl(item.live_preview_url);
    setMonthlyRevenue(String(item.monthly_revenue));
    setMonthlyTraffic(String(item.monthly_traffic));
    setThumbnailUrl(item.thumbnail_url);
    setGalleryUrls(item.gallery_urls || []);
    setTab('form');
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'thumbnail' | 'gallery'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const url = await marketplace.uploadImage(file, user.id, token);
      if (target === 'thumbnail') {
        setThumbnailUrl(url);
      } else {
        setGalleryUrls((prev) => [...prev.slice(0, 5), url]);
      }
      notify('success', 'Screenshot uploaded.');
    } catch (err: any) {
      notify('error', err.message || 'Image upload failed.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSellerAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const compressed = await compressAvatarFile(file);
      const uploadFile = dataUrlToFile(compressed.dataUrl, 'avatar.jpg') || file;
      let nextUrl = compressed.dataUrl;
      try {
        nextUrl = await marketplace.uploadImage(uploadFile, user.id, token, 'user-avatars');
      } catch {
        // Fallback to compressed inline JPEG if storage upload is restricted
      }
      const updated = await marketplace.updateProfile(user.id, token, {
        avatar_url: nextUrl,
      });
      updateUser(updated);
      notify('success', 'Profile photo updated.');
    } catch (err: any) {
      notify('error', err.message || 'Could not update profile photo.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingListing(true);
    const payload = {
      title,
      category_id: categoryId,
      price: Number(price),
      tagline,
      description,
      tech_stack: techStackText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      features: featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      live_preview_url: livePreviewUrl,
      monthly_revenue: Number(monthlyRevenue || 0),
      monthly_traffic: Number(monthlyTraffic || 0),
      thumbnail_url: thumbnailUrl || undefined,
      gallery_urls:
        galleryUrls.length > 0 ? galleryUrls : thumbnailUrl ? [thumbnailUrl] : undefined,
    };

    try {
      if (editingId) {
        await marketplace.updateListing(editingId, token, payload);
        notify('success', 'Listing updated.');
      } else {
        await marketplace.createListing(user.id, token, payload);
        notify('success', 'Listing submitted for admin approval.');
      }
      resetForm();
      setTab('listings');
      loadSellerData();
    } catch (err: any) {
      notify('error', err.message || 'Could not save listing.');
    } finally {
      setSavingListing(false);
    }
  };

  const handleDeleteListing = async (id: string) => {
    try {
      await marketplace.deleteListing(id, token);
      notify('success', 'Listing deleted.');
      setConfirmDeleteId(null);
      loadSellerData();
    } catch (err: any) {
      notify('error', err.message || 'Could not delete listing.');
    }
  };

  const handleDeliverOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverOrder) return;
    setDelivering(true);
    try {
      await marketplace.deliverOrder(deliverOrder.id, token, deliveryUrl, deliveryNotes);
      notify('success', 'Website delivery details submitted to buyer.');
      setDeliverOrder(null);
      setDeliveryUrl('');
      setDeliveryNotes('');
      loadSellerData();
    } catch (err: any) {
      notify('error', err.message || 'Delivery submission failed.');
    } finally {
      setDelivering(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyTo) return;
    try {
      await marketplace.sendMessage(user.id, token, {
        recipient_id: replyTo.sender_id,
        website_id: replyTo.website_id,
        subject: `Re: ${replyTo.subject}`,
        body: replyBody,
      });
      notify('success', 'Reply sent.');
      setReplyTo(null);
      setReplyBody('');
      loadSellerData();
    } catch (err: any) {
      notify('error', err.message || 'Failed to reply.');
    }
  };

  const approvedCount = listings.filter((l) => l.status === 'approved').length;
  const pendingCount = listings.filter((l) => l.status === 'pending').length;
  const totalSales = orders
    .filter((o) => o.status === 'paid_verified' || o.status === 'delivered' || o.status === 'completed')
    .reduce((sum, o) => sum + o.amount, 0);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="flex items-center gap-4">
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <UserAvatar src={user.avatar_url} name={user.full_name} size="lg" />
            <label className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer">
              {uploadingAvatar ? 'Saving...' : user.avatar_url ? 'Change' : 'Add Photo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleSellerAvatarUpload}
                disabled={uploadingAvatar}
                className="hidden"
              />
            </label>
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold text-slate-900">Seller Studio</h1>
            <p className="text-sm text-slate-600 mt-1">
              Signed in as {user.full_name} · Publish websites, track admin approval, and deliver verified orders.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setTab('form');
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 self-start"
        >
          <Plus className="w-4 h-4" />
          Add New Website
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">My Listings</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">{listings.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Approved &amp; Live</div>
          <div className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">{approvedCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Pending Approval</div>
          <div className="font-mono-num text-2xl font-bold text-amber-600 mt-1">{pendingCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Verified Sales</div>
          <div className="font-mono-num text-2xl font-bold text-slate-900 mt-1">
            ${totalSales.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'listings', label: `My Listings (${listings.length})` },
          { id: 'form', label: editingId ? 'Edit Listing' : 'Add Website' },
          { id: 'orders', label: `Sales & Delivery (${orders.length})` },
          { id: 'messages', label: `Inquiries (${messages.length})` },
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

      {loading ? (
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      ) : (
        <>
          {tab === 'listings' && (
            <div className="space-y-4">
              {listings.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600">You haven't submitted any websites yet.</p>
                  <button
                    type="button"
                    onClick={() => setTab('form')}
                    className="px-5 py-2.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
                  >
                    Submit Your First Website
                  </button>
                </div>
              ) : (
                listings.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      <img
                        src={item.thumbnail_url}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-24 h-18 object-cover rounded-lg border border-slate-200 shrink-0"
                      />
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-emerald-700 font-semibold">{item.category_name}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              item.status === 'approved'
                                ? 'text-emerald-700'
                                : item.status === 'rejected'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {item.status === 'approved'
                              ? 'Approved & Public'
                              : item.status === 'rejected'
                                ? 'Rejected'
                                : 'Pending Admin Review'}
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-semibold text-slate-900">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-600 line-clamp-1">{item.tagline}</p>
                        {item.status === 'rejected' && item.rejection_reason && (
                          <p className="text-xs text-rose-700">
                            Admin feedback: {item.rejection_reason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-num text-lg font-bold text-slate-900 mr-2">
                        ${item.price.toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-xs text-slate-700 rounded-lg hover:border-emerald-500"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteListing(item.id)}
                            className="px-3 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-2 bg-slate-100 text-slate-700 text-xs rounded-lg"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-50 border border-rose-200 text-xs text-rose-700 rounded-lg hover:bg-rose-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'form' && (
            <form
              onSubmit={handleSaveListing}
              className="max-w-3xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-slate-900">
                  {editingId ? 'Edit Website Listing' : 'Submit New Website for Review'}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setTab('listings');
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Website Title</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Pulse — SaaS Billing Dashboard"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">Short Tagline</label>
                <input
                  type="text"
                  required
                  minLength={8}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="Concise one-line value proposition for marketplace cards"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">Full Description</label>
                <textarea
                  rows={5}
                  required
                  minLength={20}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explain the architecture, business model, included files, and deployment setup..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Asking Price (USD)</label>
                  <input
                    type="number"
                    required
                    min={10}
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Monthly Revenue ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={monthlyRevenue}
                    onChange={(e) => setMonthlyRevenue(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Monthly Visitors</label>
                  <input
                    type="number"
                    min={0}
                    value={monthlyTraffic}
                    onChange={(e) => setMonthlyTraffic(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">
                    Tech Stack (comma separated)
                  </label>
                  <input
                    type="text"
                    value={techStackText}
                    onChange={(e) => setTechStackText(e.target.value)}
                    placeholder="React, TypeScript, Node.js, PostgreSQL"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Live Preview URL</label>
                  <input
                    type="url"
                    value={livePreviewUrl}
                    onChange={(e) => setLivePreviewUrl(e.target.value)}
                    placeholder="https://demo.yourdomain.com"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Key Features (one feature per line)
                </label>
                <textarea
                  rows={4}
                  value={featuresText}
                  onChange={(e) => setFeaturesText(e.target.value)}
                  placeholder="Role-based dashboard&#10;Stripe webhook integration&#10;Responsive clean theme"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>

              {/* Image Uploads */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs text-slate-600 mb-1.5">
                    Primary Thumbnail Image
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-3 bg-slate-50 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-emerald-600 text-xs text-slate-700">
                    <Upload className="w-4 h-4 text-emerald-600" />
                    {uploadingImg ? 'Uploading...' : 'Upload Main Screenshot'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageUpload(e, 'thumbnail')}
                      className="hidden"
                    />
                  </label>
                  {thumbnailUrl && (
                    <div className="relative mt-2 inline-block">
                      <img
                        src={thumbnailUrl}
                        alt="Uploaded thumbnail preview"
                        referrerPolicy="no-referrer"
                        className="h-24 w-36 object-cover rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => setThumbnailUrl('')}
                        aria-label="Remove primary thumbnail"
                        className="absolute -top-2 -right-2 w-6 h-6 bg-white border border-slate-300 rounded-full flex items-center justify-center text-slate-700 hover:text-rose-600 shadow-xs"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-slate-600 mb-1.5">
                    Additional Gallery Screenshots
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-3 bg-slate-50 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-emerald-600 text-xs text-slate-700">
                    <Upload className="w-4 h-4 text-emerald-700" />
                    {uploadingImg ? 'Uploading...' : 'Add Gallery Screenshot'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageUpload(e, 'gallery')}
                      className="hidden"
                    />
                  </label>
                  {galleryUrls.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {galleryUrls.map((url, idx) => (
                        <div key={idx} className="relative">
                          <img
                            src={url}
                            alt={`Gallery ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-16 w-24 object-cover rounded border border-slate-200"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setGalleryUrls((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Remove gallery screenshot ${idx + 1}`}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-white border border-slate-300 rounded-full flex items-center justify-center text-slate-700 hover:text-rose-600 shadow-xs"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="submit"
                  disabled={savingListing || uploadingImg}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
                >
                  {savingListing
                    ? 'Saving...'
                    : editingId
                      ? 'Save Changes'
                      : 'Submit Listing for Approval'}
                </button>
              </div>
            </form>
          )}

          {tab === 'orders' && (
            <div className="space-y-4">
              {orders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No orders received yet.
                </div>
              ) : (
                orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono-num text-slate-900 font-semibold">
                          {ord.order_number}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Buyer: {ord.buyer_name}</span>
                        <span aria-hidden="true">·</span>
                        <span>{new Date(ord.created_at).toLocaleDateString()}</span>
                      </div>
                      <h3 className="font-display text-lg font-semibold text-slate-900">
                        {ord.website_title}
                      </h3>
                      <div className="text-xs font-semibold text-emerald-700">
                        Status: {ord.status.replace('_', ' ')}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono-num text-lg font-bold text-slate-900">
                        ${ord.amount.toLocaleString()}
                      </span>
                      {ord.status === 'paid_verified' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDeliverOrder(ord);
                            setDeliveryUrl('');
                            setDeliveryNotes('');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Deliver Website Files
                        </button>
                      ) : ord.status === 'delivered' || ord.status === 'completed' ? (
                        <span className="text-xs text-emerald-700 font-semibold">
                          Delivery Submitted
                        </span>
                      ) : (
                        <span className="text-xs text-amber-700">
                          Awaiting Admin Payment Verification
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'messages' && (
            <div className="space-y-3">
              {messages.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
                  No buyer inquiries yet.
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        From <strong className="text-slate-900">{m.sender_name}</strong> ({m.sender_email})
                      </span>
                      <span>{new Date(m.created_at).toLocaleString()}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900">{m.subject}</div>
                    <p className="text-sm text-slate-700">{m.body}</p>
                    {m.sender_id !== user.id && (
                      <button
                        type="button"
                        onClick={() => setReplyTo(m)}
                        className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                      >
                        Reply to Buyer
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {/* Delivery Modal */}
      {deliverOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Deliver Order {deliverOrder.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setDeliverOrder(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleDeliverOrder} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Repository / Archive Download URL
                </label>
                <input
                  type="url"
                  required
                  value={deliveryUrl}
                  onChange={(e) => setDeliveryUrl(e.target.value)}
                  placeholder="https://github.com/... or secure archive URL"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  Transfer Instructions &amp; Credentials Notes
                </label>
                <textarea
                  rows={4}
                  required
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="Provide domain EPP code instructions, deployment environment notes, and handoff steps..."
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={delivering}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
              >
                {delivering ? 'Submitting...' : 'Submit Delivery to Buyer'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Reply Modal */}
      {replyTo && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Reply to {replyTo.sender_name}
              </h3>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReply} className="space-y-4">
              <textarea
                rows={4}
                required
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder="Write your response..."
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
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
    </div>
  );
};
