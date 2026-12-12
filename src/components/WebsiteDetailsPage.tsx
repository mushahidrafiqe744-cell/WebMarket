import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Globe,
  Heart,
  MessageSquare,
  ShieldCheck,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { marketplace } from '../lib/marketplace';
import {
  OrderRecord,
  PaymentInstructions,
  PaymentMethod,
  ReviewRecord,
  WebsiteListing,
} from '../types';
import { EASE_OUT_EXPO } from './MotionPrimitives';
import { UserAvatar } from './UserAvatar';

interface WebsiteDetailsPageProps {
  listingId: string;
}

export const WebsiteDetailsPage: React.FC<WebsiteDetailsPageProps> = ({ listingId }) => {
  const { user, token, navigate, notify, favoriteIds, toggleFavorite } = useAuth();
  const [website, setWebsite] = useState<WebsiteListing | null>(null);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [activeImg, setActiveImg] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Contact Seller Modal
  const [contactOpen, setContactOpen] = useState(false);
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Checkout / Payment Modal
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [instructions, setInstructions] = useState<PaymentInstructions | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [txRef, setTxRef] = useState('');
  const [senderAcc, setSenderAcc] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [paymentSubmittedState, setPaymentSubmittedState] = useState(false);

  // Review Form
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    marketplace
      .getWebsiteDetails(listingId, token)
      .then((res) => {
        if (!cancelled) {
          setWebsite(res.website);
          setReviews(res.reviews || []);
          setActiveImg(res.website.thumbnail_url || res.website.gallery_urls?.[0] || '');
          setMsgSubject(`Inquiry regarding ${res.website.title}`);
        }
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || 'Could not load website details.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [listingId, token]);

  const handleOpenBuy = async () => {
    if (!user || !token) {
      notify('info', 'Please sign in as a buyer to purchase this website.');
      navigate({ page: 'auth', mode: 'login' });
      return;
    }
    if (website && website.seller_id === user.id) {
      notify('error', 'You cannot purchase your own listing.');
      return;
    }
    setCheckoutOpen(true);
    setPaymentSubmittedState(false);
    setActiveOrder(null);
    try {
      const info = await marketplace.getPaymentInstructions(token);
      setInstructions(info);
    } catch (err: any) {
      notify('error', err.message || 'Could not load payment instructions.');
    }
  };

  const handleCreateOrder = async () => {
    if (!website || !token || !user) return;
    setSubmittingOrder(true);
    try {
      const order = await marketplace.createOrder(user.id, token, website.id);
      setActiveOrder(order);
      notify('success', `Order ${order.order_number} created. Please submit payment proof.`);
    } catch (err: any) {
      notify('error', err.message || 'Could not create order.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token || !user) return;
    setUploadingProof(true);
    try {
      const url = await marketplace.uploadImage(file, user.id, token, 'payment-proofs');
      setProofUrl(url);
      notify('success', 'Payment receipt uploaded.');
    } catch (err: any) {
      notify('error', err.message || 'Upload failed.');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder || !token || !user) return;
    if (payMethod === 'gateway_future') {
      notify(
        'info',
        'Online card gateway integration is scheduled for a future release. Please use Bank Transfer, JazzCash, or Easypaisa.'
      );
      return;
    }
    setSubmittingOrder(true);
    try {
      await marketplace.submitPayment(user.id, token, {
        order_id: activeOrder.id,
        method: payMethod,
        transaction_ref: txRef,
        sender_account: senderAcc,
        proof_url: proofUrl,
        notes: payNotes,
      });
      setPaymentSubmittedState(true);
      notify('success', 'Payment proof submitted for admin verification.');
    } catch (err: any) {
      notify('error', err.message || 'Failed to submit payment details.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!website || !token || !user) {
      notify('info', 'Please sign in to contact the seller.');
      navigate({ page: 'auth', mode: 'login' });
      return;
    }
    setSendingMsg(true);
    try {
      await marketplace.sendMessage(user.id, token, {
        recipient_id: website.seller_id,
        website_id: website.id,
        subject: msgSubject,
        body: msgBody,
      });
      notify('success', 'Message sent to seller.');
      setMsgBody('');
      setContactOpen(false);
    } catch (err: any) {
      notify('error', err.message || 'Failed to send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!website || !token || !user) {
      notify('info', 'Please sign in to submit a review.');
      navigate({ page: 'auth', mode: 'login' });
      return;
    }
    setSubmittingReview(true);
    try {
      const review = await marketplace.createReview(website.id, user, token, rating, reviewComment);
      setReviews((prev) => [review, ...prev]);
      setReviewComment('');
      notify('success', 'Review published.');
    } catch (err: any) {
      notify('error', err.message || 'Could not publish review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="h-8 w-40 bg-white border border-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-5 h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !website) {
    return (
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-4">
        <h2 className="font-display text-2xl font-bold text-slate-900">Listing Unavailable</h2>
        <p className="text-sm text-slate-600">{error || 'This website could not be found.'}</p>
        <button
          type="button"
          onClick={() => navigate({ page: 'explore' })}
          className="px-5 py-2.5 bg-emerald-600 text-white text-sm font-semibold rounded-lg"
        >
          Return to Explore
        </button>
      </div>
    );
  }

  const gallery =
    website.gallery_urls && website.gallery_urls.length > 0
      ? website.gallery_urls
      : [website.thumbnail_url];
  const isFav = favoriteIds.includes(website.id);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      <motion.button
        type="button"
        whileHover={{ x: -3 }}
        whileTap={{ scale: 0.97 }}
        onClick={() => navigate({ page: 'explore' })}
        className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-emerald-700 transition-colors font-medium"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Explore Websites
      </motion.button>

      {/* Main Split: Gallery Left + Contiguous Purchase Module Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left: Screenshots & Overview */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          className="lg:col-span-7 space-y-6"
        >
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-white aspect-[4/3]">
            {activeImg ? (
              <AnimatePresence mode="wait">
                <motion.img
                  key={activeImg}
                  src={activeImg}
                  alt={website.title}
                  referrerPolicy="no-referrer"
                  initial={{ opacity: 0, scale: 1.02 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
                  className="w-full h-full object-cover"
                />
              </AnimatePresence>
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-slate-100">
                <Globe className="w-10 h-10 text-emerald-600" />
              </div>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="flex items-center gap-3 overflow-x-auto pb-1">
              {gallery.map((imgUrl, idx) => (
                <motion.button
                  key={`${imgUrl}-${idx}`}
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.94 }}
                  onClick={() => setActiveImg(imgUrl)}
                  className={`w-24 aspect-[4/3] rounded-lg overflow-hidden border transition-all shrink-0 ${
                    activeImg === imgUrl
                      ? 'border-emerald-600 ring-2 ring-emerald-500/30'
                      : 'border-slate-200 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`${website.title} screenshot ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </motion.button>
              ))}
            </div>
          )}

          {/* Description & Features */}
          <div className="pt-6 border-t border-slate-200 space-y-6">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 mb-3">
                Architecture &amp; Overview
              </h2>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                {website.description}
              </p>
            </div>

            {website.features.length > 0 && (
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900 mb-3">
                  Included Capabilities
                </h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {website.features.map((feat, idx) => (
                    <motion.li
                      key={idx}
                      initial={{ opacity: 0, x: -8 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.35, delay: idx * 0.04, ease: EASE_OUT_EXPO }}
                      className="flex items-start gap-2.5 text-sm text-slate-700"
                    >
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </motion.li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </motion.div>

        {/* Right: Contiguous Purchase Module */}
        <motion.aside
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: EASE_OUT_EXPO }}
          className="lg:col-span-5 lg:sticky lg:top-24 space-y-6"
        >
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-6 shadow-xs">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                <span className="text-emerald-700 font-semibold">{website.category_name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{website.views_count} views</span>
                {website.review_count > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num text-emerald-700 font-semibold">
                      {website.rating} / 5 ({website.review_count})
                    </span>
                  </>
                )}
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight leading-snug">
                {website.title}
              </h1>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{website.tagline}</p>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-baseline justify-between">
              <div>
                <div className="text-xs text-slate-500">Acquisition Price</div>
                <div className="font-mono-num text-3xl font-bold text-slate-900 mt-0.5">
                  ${website.price.toLocaleString()}
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => toggleFavorite(website.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                  isFav
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400'
                }`}
              >
                <motion.span
                  animate={{ scale: isFav ? [1, 1.32, 1] : 1 }}
                  transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                  className="inline-flex"
                >
                  <Heart className={`w-4 h-4 ${isFav ? 'fill-current text-emerald-600' : ''}`} />
                </motion.span>
                {isFav ? 'Saved' : 'Save'}
              </motion.button>
            </div>

            {/* Financial / Traffic Metrics */}
            <div className="grid grid-cols-2 gap-4 py-4 border-y border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Monthly Revenue</div>
                <div className="font-mono-num text-base font-semibold text-slate-900 mt-0.5">
                  {website.monthly_revenue > 0
                    ? `$${website.monthly_revenue.toLocaleString()}/mo`
                    : 'Pre-revenue'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Monthly Traffic</div>
                <div className="font-mono-num text-base font-semibold text-slate-900 mt-0.5">
                  {website.monthly_traffic > 0
                    ? `${website.monthly_traffic.toLocaleString()} visits`
                    : 'Starter'}
                </div>
              </div>
            </div>

            {/* Tech Stack */}
            <div>
              <div className="text-xs text-slate-500 mb-1.5">Technology Stack</div>
              <div className="text-sm font-medium text-slate-800">
                {website.tech_stack.join(' · ')}
              </div>
            </div>

            {/* Primary Actions */}
            <div className="space-y-3 pt-2">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleOpenBuy}
                className="w-full py-3 px-5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition-colors shadow-xs"
              >
                Buy Now — ${website.price.toLocaleString()}
              </motion.button>

              <div className="grid grid-cols-2 gap-3">
                {website.live_preview_url ? (
                  <motion.a
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    href={website.live_preview_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 bg-white border border-slate-300 hover:border-emerald-600 text-slate-800 text-xs font-semibold rounded-lg transition-colors"
                  >
                    Live Preview
                    <ExternalLink className="w-3.5 h-3.5" />
                  </motion.a>
                ) : (
                  <span className="inline-flex items-center justify-center py-2.5 px-4 bg-slate-50 border border-slate-200 text-slate-400 text-xs rounded-lg">
                    Preview Unavailable
                  </span>
                )}

                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    if (!user) {
                      notify('info', 'Sign in to contact the seller.');
                      navigate({ page: 'auth', mode: 'login' });
                      return;
                    }
                    setContactOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 bg-white border border-slate-300 hover:border-emerald-600 text-slate-800 text-xs font-semibold rounded-lg transition-colors"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Contact Seller
                </motion.button>
              </div>
            </div>

            {/* Seller Summary */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    src={website.seller?.avatar_url}
                    name={website.seller?.full_name || 'Verified Studio'}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">
                      {website.seller?.full_name || 'Verified Studio'}
                    </div>
                    {website.seller?.company && (
                      <div className="text-xs text-slate-500 truncate">{website.seller.company}</div>
                    )}
                  </div>
                </div>
                {website.seller?.verified && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-semibold shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verified Seller
                  </span>
                )}
              </div>
              {website.seller?.bio && (
                <p className="text-xs text-slate-600 leading-relaxed pt-1">{website.seller.bio}</p>
              )}
            </div>
          </div>
        </motion.aside>
      </div>

      {/* Reviews Section */}
      <section className="pt-10 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-5">
          <h2 className="font-display text-2xl font-bold text-slate-900">Customer Reviews</h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-slate-600">
              No reviews submitted for this listing yet.
            </p>
          ) : (
            <div className="space-y-4">
              {reviews.map((rev, idx) => (
                <motion.div
                  key={rev.id}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.4, delay: idx * 0.06, ease: EASE_OUT_EXPO }}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{rev.author_name}</div>
                      <div className="text-xs text-slate-500">{rev.author_role}</div>
                    </div>
                    <div className="flex items-center gap-1 text-emerald-600">
                      {Array.from({ length: rev.rating }).map((_, i) => (
                        <Star key={i} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{rev.comment}</p>
                </motion.div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <form
            onSubmit={handleReviewSubmit}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="font-display text-lg font-semibold text-slate-900">Write a Review</h3>
            <div>
              <label className="block text-xs text-slate-600 mb-1.5">Rating</label>
              <select
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
              >
                <option value={5}>5 — Exceptional code &amp; transfer</option>
                <option value={4}>4 — Solid quality</option>
                <option value={3}>3 — Acceptable</option>
                <option value={2}>2 — Needs work</option>
                <option value={1}>1 — Poor experience</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1.5">Your Feedback</label>
              <textarea
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share details on code quality, documentation, or seller support..."
                required
                minLength={8}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
              />
            </div>
            <button
              type="submit"
              disabled={submittingReview}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>
        </div>
      </section>

      {/* Contact Seller Modal */}
      <AnimatePresence>
        {contactOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-slate-900">Contact Seller</h3>
                <button
                  type="button"
                  onClick={() => setContactOpen(false)}
                  className="p-1.5 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSendMessage} className="space-y-4">
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Subject</label>
                  <input
                    type="text"
                    value={msgSubject}
                    onChange={(e) => setMsgSubject(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Message</label>
                  <textarea
                    rows={4}
                    value={msgBody}
                    onChange={(e) => setMsgBody(e.target.value)}
                    required
                    placeholder="Ask about deployment, domain transfer, license scope, or customization..."
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                  />
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setContactOpen(false)}
                    className="px-4 py-2 text-sm text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.97 }}
                    disabled={sendingMsg}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                  >
                    {sendingMsg ? 'Sending...' : 'Send Message'}
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Checkout & Manual Payment Proof Modal */}
      <AnimatePresence>
        {checkoutOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
              className="bg-white border border-slate-200 rounded-xl max-w-xl w-full p-6 my-8 space-y-5 shadow-xl"
            >
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-slate-900">
                  Acquire {website.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Escrow-verified payment and transfer workflow
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {paymentSubmittedState && activeOrder ? (
              <div className="space-y-4 py-2">
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-1.5">
                  <div className="text-sm font-semibold text-emerald-900">
                    Payment Proof Submitted — Pending Admin Verification
                  </div>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    Order <span className="font-mono-num font-semibold">{activeOrder.order_number}</span>{' '}
                    has been recorded. Our verification desk will confirm your transfer before
                    authorizing seller asset delivery.
                  </p>
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutOpen(false);
                      navigate({ page: 'buyer' });
                    }}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg"
                  >
                    Track Order in Buyer Portal
                  </button>
                </div>
              </div>
            ) : !activeOrder ? (
              <div className="space-y-5">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                  <div>
                    <div className="text-xs text-slate-500">Total Amount Due</div>
                    <div className="font-mono-num text-2xl font-bold text-slate-900 mt-0.5">
                      ${website.price.toLocaleString()}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500">
                    <div>Status on placement:</div>
                    <div className="text-amber-700 font-semibold">Awaiting Payment Proof</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Orders are never marked paid automatically. After placing your order, transfer the
                  exact amount via Bank Transfer, JazzCash, or Easypaisa and upload your payment
                  receipt for admin verification.
                </p>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setCheckoutOpen(false)}
                    className="px-4 py-2.5 text-sm text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateOrder}
                    disabled={submittingOrder}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
                  >
                    {submittingOrder ? 'Creating Order...' : 'Confirm & Proceed to Payment'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitPayment} className="space-y-4">
                <div className="flex items-center justify-between text-xs bg-slate-50 px-3.5 py-2.5 rounded-lg border border-slate-200">
                  <span className="text-slate-600">
                    Order: <strong className="font-mono-num text-slate-900">{activeOrder.order_number}</strong>
                  </span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    ${activeOrder.amount.toLocaleString()}
                  </span>
                </div>

                {/* Payment Method Selector */}
                <div>
                  <label className="block text-xs text-slate-600 mb-2">Select Payment Channel</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'bank_transfer', label: 'Bank Transfer' },
                      { id: 'jazzcash', label: 'JazzCash' },
                      { id: 'easypaisa', label: 'Easypaisa' },
                      { id: 'gateway_future', label: 'Card Gateway' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPayMethod(m.id as PaymentMethod)}
                        className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                          payMethod === m.id
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:text-slate-900'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Account Instructions */}
                {payMethod === 'gateway_future' ? (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                    Automated card checkout (Stripe/gateway) is architected for future activation.
                    Please select Bank Transfer, JazzCash, or Easypaisa to complete this order now.
                  </div>
                ) : (
                  instructions && (
                    <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-lg text-xs space-y-1.5">
                      {payMethod === 'bank_transfer' && (
                        <>
                          <div className="text-slate-600">
                            Bank: <span className="text-slate-900 font-semibold">{instructions.bank_name}</span>
                          </div>
                          <div className="text-slate-600">
                            Account Title:{' '}
                            <span className="text-slate-900 font-semibold">{instructions.bank_account_title}</span>
                          </div>
                          <div className="text-slate-600">
                            IBAN / Account:{' '}
                            <span className="font-mono-num text-emerald-800 font-semibold">{instructions.bank_iban}</span>
                          </div>
                        </>
                      )}
                      {payMethod === 'jazzcash' && (
                        <>
                          <div className="text-slate-600">
                            JazzCash Title:{' '}
                            <span className="text-slate-900 font-semibold">{instructions.jazzcash_title}</span>
                          </div>
                          <div className="text-slate-600">
                            Mobile Account:{' '}
                            <span className="font-mono-num text-emerald-800 font-semibold">{instructions.jazzcash_number}</span>
                          </div>
                        </>
                      )}
                      {payMethod === 'easypaisa' && (
                        <>
                          <div className="text-slate-600">
                            Easypaisa Title:{' '}
                            <span className="text-slate-900 font-semibold">{instructions.easypaisa_title}</span>
                          </div>
                          <div className="text-slate-600">
                            Mobile Account:{' '}
                            <span className="font-mono-num text-emerald-800 font-semibold">{instructions.easypaisa_number}</span>
                          </div>
                        </>
                      )}
                    </div>
                  )
                )}

                {payMethod !== 'gateway_future' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          Transaction ID / Reference
                        </label>
                        <input
                          type="text"
                          value={txRef}
                          onChange={(e) => setTxRef(e.target.value)}
                          required
                          placeholder="e.g. TID-9948271"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          Sender Account / Phone
                        </label>
                        <input
                          type="text"
                          value={senderAcc}
                          onChange={(e) => setSenderAcc(e.target.value)}
                          required
                          placeholder="Account name or 03XX-XXXXXXX"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-600 mb-1">
                        Upload Payment Receipt Screenshot
                      </label>
                      <label className="flex items-center justify-center gap-2 px-4 py-3 bg-slate-50 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-emerald-600 transition-colors text-xs text-slate-700">
                        <Upload className="w-4 h-4 text-emerald-600" />
                        {uploadingProof
                          ? 'Uploading receipt...'
                          : proofUrl
                            ? 'Receipt uploaded (click to replace)'
                            : 'Select PNG, JPG, or WEBP screenshot'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleProofUpload}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Notes (Optional)</label>
                      <input
                        type="text"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                        placeholder="Any transfer details for the verification desk"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900"
                      />
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setCheckoutOpen(false)}
                        className="px-4 py-2 text-sm text-slate-600"
                      >
                        Submit Later
                      </button>
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.97 }}
                        disabled={submittingOrder || uploadingProof}
                        className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-lg"
                      >
                        {submittingOrder ? 'Submitting...' : 'Submit Payment Proof'}
                      </motion.button>
                    </div>
                  </>
                )}
              </form>
            )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
