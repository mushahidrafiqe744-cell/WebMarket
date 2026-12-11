import { apiRequest, uploadImageFile } from './api';
import { isSupabaseClientConfigured } from './supabase/client';
import {
  probeSupabaseTables,
  sbAdminCreateCategory,
  sbAdminDeleteCategory,
  sbAdminDeleteListing,
  sbAdminDeleteReview,
  sbAdminSeedShowcase,
  sbAdminUpdateCategory,
  sbAdminUpdateListing,
  sbAdminUpdateReview,
  sbAdminUpdateSettings,
  sbAdminUpdateUser,
  sbAdminVerifyPayment,
  sbCheckAdminStatus,
  sbClaimAdminFromSession,
  sbClaimFirstAdmin,
  sbConfirmReceipt,
  sbCreateListing,
  sbCreateOrder,
  sbCreateReview,
  sbDeleteListing,
  sbDeliverOrder,
  sbForgotPassword,
  sbGetAdminOverview,
  sbGetBuyerOrders,
  sbGetFavorites,
  sbGetMessages,
  sbGetPaymentInstructions,
  sbGetSellerListings,
  sbGetSellerOrders,
  sbGetSiteInfo,
  sbGetWebsiteDetails,
  sbListWebsites,
  sbLogin,
  sbLogout,
  sbRegister,
  sbRegisterPasswordless,
  sbResendConfirmation,
  sbSendAdminMagicLink,
  sbSendMagicLink,
  sbSendMessage,
  sbSubmitPayment,
  sbToggleFavorite,
  sbUpdateListing,
  sbUpdatePassword,
  sbUpdateProfile,
  sbUploadImage,
  getEmailCooldownRemaining,
  StorageBucketName,
} from './supabase/dataService';
import {
  MessageRecord,
  OrderRecord,
  PaymentInstructions,
  PaymentMethod,
  PublicSiteInfo,
  ReviewRecord,
  SiteSettings,
  UserProfile,
  WebsiteListing,
} from '../types';

