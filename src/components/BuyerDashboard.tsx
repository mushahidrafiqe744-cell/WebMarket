import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, MessageSquare, PackageCheck, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import { createClient } from '../lib/supabase/client';
import {
  MessageRecord,
  OrderRecord,
  PaymentInstructions,
  PaymentMethod,
  WebsiteListing,
} from '../types';
import { WebsiteCard } from './WebsiteCard';

const ORDER_STATUS_LABELS: Record<string, { label: string; style: string }> = {
  pending_payment: { label: 'Awaiting Payment Proof', style: 'text-amber-700' },
  payment_submitted: { label: 'Payment Submitted (Pending Admin Review)', style: 'text-emerald-700' },
  paid_verified: { label: 'Payment Verified — Awaiting Seller Delivery', style: 'text-emerald-800' },
  delivered: { label: 'Delivered — Ready to Access', style: 'text-emerald-700' },
  completed: { label: 'Completed', style: 'text-emerald-800' },
  cancelled: { label: 'Cancelled', style: 'text-slate-500' },
  rejected: { label: 'Rejected', style: 'text-rose-700' },
};

export const BuyerDashboard: React.FC = () => {
  const { user, token, authReady, supabaseLive, updateUser, navigate, notify } = useAuth();
  const [tab, setTab] = useState<'orders' | 'favorites' | 'messages' | 'profile'>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [favorites, setFavorites] = useState<WebsiteListing[]>([]);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [payOrder, setPayOrder] = useState<OrderRecord | null>(null);
  const [instructions, setInstructions] = useState<PaymentInstructions | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [txRef, setTxRef] = useState('');
  const [senderAcc, setSenderAcc] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submittingPay, setSubmittingPay] = useState(false);

  const [replyRecipientId, setReplyRecipientId] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [replyBody, setReplyBody] = useState('');

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [company, setCompany] = useState(user?.company || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const loadData = useCallback(async () => {
    if (!token || !user) return;
    setLoading(true);
    try {
      const [ordList, favRes, msgList] = await Promise.all([
        marketplace.getBuyerOrders(user.id, token),
        marketplace.getFavorites(user.id, token),
        marketplace.getMessages(token),
      ]);
      setOrders(ordList);
      setFavorites(favRes.websites || []);
      setMessages(msgList);
    } catch (err: any) {
      notify('error', err.message || 'Failed to load buyer dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token, user, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!supabaseLive || !user) return;
    const client = createClient();
    if (!client) return;
    const channel = client
      .channel(`buyer-realtime-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `buyer_id=eq.${user.id}` }, () => {
        loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `recipient_id=eq.${user.id}` }, () => {
        loadData();
      })
      .subscribe();
    return () => {
      client.removeChannel(channel);
    };
  }, [supabaseLive, user, loadData]);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setCompany(user.company);
      setBio(user.bio);
      setAvatarUrl(user.avatar_url);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && (!user || !token)) {
      navigate({ page: 'auth', mode: 'login' });
    }
  }, [authReady, user, token, navigate]);

  if (!authReady) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold text-slate-900">Sign In Required</h2>
        <p className="text-sm text-slate-600">Sign in to access your purchased websites and orders.</p>
        <button
          type="button"
          onClick={() => navigate({ page: 'auth', mode: 'login' })}
          className="px-5 py-2.5 bg-emerald-600 text-white text-sm font-semibold rounded-lg"
        >
          Sign In with Magic Link
        </button>
      </div>
    );
  }

  const openPaymentModal = async (order: OrderRecord) => {
    setPayOrder(order);
    setTxRef('');
    setSenderAcc('');
    setProofUrl('');
    setNotes('');
    try {
      const info = await marketplace.getPaymentInstructions(token);
      setInstructions(info);
    } catch {
      // ignore
    }
  };

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await marketplace.uploadImage(file, user.id, token, 'payment-proofs');
      setProofUrl(url);
      notify('success', 'Payment proof uploaded.');
    } catch (err: any) {
      notify('error', err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const url = await marketplace.uploadImage(file, user.id, token, 'user-avatars');
      setAvatarUrl(url);
      notify('success', 'Profile photo uploaded. Click Save Profile to apply.');
    } catch (err: any) {
      notify('error', err.message || 'Photo upload failed.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payOrder) return;
    setSubmittingPay(true);
    try {
      await marketplace.submitPayment(user.id, token, {
        order_id: payOrder.id,
        method,
        transaction_ref: txRef,
        sender_account: senderAcc,
        proof_url: proofUrl,
        notes,
      });
      notify('success', 'Payment proof submitted for admin verification.');
      setPayOrder(null);
      loadData();
    } catch (err: any) {
      notify('error', err.message || 'Could not submit payment.');
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleConfirmReceipt = async (orderId: string) => {
    try {
      await marketplace.confirmReceipt(orderId, token);
      notify('success', 'Order marked completed.');
      loadData();
    } catch (err: any) {
      notify('error', err.message || 'Could not confirm receipt.');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await marketplace.sendMessage(user.id, token, {
        recipient_id: replyRecipientId || undefined,
        subject: replySubject,
        body: replyBody,
      });
      notify('success', 'Message sent.');
      setReplySubject('');
      setReplyBody('');
      setReplyRecipientId('');
      loadData();
    } catch (err: any) {
      notify('error', err.message || 'Failed to send message.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await marketplace.updateProfile(user.id, token, {
        full_name: fullName,
        company,
        bio,
        avatar_url: avatarUrl,
      });
      updateUser(updated);
      notify('success', 'Profile updated.');
    } catch (err: any) {
      notify('error', err.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="flex items-center gap-4">
          {user.avatar_url && (
            <img
              src={user.avatar_url}
              alt={user.full_name}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-slate-200"
            />
          )}
          <div>
            <h1 className="font-display text-3xl font-bold text-slate-900">Buyer Portal</h1>
            <p className="text-sm text-slate-600 mt-1">
              Signed in as {user.full_name} ({user.email})
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'explore' })}
          className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 self-start"
        >
          Browse Marketplace
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'orders', label: `Purchased & Orders (${orders.length})` },
          { id: 'favorites', label: `Saved Websites (${favorites.length})` },
          { id: 'messages', label: `Messages (${messages.length})` },
          { id: 'profile', label: 'Profile Settings' },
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
          {tab === 'orders' && (
            <div className="space-y-4">
              {orders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600">You have not placed any website orders yet.</p>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'explore' })}
                    className="px-5 py-2.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
                  >
                    Explore Websites
                  </button>
                </div>
              ) : (
                orders.map((order) => {
                  const statusMeta = ORDER_STATUS_LABELS[order.status] || {
                    label: order.status,
                    style: 'text-slate-700',
                  };
                  return (
                    <div
                      key={order.id}
                      className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono-num text-slate-900 font-semibold">
                              {order.order_number}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Seller: {order.seller_name}</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(order.created_at).toLocaleDateString()}</span>
                          </div>
                          <h3 className="font-display text-lg font-semibold text-slate-900">
                            {order.website_title}
                          </h3>
                          <div className={`text-xs font-semibold ${statusMeta.style}`}>
                            {statusMeta.label}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <span className="font-mono-num text-xl font-bold text-slate-900 mr-2">
                            ${order.amount.toLocaleString()}
                          </span>
                          {order.status === 'pending_payment' && (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(order)}
                              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                            >
                              Submit Payment Proof
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setReplyRecipientId(order.seller_id);
                              setReplySubject(`Order ${order.order_number} — ${order.website_title}`);
                              setTab('messages');
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:border-emerald-500"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Message Seller
                          </button>
                        </div>
                      </div>

                      {order.payment?.status === 'rejected' && (
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                          Previous payment proof was rejected:{' '}
                          {order.payment.admin_notes ||
                            'Please verify transfer reference and resubmit.'}
                        </div>
                      )}

                      {(order.status === 'delivered' || order.status === 'completed') && (
                        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2">
                          <div className="flex items-center justify-between gap-4">
                            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800">
                              <PackageCheck className="w-4 h-4" />
                              Website Delivery &amp; Transfer Details
                            </div>
                            {order.status === 'delivered' && (
                              <button
                                type="button"
                                onClick={() => handleConfirmReceipt(order.id)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md"
                              >
                                Confirm Delivery Received
                              </button>
                            )}
                          </div>
                          {order.delivery_url && (
                            <div className="text-xs text-slate-700">
                              Package / Repository URL:{' '}
                              <a
                                href={order.delivery_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                              >
                                {order.delivery_url}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          )}
                          {order.delivery_notes && (
                            <p className="text-xs text-slate-700 whitespace-pre-line">
                              {order.delivery_notes}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'favorites' && (
            <div>
              {favorites.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  No saved websites yet. Click the heart icon on any listing to save it here.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {favorites.map((w) => (
                    <WebsiteCard key={w.id} listing={w} />
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'messages' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-3">
                {messages.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
                    No messages yet.
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className="bg-white border border-slate-200 rounded-xl p-5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>
                          From <strong className="text-slate-800">{m.sender_name}</strong> to{' '}
                          <strong className="text-slate-800">{m.recipient_name}</strong>
                        </span>
                        <span>{new Date(m.created_at).toLocaleString()}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900">{m.subject}</div>
                      <p className="text-sm text-slate-700 whitespace-pre-line">{m.body}</p>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 self-start"
              >
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {replyRecipientId ? 'Send Message to Seller' : 'Contact Marketplace Support'}
                </h3>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Subject</label>
                  <input
                    type="text"
                    required
                    value={replySubject}
                    onChange={(e) => setReplySubject(e.target.value)}
                    placeholder="Question about an order or listing"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Message</label>
                  <textarea
                    rows={4}
                    required
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                >
                  Send Message
                </button>
              </form>
            </div>
          )}

          {tab === 'profile' && (
            <form
              onSubmit={handleSaveProfile}
              className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h2 className="font-display text-xl font-bold text-slate-900">Account Profile</h2>

              <div className="flex items-center gap-4">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 font-display font-bold text-lg">
                    {(fullName || 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 cursor-pointer hover:border-emerald-600">
                  <Upload className="w-3.5 h-3.5 text-emerald-600" />
                  {uploadingAvatar ? 'Uploading...' : 'Upload Avatar'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadAvatar}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Company / Organization</label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={savingProfile || uploadingAvatar}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
              >
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </form>
          )}
        </>
      )}

      {/* Payment Modal */}
      {payOrder && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Submit Payment Proof — {payOrder.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setPayOrder(null)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitPayment} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'bank_transfer', label: 'Bank Transfer' },
                  { id: 'jazzcash', label: 'JazzCash' },
                  { id: 'easypaisa', label: 'Easypaisa' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMethod(m.id as PaymentMethod)}
                    className={`py-2 text-xs font-semibold rounded-lg border ${
                      method === m.id
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {instructions && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-slate-700 space-y-1">
                  {method === 'bank_transfer' && (
                    <>
                      <div>Bank: {instructions.bank_name}</div>
                      <div>Title: {instructions.bank_account_title}</div>
                      <div className="font-mono-num text-emerald-800 font-semibold">
                        IBAN: {instructions.bank_iban}
                      </div>
                    </>
                  )}
                  {method === 'jazzcash' && (
                    <>
                      <div>Title: {instructions.jazzcash_title}</div>
                      <div className="font-mono-num text-emerald-800 font-semibold">
                        Number: {instructions.jazzcash_number}
                      </div>
                    </>
                  )}
                  {method === 'easypaisa' && (
                    <>
                      <div>Title: {instructions.easypaisa_title}</div>
                      <div className="font-mono-num text-emerald-800 font-semibold">
                        Number: {instructions.easypaisa_number}
                      </div>
                    </>
                  )}
                </div>
              )}
              <input
                type="text"
                required
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                placeholder="Transaction Reference / TID"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
              <input
                type="text"
                required
                value={senderAcc}
                onChange={(e) => setSenderAcc(e.target.value)}
                placeholder="Sender Account Title or Phone"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
              <label className="flex items-center justify-center gap-2 px-4 py-3 bg-slate-50 border border-dashed border-slate-300 rounded-lg cursor-pointer text-xs text-slate-700">
                <Upload className="w-4 h-4 text-emerald-600" />
                {uploading ? 'Uploading...' : proofUrl ? 'Receipt Uploaded' : 'Upload Payment Screenshot'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadProof}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes (optional)"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              />
              <button
                type="submit"
                disabled={submittingPay || uploading}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
              >
                {submittingPay ? 'Submitting...' : 'Submit Payment Proof'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