export const marketplace = {
  async isSupabaseLive(force = false): Promise<boolean> {
    return probeSupabaseTables(force);
  },

  async login(email: string, password: string): Promise<{ token: string; user: UserProfile }> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      return sbLogin(email, password);
    }
    return apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  async registerPasswordless(input: {
    full_name: string;
    email: string;
    role: 'buyer' | 'seller';
    company?: string;
  }): Promise<{ token?: string; user?: UserProfile; confirmationRequired?: boolean; email?: string; message?: string }> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      return sbRegisterPasswordless(input);
    }
    // Local fallback when Supabase env is absent
    return apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: { ...input, password: crypto.randomUUID() },
    });
  },

  async register(input: {
    full_name: string;
    email: string;
    password: string;
    role: 'buyer' | 'seller';
    company?: string;
  }): Promise<{ token?: string; user?: UserProfile; confirmationRequired?: boolean; message?: string }> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      return sbRegister(input);
    }
    return apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: input,
    });
  },

  async forgotPassword(email: string): Promise<{ message: string; isSupabaseRecovery: boolean }> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      const res = await sbForgotPassword(email);
      return { ...res, isSupabaseRecovery: true };
    }
    const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: { email },
    });
    return { ...res, isSupabaseRecovery: false };
  },

  async resetPasswordWithCode(email: string, code: string, newPassword: string): Promise<{ message: string }> {
    return apiRequest<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: { email, code, newPassword },
    });
  },

  async updateSupabasePassword(newPassword: string): Promise<{ message: string }> {
    return sbUpdatePassword(newPassword);
  },

  async logout(): Promise<void> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      await sbLogout();
    }
  },

  async checkAdminStatus(): Promise<{
    adminClaimed: boolean;
    envPasscodeConfigured: boolean;
    authorizedEmailConfigured?: boolean;
  }> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      return sbCheckAdminStatus();
    }
    return apiRequest('/api/auth/admin-status');
  },

  async resendConfirmation(email: string): Promise<{ message: string }> {
    return sbResendConfirmation(email);
  },

  async sendMagicLink(
    email: string,
    options?: {
      role?: 'buyer' | 'seller';
      full_name?: string;
      company?: string;
      shouldCreateUser?: boolean;
    }
  ): Promise<{ message: string; email: string }> {
    return sbSendMagicLink(email, options);
  },

  async sendAdminMagicLink(email: string): Promise<{ message: string; email: string }> {
    return sbSendAdminMagicLink(email);
  },

  getEmailCooldownRemaining(email: string, action = 'magiclink'): number {
    return getEmailCooldownRemaining(email, action);
  },

  async bootstrapAdmin(input: {
    full_name: string;
    email: string;
    password: string;
  }): Promise<{ token?: string; user?: UserProfile; confirmationRequired?: boolean; message?: string }> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      return sbClaimFirstAdmin(input);
    }
    return apiRequest('/api/admin/bootstrap', { method: 'POST', body: input });
  },

  async claimAdminFromSession(accessToken: string, fullName?: string): Promise<UserProfile> {
    return sbClaimAdminFromSession(accessToken, fullName);
  },

  async isAuthorizedAdminEmail(email: string): Promise<boolean> {
    try {
      const res = await fetch('/api/supabase/admin-precheck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      if (!res.ok) return false;
      const body = await res.json().catch(() => ({}));
      return Boolean(body?.allowed);
    } catch {
      return false;
    }
  },

  async claimAdminWithPasscode(input: {
    email: string;
    passcode: string;
    full_name?: string;
  }): Promise<{ token: string; user: UserProfile }> {
    return apiRequest('/api/admin/claim', { method: 'POST', body: input });
  },

  async updateProfile(
    userId: string,
    token: string,
    patch: { full_name?: string; company?: string; bio?: string; avatar_url?: string }
  ): Promise<UserProfile> {
    if (isSupabaseClientConfigured() || (await probeSupabaseTables())) {
      return sbUpdateProfile(userId, patch);
    }
    const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: patch,
      token,
    });
    return res.user;
  },

  async uploadImage(
    file: File,
    userId: string,
    token: string,
    bucket: StorageBucketName = 'website-images'
  ): Promise<string> {
    if (await probeSupabaseTables()) {
      return sbUploadImage(file, userId, bucket);
    }
    return uploadImageFile(file, token);
  },

  async getSiteInfo(): Promise<PublicSiteInfo> {
    if (await probeSupabaseTables()) {
      return sbGetSiteInfo();
    }
    return apiRequest<PublicSiteInfo>('/api/site-info');
  },

  async listWebsites(filters: {
    q?: string;
    category?: string;
    tech?: string;
    minPrice?: number;
    maxPrice?: number;
    sort?: string;
    featured?: boolean;
    trending?: boolean;
  }): Promise<WebsiteListing[]> {
    if (await probeSupabaseTables()) {
      return sbListWebsites(filters);
    }
    const params = new URLSearchParams();
    if (filters.q?.trim()) params.set('q', filters.q.trim());
    if (filters.category && filters.category !== 'all') params.set('category', filters.category);
    if (filters.tech && filters.tech !== 'All Technologies' && filters.tech !== 'all') {
      params.set('tech', filters.tech);
    }
    if (filters.minPrice && filters.minPrice > 0) params.set('minPrice', String(filters.minPrice));
    if (filters.maxPrice && filters.maxPrice > 0) params.set('maxPrice', String(filters.maxPrice));
    if (filters.sort) params.set('sort', filters.sort);
    if (filters.featured) params.set('featured', 'true');
    if (filters.trending) params.set('trending', 'true');
    const res = await apiRequest<{ websites: WebsiteListing[] }>(`/api/websites?${params.toString()}`);
    return res.websites || [];
  },

  async getWebsiteDetails(
    id: string,
    token: string | null
  ): Promise<{ website: WebsiteListing; reviews: ReviewRecord[] }> {
    if (await probeSupabaseTables()) {
      return sbGetWebsiteDetails(id);
    }
    return apiRequest(`/api/websites/${id}`, { token });
  },

  async createReview(
    websiteId: string,
    user: UserProfile,
    token: string,
    rating: number,
    comment: string
  ): Promise<ReviewRecord> {
    if (await probeSupabaseTables()) {
      return sbCreateReview(websiteId, user, rating, comment);
    }
    const res = await apiRequest<{ review: ReviewRecord }>(`/api/websites/${websiteId}/reviews`, {
      method: 'POST',
      body: { rating, comment },
      token,
    });
    return res.review;
  },

  async getFavorites(userId: string, token: string) {
    if (await probeSupabaseTables()) {
      return sbGetFavorites(userId);
    }
    return apiRequest<{ favoriteIds: string[]; websites: WebsiteListing[] }>('/api/favorites', {
      token,
    });
  },

  async toggleFavorite(userId: string, token: string, websiteId: string) {
    if (await probeSupabaseTables()) {
      return sbToggleFavorite(userId, websiteId);
    }
    return apiRequest<{ favorited: boolean }>('/api/favorites/toggle', {
      method: 'POST',
      body: { website_id: websiteId },
      token,
    });
  },

  async getMessages(token: string): Promise<MessageRecord[]> {
    if (await probeSupabaseTables()) {
      return sbGetMessages();
    }
    const res = await apiRequest<{ messages: MessageRecord[] }>('/api/messages', { token });
    return res.messages || [];
  },

  async sendMessage(
    senderId: string,
    token: string,
    payload: {
      recipient_id?: string;
      website_id?: string | null;
      order_id?: string | null;
      subject: string;
      body: string;
    }
  ): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbSendMessage(senderId, payload);
      return;
    }
    await apiRequest('/api/messages', { method: 'POST', body: payload, token });
  },

  async getSellerListings(sellerId: string, token: string): Promise<WebsiteListing[]> {
    if (await probeSupabaseTables()) {
      return sbGetSellerListings(sellerId);
    }
    const res = await apiRequest<{ listings: WebsiteListing[] }>('/api/seller/listings', { token });
    return res.listings || [];
  },

  async createListing(sellerId: string, token: string, payload: Partial<WebsiteListing>): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbCreateListing(sellerId, payload);
      return;
    }
    await apiRequest('/api/seller/listings', { method: 'POST', body: payload, token });
  },

  async updateListing(id: string, token: string, payload: Partial<WebsiteListing>): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbUpdateListing(id, payload);
      return;
    }
    await apiRequest(`/api/seller/listings/${id}`, { method: 'PATCH', body: payload, token });
  },

  async deleteListing(id: string, token: string): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbDeleteListing(id);
      return;
    }
    await apiRequest(`/api/seller/listings/${id}`, { method: 'DELETE', token });
  },

  async getSellerOrders(sellerId: string, token: string): Promise<OrderRecord[]> {
    if (await probeSupabaseTables()) {
      return sbGetSellerOrders(sellerId);
    }
    const res = await apiRequest<{ orders: OrderRecord[] }>('/api/seller/orders', { token });
    return res.orders || [];
  },

  async deliverOrder(
    orderId: string,
    token: string,
    delivery_url: string,
    delivery_notes: string
  ): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbDeliverOrder(orderId, delivery_url, delivery_notes);
      return;
    }
    await apiRequest(`/api/seller/orders/${orderId}/deliver`, {
      method: 'POST',
      body: { delivery_url, delivery_notes },
      token,
    });
  },

  async getBuyerOrders(buyerId: string, token: string): Promise<OrderRecord[]> {
    if (await probeSupabaseTables()) {
      return sbGetBuyerOrders(buyerId);
    }
    const res = await apiRequest<{ orders: OrderRecord[] }>('/api/orders', { token });
    return res.orders || [];
  },

  async getPaymentInstructions(token: string): Promise<PaymentInstructions> {
    if (await probeSupabaseTables()) {
      return sbGetPaymentInstructions();
    }
    return apiRequest<PaymentInstructions>('/api/payment-instructions', { token });
  },

  async createOrder(buyerId: string, token: string, websiteId: string): Promise<OrderRecord> {
    if (await probeSupabaseTables()) {
      return sbCreateOrder(buyerId, websiteId);
    }
    const res = await apiRequest<{ order: OrderRecord }>('/api/orders', {
      method: 'POST',
      body: { website_id: websiteId },
      token,
    });
    return res.order;
  },

  async submitPayment(
    buyerId: string,
    token: string,
    payload: {
      order_id: string;
      method: PaymentMethod;
      transaction_ref: string;
      sender_account: string;
      proof_url?: string;
      notes?: string;
    }
  ): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbSubmitPayment(buyerId, payload);
      return;
    }
    await apiRequest('/api/payments', { method: 'POST', body: payload, token });
  },

  async confirmReceipt(orderId: string, token: string): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbConfirmReceipt(orderId);
      return;
    }
    await apiRequest(`/api/orders/${orderId}/confirm-receipt`, { method: 'POST', token });
  },

  async getAdminOverview(token: string) {
    if (await probeSupabaseTables()) {
      return sbGetAdminOverview();
    }
    return apiRequest<Awaited<ReturnType<typeof sbGetAdminOverview>>>('/api/admin/overview', {
      token,
    });
  },

  async adminUpdateListing(id: string, token: string, patch: Record<string, unknown>): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminUpdateListing(id, patch);
      return;
    }
    await apiRequest(`/api/admin/listings/${id}`, { method: 'PATCH', body: patch, token });
  },

  async adminDeleteListing(id: string, token: string): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminDeleteListing(id);
      return;
    }
    await apiRequest(`/api/admin/listings/${id}`, { method: 'DELETE', token });
  },

  async adminVerifyPayment(
    adminId: string,
    token: string,
    paymentId: string,
    action: 'verify' | 'reject',
    adminNotes = ''
  ): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminVerifyPayment(adminId, paymentId, action, adminNotes);
      return;
    }
    await apiRequest(`/api/admin/payments/${paymentId}/verify`, {
      method: 'PATCH',
      body: { action, admin_notes: adminNotes },
      token,
    });
  },

  async adminUpdateUser(id: string, token: string, patch: Record<string, unknown>): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminUpdateUser(id, patch);
      return;
    }
    await apiRequest(`/api/admin/users/${id}`, { method: 'PATCH', body: patch, token });
  },

  async adminCreateCategory(token: string, name: string, description: string): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminCreateCategory(name, description);
      return;
    }
    await apiRequest('/api/admin/categories', {
      method: 'POST',
      body: { name, description },
      token,
    });
  },

  async adminUpdateCategory(
    id: string,
    token: string,
    name: string,
    description: string
  ): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminUpdateCategory(id, name, description);
      return;
    }
    await apiRequest(`/api/admin/categories/${id}`, {
      method: 'PATCH',
      body: { name, description },
      token,
    });
  },

  async adminDeleteCategory(id: string, token: string): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminDeleteCategory(id);
      return;
    }
    await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE', token });
  },

  async adminUpdateReview(id: string, token: string, approved: boolean): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminUpdateReview(id, approved);
      return;
    }
    await apiRequest(`/api/admin/reviews/${id}`, {
      method: 'PATCH',
      body: { approved },
      token,
    });
  },

  async adminDeleteReview(id: string, token: string): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminDeleteReview(id);
      return;
    }
    await apiRequest(`/api/admin/reviews/${id}`, { method: 'DELETE', token });
  },

  async adminUpdateSettings(token: string, patch: Partial<SiteSettings>): Promise<void> {
    if (await probeSupabaseTables()) {
      await sbAdminUpdateSettings(patch);
      return;
    }
    await apiRequest('/api/admin/settings', { method: 'PATCH', body: patch, token });
  },

  async adminSeedSupabaseShowcase(adminId: string): Promise<number> {
    return sbAdminSeedShowcase(adminId);
  },
};
