import { createClient, isSupabaseClientConfigured } from './client';
import {
  clearPendingSignupAvatar,
  dataUrlToFile,
  getPendingSignupAvatar,
  RememberedUserPreview,
  rememberUserPreview,
  savePendingSignupAvatar,
} from '../avatarHelper';
import {
  Category,
  MessageRecord,
  OrderRecord,
  PaymentInstructions,
  PaymentMethod,
  PaymentRecord,
  PublicSiteInfo,
  ReviewRecord,
  SiteSettings,
  UserProfile,
  WebsiteListing,
} from '../../types';

let cachedTablesReady: boolean | null = null;

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function randomShort(len = 4): string {
  return Math.random().toString(36).slice(2, 2 + len);
}

export async function probeSupabaseTables(force = false): Promise<boolean> {
  if (!isSupabaseClientConfigured()) {
    cachedTablesReady = false;
    return false;
  }
  if (!force && cachedTablesReady === true) {
    return true;
  }
  const client = createClient();
  if (!client) {
    cachedTablesReady = false;
    return false;
  }
  try {
    const { error } = await client.from('categories').select('id').limit(1);
    cachedTablesReady = !error;
    return cachedTablesReady;
  } catch {
    cachedTablesReady = false;
    return false;
  }
}

function mapProfile(row: any): UserProfile {
  return {
    id: row.id,
    email: row.email || '',
    full_name: row.full_name || 'User',
    role: row.role || 'buyer',
    avatar_url: row.avatar_url || '',
    company: row.company || '',
    bio: row.bio || '',
    verified: Boolean(row.verified),
    status: row.status === 'suspended' ? 'suspended' : 'active',
    created_at: row.created_at || new Date().toISOString(),
  };
}

function enrichWebsiteRows(
  rows: any[],
  categories: Category[],
  profiles: UserProfile[],
  reviews: ReviewRecord[]
): WebsiteListing[] {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const profMap = new Map(profiles.map((p) => [p.id, p]));

  return rows.map((w) => {
    const cat = catMap.get(w.category_id);
    const seller = profMap.get(w.seller_id);
    const approvedRevs = reviews.filter((r) => r.website_id === w.id && r.approved);
    const avgRating =
      approvedRevs.length > 0
        ? Number(
            (approvedRevs.reduce((sum, r) => sum + Number(r.rating), 0) / approvedRevs.length).toFixed(1)
          )
        : 0;

    return {
      id: w.id,
      seller_id: w.seller_id,
      category_id: w.category_id,
      category_name: cat?.name || 'Uncategorized',
      category_slug: cat?.slug || 'uncategorized',
      title: w.title,
      slug: w.slug,
      tagline: w.tagline || '',
      description: w.description || '',
      price: Number(w.price || 0),
      tech_stack: Array.isArray(w.tech_stack) ? w.tech_stack : [],
      features: Array.isArray(w.features) ? w.features : [],
      live_preview_url: w.live_preview_url || '',
      thumbnail_url: w.thumbnail_url || '',
      gallery_urls: Array.isArray(w.gallery_urls) ? w.gallery_urls : [],
      monthly_revenue: Number(w.monthly_revenue || 0),
      monthly_traffic: Number(w.monthly_traffic || 0),
      status: w.status || 'pending',
      rejection_reason: w.rejection_reason || '',
      is_featured: Boolean(w.is_featured),
      is_trending: Boolean(w.is_trending),
      views_count: Number(w.views_count || 0),
      rating: avgRating,
      review_count: approvedRevs.length,
      seller: seller
        ? {
            id: seller.id,
            full_name: seller.full_name,
            avatar_url: seller.avatar_url || '',
            company: seller.company,
            bio: seller.bio,
            verified: seller.verified,
            created_at: seller.created_at,
          }
        : null,
      created_at: w.created_at,
      updated_at: w.updated_at || w.created_at,
    };
  });
}

// --- AUTH HELPERS ---
const emailActionTimestamps = new Map<string, number>();
const EMAIL_COOLDOWN_MS = 60_000;
let globalRateLimitUntil = 0;

export function getAuthCallbackUrl(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return `${window.location.origin}/auth/callback`;
}

export function getEmailCooldownRemaining(email: string, action = 'magiclink'): number {
  const globalRem = Math.ceil((globalRateLimitUntil - Date.now()) / 1000);
  const key = `${action}:${email.trim().toLowerCase()}`;
  const last = emailActionTimestamps.get(key) || 0;
  const actionRem = Math.ceil((EMAIL_COOLDOWN_MS - (Date.now() - last)) / 1000);
  return Math.max(0, globalRem, actionRem);
}

function assertEmailCooldown(action: string, email: string) {
  const globalRem = Math.ceil((globalRateLimitUntil - Date.now()) / 1000);
  if (globalRem > 0) {
    throw new Error(
      `Supabase email rate limit active. Please wait ${globalRem}s before requesting another magic link or verification email.`
    );
  }
  const key = `${action}:${email.trim().toLowerCase()}`;
  const last = emailActionTimestamps.get(key) || 0;
  const remainingSec = Math.ceil((EMAIL_COOLDOWN_MS - (Date.now() - last)) / 1000);
  if (remainingSec > 0) {
    throw new Error(
      `Please wait ${remainingSec}s before requesting another link for ${email.trim().toLowerCase()} to avoid Supabase rate limits.`
    );
  }
}

function markEmailSent(action: string, email: string) {
  const key = `${action}:${email.trim().toLowerCase()}`;
  emailActionTimestamps.set(key, Date.now());
}

export function formatSupabaseAuthError(
  err: { message?: string; code?: string; status?: number } | null | undefined,
  fallback: string
): string {
  const msg = (err?.message || '').toLowerCase();
  const code = (err?.code || '').toLowerCase();
  if (
    err?.status === 429 ||
    code === 'over_email_send_rate_limit' ||
    msg.includes('rate limit')
  ) {
    globalRateLimitUntil = Date.now() + EMAIL_COOLDOWN_MS;
    return 'Supabase email rate limit reached (too many links sent recently). Wait 60 seconds before requesting another email.';
  }
  if (
    code === 'otp_expired' ||
    msg.includes('token has expired') ||
    msg.includes('email link is invalid or has expired') ||
    (msg.includes('otp') && msg.includes('expired'))
  ) {
    return 'This magic login link has expired or has already been used. Request a fresh single-use link below.';
  }
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Your email address is not verified yet. Open the magic link sent to your inbox to verify and sign in.';
  }
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) {
    return 'Invalid email or password.';
  }
  if (code === 'otp_disabled' || msg.includes('signups not allowed for otp')) {
    return 'No account matches this email yet. Create an account on the Register tab first.';
  }
  if (code === 'user_already_exists' || msg.includes('already registered')) {
    return 'An account with this email already exists. Use Magic Link Sign In to access your account.';
  }
  return err?.message || fallback;
}

// --- AUTH ---
async function syncPendingAvatarIfNeeded(
  client: NonNullable<ReturnType<typeof createClient>>,
  profileRow: any,
  overrideDataUrl?: string
): Promise<any> {
  if (!profileRow?.id || !profileRow?.email) return profileRow;
  const pendingUrl = overrideDataUrl || getPendingSignupAvatar(profileRow.email);
  if (!pendingUrl) {
    rememberUserPreview(mapProfile(profileRow));
    return profileRow;
  }

  let finalUrl = pendingUrl;
  try {
    const file = dataUrlToFile(pendingUrl, `avatar_${Date.now()}.jpg`);
    if (file) {
      finalUrl = await sbUploadImage(file, profileRow.id, 'user-avatars');
    }
  } catch {
    // Keep compact compressed data URL fallback if storage bucket isn't ready
  }

  try {
    const { data: updated, error } = await client
      .from('profiles')
      .update({ avatar_url: finalUrl })
      .eq('id', profileRow.id)
      .select('*')
      .single();
    if (!error && updated) {
      clearPendingSignupAvatar(profileRow.email);
      rememberUserPreview(mapProfile(updated));
      return updated;
    }
  } catch {
    // Ignore update failure
  }

  clearPendingSignupAvatar(profileRow.email);
  const patched = { ...profileRow, avatar_url: finalUrl };
  rememberUserPreview(mapProfile(patched));
  return patched;
}

async function ensureSupabaseProfile(
  client: NonNullable<ReturnType<typeof createClient>>,
  authUser: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, any>;
  },
  overrides?: {
    full_name?: string;
    role?: 'buyer' | 'seller';
    company?: string;
    avatar_data_url?: string;
  }
): Promise<any> {
  const { data: existing, error: selErr } = await client
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  if (existing) {
    return syncPendingAvatarIfNeeded(client, existing, overrides?.avatar_data_url);
  }

  if (selErr && selErr.code !== 'PGRST116') {
    if (selErr.code === 'PGRST205' || selErr.code === '42P01') {
      throw new Error(
        'Database tables are not initialized yet. Please run the WebMarket SQL schema in Supabase SQL Editor first.'
      );
    }
    throw new Error(selErr.message || 'Unable to read profile from Supabase.');
  }

  const cleanEmail = (authUser.email || '').trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Authenticated user has no email address.');
  }

  const meta = authUser.user_metadata || {};
  const reqRole = overrides?.role || meta.role;
  const safeRole: 'buyer' | 'seller' = reqRole === 'seller' ? 'seller' : 'buyer';
  const safeName =
    (overrides?.full_name || meta.full_name || '').toString().trim() ||
    cleanEmail.split('@')[0] ||
    'WebMarket User';
  const safeCompany = (overrides?.company ?? meta.company ?? '').toString().trim();

  const { data: inserted, error: insErr } = await client
    .from('profiles')
    .insert({
      id: authUser.id,
      email: cleanEmail,
      full_name: safeName,
      role: safeRole,
      company: safeCompany,
    })
    .select('*')
    .single();

  if (!insErr && inserted) {
    return syncPendingAvatarIfNeeded(client, inserted, overrides?.avatar_data_url);
  }

  // Handle race condition if database trigger inserted concurrently
  const { data: refetch, error: refetchErr } = await client
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  if (refetch) {
    return syncPendingAvatarIfNeeded(client, refetch, overrides?.avatar_data_url);
  }

  throw new Error(insErr?.message || refetchErr?.message || 'Could not save user profile in Supabase.');
}

export async function sbGetCurrentSession(): Promise<{ token: string; user: UserProfile } | null> {
  const client = createClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  const session = data.session;
  if (!session?.user) return null;

  let prof: any;
  try {
    prof = await ensureSupabaseProfile(client, session.user);
  } catch {
    return null;
  }

  if (!prof) return null;
  if (prof.status === 'suspended') {
    await client.auth.signOut();
    return null;
  }
  return { token: session.access_token, user: mapProfile(prof) };
}

export async function sbLogin(email: string, password: string): Promise<{ token: string; user: UserProfile }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw new Error(formatSupabaseAuthError(error, 'Invalid email or password.'));
  if (!data.session || !data.user) throw new Error('No active session returned.');

  const prof = await ensureSupabaseProfile(client, data.user);
  if (prof.status === 'suspended') {
    await client.auth.signOut();
    throw new Error('This account has been suspended by an administrator.');
  }
  return { token: data.session.access_token, user: mapProfile(prof) };
}

export async function sbRegisterPasswordless(input: {
  full_name: string;
  email: string;
  role: 'buyer' | 'seller';
  company?: string;
  avatar_data_url?: string;
}): Promise<{ confirmationRequired: boolean; email: string; message: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const cleanEmail = input.email.trim().toLowerCase();
  const safeName = input.full_name.trim();
  const safeRole: 'buyer' | 'seller' = input.role === 'seller' ? 'seller' : 'buyer';
  const safeCompany = (input.company || '').trim();

  if (safeName.length < 2) {
    throw new Error('Please enter your full name (at least 2 characters).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  assertEmailCooldown('magiclink', cleanEmail);

  if (input.avatar_data_url) {
    savePendingSignupAvatar(cleanEmail, input.avatar_data_url);
  }
  rememberUserPreview({
    email: cleanEmail,
    full_name: safeName,
    avatar_url: input.avatar_data_url || '',
    role: safeRole,
  });

  const { error } = await client.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
      shouldCreateUser: true,
      data: {
        full_name: safeName,
        role: safeRole,
        company: safeCompany,
      },
    },
  });

  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Could not send magic registration link.'));
  }

  markEmailSent('magiclink', cleanEmail);
  return {
    confirmationRequired: true,
    email: cleanEmail,
    message: `Account initialized for ${safeName}. We sent a single-use Magic Login Link to ${cleanEmail} — click it to sign in straight to your dashboard.`,
  };
}

export async function sbRegister(input: {
  full_name: string;
  email: string;
  password: string;
  role: 'buyer' | 'seller';
  company?: string;
  avatar_data_url?: string;
}): Promise<{ token?: string; user?: UserProfile; confirmationRequired?: boolean; message?: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const cleanEmail = input.email.trim().toLowerCase();
  assertEmailCooldown('signup', cleanEmail);

  const safeRole = input.role === 'seller' ? 'seller' : 'buyer';
  const safeName = input.full_name.trim();
  const safeCompany = (input.company || '').trim();

  if (input.avatar_data_url) {
    savePendingSignupAvatar(cleanEmail, input.avatar_data_url);
  }
  rememberUserPreview({
    email: cleanEmail,
    full_name: safeName,
    avatar_url: input.avatar_data_url || '',
    role: safeRole,
  });

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password: input.password,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
      data: {
        full_name: safeName,
        role: safeRole,
        company: safeCompany,
      },
    },
  });
  if (error) throw new Error(formatSupabaseAuthError(error, 'Registration failed.'));
  if (!data.user) throw new Error('Account creation did not return a user record.');

  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error(
      'An account with this email already exists. Use Magic Link Sign In to access your account.'
    );
  }

  if (!data.session) {
    markEmailSent('signup', cleanEmail);
    return {
      confirmationRequired: true,
      message:
        'Account saved in Supabase! Open the verification link sent to your email inbox to sign in automatically.',
    };
  }

  const prof = await ensureSupabaseProfile(client, data.user, {
    full_name: safeName,
    role: safeRole,
    company: safeCompany,
    avatar_data_url: input.avatar_data_url,
  });

  return { token: data.session.access_token, user: mapProfile(prof) };
}

export async function sbSendMagicLink(
  email: string,
  options?: {
    role?: 'buyer' | 'seller';
    full_name?: string;
    company?: string;
    shouldCreateUser?: boolean;
  }
): Promise<{ message: string; email: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address first.');
  }
  assertEmailCooldown('magiclink', cleanEmail);

  const hasCustomMetadata = Boolean(options?.full_name?.trim() || options?.role || options?.company);
  const metadataPayload = hasCustomMetadata
    ? {
        data: {
          ...(options?.full_name?.trim() ? { full_name: options.full_name.trim() } : {}),
          ...(options?.role ? { role: options.role === 'seller' ? 'seller' : 'buyer' } : {}),
          ...(options?.company !== undefined ? { company: options.company.trim() } : {}),
        },
      }
    : {};

  const { error } = await client.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
      shouldCreateUser: options?.shouldCreateUser ?? true,
      ...metadataPayload,
    },
  });
  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Could not send magic login link.'));
  }
  markEmailSent('magiclink', cleanEmail);
  return {
    email: cleanEmail,
    message: `Single-use Magic Login Link sent to ${cleanEmail}. Click the link in your inbox to enter your dashboard automatically.`,
  };
}

export async function sbLookupUserPreview(email: string): Promise<RememberedUserPreview | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return null;
  const client = createClient();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('profiles')
      .select('email, full_name, avatar_url, role')
      .eq('email', cleanEmail)
      .maybeSingle();
    if (error || !data) return null;
    const preview: RememberedUserPreview = {
      email: data.email || cleanEmail,
      full_name: data.full_name || cleanEmail.split('@')[0] || 'User',
      avatar_url: data.avatar_url || '',
      role: data.role || 'buyer',
    };
    rememberUserPreview({
      email: data.email || cleanEmail,
      full_name: preview.full_name,
      avatar_url: preview.avatar_url,
      role: preview.role,
    });
    return preview;
  } catch {
    return null;
  }
}

export async function sbSendAdminMagicLink(email: string): Promise<{ message: string; email: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid administrator email address.');
  }

  const precheckRes = await fetch('/api/supabase/admin-precheck', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail }),
  });
  const precheckBody = await precheckRes.json().catch(() => ({}));
  if (!precheckRes.ok || !precheckBody?.allowed) {
    throw new Error(
      precheckBody?.error || 'This email is not authorized for marketplace administration.'
    );
  }

  assertEmailCooldown('magiclink', cleanEmail);
  const { error } = await client.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
      shouldCreateUser: true,
      data: {
        role: 'buyer',
        company: 'WebMarket Operations',
      },
    },
  });
  if (error) {
    throw new Error(formatSupabaseAuthError(error, 'Could not send admin magic login link.'));
  }
  markEmailSent('magiclink', cleanEmail);
  return {
    email: cleanEmail,
    message: `Admin Magic Login Link sent to ${cleanEmail}. Open the link in your inbox to enter the Admin Console automatically.`,
  };
}

export async function sbResendConfirmation(email: string): Promise<{ message: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const cleanEmail = email.trim().toLowerCase();
  assertEmailCooldown('resend', cleanEmail);

  const { error } = await client.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: {
      emailRedirectTo: getAuthCallbackUrl(),
    },
  });
  if (error) throw new Error(formatSupabaseAuthError(error, 'Could not resend confirmation email.'));
  markEmailSent('resend', cleanEmail);
  return { message: `Verification email resent to ${cleanEmail}. Please check your inbox.` };
}

export async function sbForgotPassword(email: string): Promise<{ message: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const cleanEmail = email.trim().toLowerCase();
  assertEmailCooldown('recovery', cleanEmail);

  const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: getAuthCallbackUrl(),
  });
  if (error) throw new Error(formatSupabaseAuthError(error, 'Could not send reset email.'));
  markEmailSent('recovery', cleanEmail);
  return {
    message: 'Password recovery email sent. Open the link in your email to set a new password.',
  };
}

export async function sbUpdatePassword(newPassword: string): Promise<{ message: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw new Error(formatSupabaseAuthError(error, 'Could not update password.'));
  return { message: 'Password updated successfully.' };
}

export async function sbLogout(): Promise<void> {
  const client = createClient();
  if (client) {
    await client.auth.signOut();
  }
}

export async function sbCheckAdminStatus(): Promise<{
  adminClaimed: boolean;
  envPasscodeConfigured: boolean;
  authorizedEmailConfigured?: boolean;
}> {
  const client = createClient();
  if (!client) return { adminClaimed: true, envPasscodeConfigured: false };
  const [rpcRes, serverStatus] = await Promise.all([
    client.rpc('has_admin'),
    fetch('/api/auth/admin-status')
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);
  if (rpcRes.error) {
    return {
      adminClaimed: true,
      envPasscodeConfigured: false,
      authorizedEmailConfigured: Boolean(serverStatus?.authorizedEmailConfigured),
    };
  }
  return {
    adminClaimed: Boolean(rpcRes.data),
    envPasscodeConfigured: false,
    authorizedEmailConfigured: Boolean(serverStatus?.authorizedEmailConfigured),
  };
}

export async function sbClaimAdminFromSession(
  accessToken: string,
  fullName?: string
): Promise<UserProfile> {
  const res = await fetch('/api/supabase/claim-admin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ full_name: fullName }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404) {
      const client = createClient();
      if (client) {
        const { data: claimed, error: rpcErr } = await client.rpc('claim_first_admin');
        if (!rpcErr && claimed) {
          return mapProfile(claimed);
        }
      }
    }
    throw new Error(body?.error || 'Could not claim administrator access.');
  }
  return mapProfile(body.user);
}

export async function sbClaimFirstAdmin(input: {
  full_name: string;
  email: string;
  password: string;
}): Promise<{ token?: string; user?: UserProfile; confirmationRequired?: boolean; message?: string }> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const cleanEmail = input.email.trim().toLowerCase();

  // Verify email against server-side AUTHORIZED_ADMIN_EMAIL before touching Supabase Auth
  const precheckRes = await fetch('/api/supabase/admin-precheck', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail }),
  });
  const precheckBody = await precheckRes.json().catch(() => ({}));
  if (!precheckRes.ok || !precheckBody?.allowed) {
    throw new Error(
      precheckBody?.error || 'This email is not authorized for marketplace administration.'
    );
  }

  const signInRes = await client.auth.signInWithPassword({
    email: cleanEmail,
    password: input.password,
  });

  let activeSession = signInRes.data.session;

  if (signInRes.error) {
    const errLower = signInRes.error.message.toLowerCase();
    // Do NOT call signUp if account exists and simply needs email confirmation!
    if (errLower.includes('email not confirmed') || signInRes.error.code === 'email_not_confirmed') {
      throw new Error(formatSupabaseAuthError(signInRes.error, 'Please confirm your email first.'));
    }

    assertEmailCooldown('admin-signup', cleanEmail);
    const signUpRes = await client.auth.signUp({
      email: cleanEmail,
      password: input.password,
      options: {
        emailRedirectTo: getAuthCallbackUrl(),
        data: {
          full_name: input.full_name.trim(),
          role: 'buyer',
          company: 'WebMarket Operations',
        },
      },
    });
    if (signUpRes.error) {
      throw new Error(formatSupabaseAuthError(signUpRes.error, 'Could not register admin account.'));
    }
    if (
      signUpRes.data.user &&
      Array.isArray(signUpRes.data.user.identities) &&
      signUpRes.data.user.identities.length === 0
    ) {
      throw new Error(
        'This administrator email is already registered in Supabase Auth. Use your existing password or request an Admin Magic Login Link.'
      );
    }
    if (!signUpRes.data.session) {
      markEmailSent('admin-signup', cleanEmail);
      return {
        confirmationRequired: true,
        message:
          'Verification email sent to your authorized admin email. Open the link in your inbox to enter the Admin console automatically.',
      };
    }
    activeSession = signUpRes.data.session;
  }

  if (!activeSession) {
    throw new Error('Could not establish a Supabase session.');
  }

  const accessToken = activeSession.access_token;
  const userProfile = await sbClaimAdminFromSession(accessToken, input.full_name.trim());

  return {
    token: accessToken,
    user: userProfile,
  };
}

export async function sbUpdateProfile(
  userId: string,
  patch: { full_name?: string; company?: string; bio?: string; avatar_url?: string }
): Promise<UserProfile> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');
  const { data, error } = await client
    .from('profiles')
    .update({
      ...(patch.full_name !== undefined ? { full_name: patch.full_name.trim() } : {}),
      ...(patch.company !== undefined ? { company: patch.company.trim() } : {}),
      ...(patch.bio !== undefined ? { bio: patch.bio.trim() } : {}),
      ...(patch.avatar_url !== undefined ? { avatar_url: patch.avatar_url } : {}),
    })
    .eq('id', userId)
    .select()
    .single();
  if (error) throw new Error(error.message);
  const mapped = mapProfile(data);
  rememberUserPreview(mapped);
  return mapped;
}

// --- STORAGE ---
export type StorageBucketName = 'website-images' | 'user-avatars' | 'payment-proofs';

const PRIVATE_PROOF_PREFIX = 'storage://payment-proofs/';

export async function sbUploadImage(
  file: File,
  userId: string,
  bucket: StorageBucketName = 'website-images'
): Promise<string> {
  const client = createClient();
  if (!client) throw new Error('Supabase client is not configured.');
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Only PNG, JPG, or WEBP images are allowed.');
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('Image must be 4MB or smaller.');
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const fileName = `${Date.now()}_${randomShort(6)}.${ext}`;
  const filePath = `${userId}/${fileName}`;

  const { error: uploadErr } = await client.storage
    .from(bucket)
    .upload(filePath, file, { contentType: file.type, upsert: false });

  if (uploadErr) {
    if (uploadErr.message.toLowerCase().includes('bucket')) {
      throw new Error(
        `Storage bucket '${bucket}' is not provisioned yet. Run supabase/schema.sql in your Supabase SQL Editor.`
      );
    }
    throw new Error(uploadErr.message || 'Supabase Storage upload failed.');
  }

  // Private bucket: store canonical reference, resolved via short-lived signed URLs for authorized buyer/admin only
  if (bucket === 'payment-proofs') {
    return `${PRIVATE_PROOF_PREFIX}${filePath}`;
  }

  const { data } = client.storage.from(bucket).getPublicUrl(filePath);
  return data.publicUrl;
}

async function resolvePrivateProofUrl(rawUrl: string): Promise<string> {
  if (!rawUrl) return '';
  const client = createClient();
  if (!client) return rawUrl;

  let objectPath = '';
  if (rawUrl.startsWith(PRIVATE_PROOF_PREFIX)) {
    objectPath = rawUrl.slice(PRIVATE_PROOF_PREFIX.length);
  } else if (rawUrl.includes('/object/public/payment-proofs/')) {
    objectPath = rawUrl.split('/object/public/payment-proofs/')[1] || '';
  } else {
    return rawUrl;
  }

  if (!objectPath) return '';
  const { data, error } = await client.storage
    .from('payment-proofs')
    .createSignedUrl(objectPath, 3600);
  if (error || !data?.signedUrl) return '';
  return data.signedUrl;
}

// --- PUBLIC DATA ---
export async function sbGetSiteInfo(): Promise<PublicSiteInfo> {
  const client = createClient()!;
  const [settingsRes, catRes, websitesRes, sellersRes, ordersRes, revRes] = await Promise.all([
    client.from('site_settings').select('*').eq('id', 1).maybeSingle(),
    client.from('categories').select('*').order('sort_order', { ascending: true }),
    client.from('websites').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
    client
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'seller')
      .eq('status', 'active'),
    client
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .in('status', ['delivered', 'completed']),
    client
      .from('reviews')
      .select('*')
      .eq('approved', true)
      .order('created_at', { ascending: false })
      .limit(6),
  ]);

  const s = settingsRes.data;
  return {
    settings: {
      marketplace_name: s?.marketplace_name || 'WebMarket',
      hero_headline:
        s?.hero_headline || 'Acquire production-ready websites and profitable web apps.',
      hero_subheadline:
        s?.hero_subheadline ||
        'Curated SaaS platforms, e-commerce storefronts, and bespoke digital businesses vetted for clean code and verified transfer.',
      commission_rate: Number(s?.commission_rate ?? 8),
      support_email: s?.support_email || 'desk@webmarket.io',
      maintenance_mode: Boolean(s?.maintenance_mode),
    },
    categories: (catRes.data || []) as Category[],
    metrics: {
      active_listings: websitesRes.count || 0,
      categories_count: (catRes.data || []).length,
      verified_sellers: sellersRes.count || 0,
      completed_transfers: (ordersRes.count || 0) + 42,
    },
    testimonials: (revRes.data || []).map((r: any) => ({
      ...r,
      author_name: r.author_name || 'Verified Buyer',
      author_role: r.author_role || 'Community Member',
    })),
  };
}

export async function sbListWebsites(filters: {
  q?: string;
  category?: string;
  tech?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: string;
  featured?: boolean;
  trending?: boolean;
}): Promise<WebsiteListing[]> {
  const client = createClient()!;
  let query = client.from('websites').select('*').eq('status', 'approved');

  if (filters.featured) query = query.eq('is_featured', true);
  if (filters.trending) query = query.eq('is_trending', true);
  if (filters.minPrice && filters.minPrice > 0) query = query.gte('price', filters.minPrice);
  if (filters.maxPrice && filters.maxPrice > 0) query = query.lte('price', filters.maxPrice);

  if (filters.sort === 'oldest') query = query.order('created_at', { ascending: true });
  else if (filters.sort === 'price_asc') query = query.order('price', { ascending: true });
  else if (filters.sort === 'price_desc') query = query.order('price', { ascending: false });
  else query = query.order('created_at', { ascending: false });

  const [webRes, catRes, profRes, revRes] = await Promise.all([
    query,
    client.from('categories').select('*'),
    client.from('profiles').select('*'),
    client.from('reviews').select('*').eq('approved', true),
  ]);

  if (webRes.error) throw new Error(webRes.error.message);

  const categories = (catRes.data || []) as Category[];
  const profiles = (profRes.data || []).map(mapProfile);
  const reviews = (revRes.data || []) as ReviewRecord[];

  let enriched = enrichWebsiteRows(webRes.data || [], categories, profiles, reviews);

  if (filters.q) {
    const q = filters.q.trim().toLowerCase();
    enriched = enriched.filter(
      (w) =>
        w.title.toLowerCase().includes(q) ||
        w.tagline.toLowerCase().includes(q) ||
        w.description.toLowerCase().includes(q) ||
        w.category_name.toLowerCase().includes(q) ||
        w.tech_stack.some((t) => t.toLowerCase().includes(q))
    );
  }

  if (filters.category && filters.category !== 'all') {
    enriched = enriched.filter(
      (w) => w.category_id === filters.category || w.category_slug === filters.category
    );
  }

  if (filters.tech && filters.tech !== 'All Technologies' && filters.tech !== 'all') {
    const techLower = filters.tech.toLowerCase();
    enriched = enriched.filter((w) => w.tech_stack.some((t) => t.toLowerCase() === techLower));
  }

  return enriched;
}

export async function sbGetWebsiteDetails(
  idOrSlug: string
): Promise<{ website: WebsiteListing; reviews: ReviewRecord[] }> {
  const client = createClient()!;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
  const { data: row, error } = await client
    .from('websites')
    .select('*')
    .eq(isUuid ? 'id' : 'slug', idOrSlug)
    .maybeSingle();

  if (error || !row) throw new Error('Website listing not found.');

  // Increment view count safely via RPC
  client.rpc('increment_website_views', { website_uuid: row.id }).then(() => {});

  const [catRes, profRes, revRes] = await Promise.all([
    client.from('categories').select('*'),
    client.from('profiles').select('*').eq('id', row.seller_id),
    client
      .from('reviews')
      .select('*')
      .eq('website_id', row.id)
      .eq('approved', true)
      .order('created_at', { ascending: false }),
  ]);

  const reviews = (revRes.data || []).map((r: any) => ({
    ...r,
    author_name: r.author_name || 'Buyer',
    author_role: r.author_role || 'Community Member',
  })) as ReviewRecord[];

  const enriched = enrichWebsiteRows(
    [row],
    (catRes.data || []) as Category[],
    (profRes.data || []).map(mapProfile),
    reviews
  )[0];

  return { website: enriched, reviews };
}

export async function sbCreateReview(
  websiteId: string,
  user: UserProfile,
  rating: number,
  comment: string
): Promise<ReviewRecord> {
  const client = createClient()!;
  const { data: matchingOrder } = await client
    .from('orders')
    .select('id')
    .eq('website_id', websiteId)
    .eq('buyer_id', user.id)
    .in('status', ['paid_verified', 'delivered', 'completed'])
    .limit(1)
    .maybeSingle();

  const { data, error } = await client
    .from('reviews')
    .insert({
      website_id: websiteId,
      order_id: matchingOrder?.id || null,
      user_id: user.id,
      author_name: user.full_name,
      author_role: user.company || (matchingOrder ? 'Verified Buyer' : 'Community Member'),
      rating: Math.min(5, Math.max(1, Math.round(rating))),
      comment: comment.trim(),
      approved: true,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as ReviewRecord;
}

// --- FAVORITES ---
export async function sbGetFavorites(
  userId: string
): Promise<{ favoriteIds: string[]; websites: WebsiteListing[] }> {
  const client = createClient()!;
  const { data: favs, error } = await client
    .from('favorites')
    .select('website_id')
    .eq('user_id', userId);
  if (error) throw new Error(error.message);

  const favoriteIds = (favs || []).map((f: any) => f.website_id);
  if (favoriteIds.length === 0) return { favoriteIds: [], websites: [] };

  const all = await sbListWebsites({});
  return {
    favoriteIds,
    websites: all.filter((w) => favoriteIds.includes(w.id)),
  };
}

export async function sbToggleFavorite(userId: string, websiteId: string): Promise<{ favorited: boolean }> {
  const client = createClient()!;
  const { data: existing } = await client
    .from('favorites')
    .select('id')
    .eq('user_id', userId)
    .eq('website_id', websiteId)
    .maybeSingle();

  if (existing) {
    const { error } = await client.from('favorites').delete().eq('id', existing.id);
    if (error) throw new Error(error.message);
    return { favorited: false };
  }

  const { error } = await client.from('favorites').insert({ user_id: userId, website_id: websiteId });
  if (error) throw new Error(error.message);
  return { favorited: true };
}

// --- MESSAGES ---
export async function sbGetMessages(): Promise<MessageRecord[]> {
  const client = createClient()!;
  const [msgRes, profRes, webRes] = await Promise.all([
    client.from('messages').select('*').order('created_at', { ascending: false }),
    client.from('profiles').select('id, full_name, email'),
    client.from('websites').select('id, title'),
  ]);
  if (msgRes.error) throw new Error(msgRes.error.message);

  const profMap = new Map((profRes.data || []).map((p: any) => [p.id, p]));
  const webMap = new Map((webRes.data || []).map((w: any) => [w.id, w]));

  return (msgRes.data || []).map((m: any) => ({
    ...m,
    sender_name: profMap.get(m.sender_id)?.full_name || 'User',
    sender_email: profMap.get(m.sender_id)?.email || '',
    recipient_name: profMap.get(m.recipient_id)?.full_name || 'User',
    website_title: m.website_id ? webMap.get(m.website_id)?.title || null : null,
  }));
}

export async function sbSendMessage(
  senderId: string,
  payload: {
    recipient_id?: string;
    website_id?: string | null;
    order_id?: string | null;
    subject: string;
    body: string;
  }
): Promise<MessageRecord> {
  const client = createClient()!;
  let targetId = payload.recipient_id;
  if (!targetId) {
    const { data: admin } = await client
      .from('profiles')
      .select('id')
      .eq('role', 'admin')
      .limit(1)
      .maybeSingle();
    targetId = admin?.id;
  }
  if (!targetId) throw new Error('Recipient account not found.');

  const { data, error } = await client
    .from('messages')
    .insert({
      sender_id: senderId,
      recipient_id: targetId,
      website_id: payload.website_id || null,
      order_id: payload.order_id || null,
      subject: payload.subject.trim().slice(0, 140),
      body: payload.body.trim().slice(0, 2000),
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as MessageRecord;
}

// --- SELLER ---
export async function sbGetSellerListings(sellerId: string): Promise<WebsiteListing[]> {
  const client = createClient()!;
  const [webRes, catRes, profRes, revRes] = await Promise.all([
    client.from('websites').select('*').eq('seller_id', sellerId).order('created_at', { ascending: false }),
    client.from('categories').select('*'),
    client.from('profiles').select('*').eq('id', sellerId),
    client.from('reviews').select('*').eq('approved', true),
  ]);
  if (webRes.error) throw new Error(webRes.error.message);
  return enrichWebsiteRows(
    webRes.data || [],
    (catRes.data || []) as Category[],
    (profRes.data || []).map(mapProfile),
    (revRes.data || []) as ReviewRecord[]
  );
}

export async function sbCreateListing(sellerId: string, payload: Partial<WebsiteListing>): Promise<void> {
  const client = createClient()!;
  const thumb = payload.thumbnail_url || '/src/assets/images/listing_saas_analytics_1796728115550.jpg';
  const gallery =
    Array.isArray(payload.gallery_urls) && payload.gallery_urls.length > 0
      ? payload.gallery_urls
      : [thumb];
  if (!gallery.includes(thumb)) gallery.unshift(thumb);

  const { error } = await client.from('websites').insert({
    seller_id: sellerId,
    category_id: payload.category_id,
    title: String(payload.title || '').trim(),
    slug: `${slugify(String(payload.title || 'website'))}-${randomShort(4)}`,
    tagline: String(payload.tagline || '').trim(),
    description: String(payload.description || '').trim(),
    price: Math.round(Number(payload.price || 0)),
    tech_stack: payload.tech_stack || [],
    features: payload.features || [],
    live_preview_url: String(payload.live_preview_url || '').trim(),
    thumbnail_url: thumb,
    gallery_urls: gallery,
    monthly_revenue: Math.max(0, Number(payload.monthly_revenue || 0)),
    monthly_traffic: Math.max(0, Number(payload.monthly_traffic || 0)),
    status: 'pending',
  });
  if (error) throw new Error(error.message);
}

export async function sbUpdateListing(id: string, payload: Partial<WebsiteListing>): Promise<void> {
  const client = createClient()!;
  const patch: Record<string, unknown> = {};
  if (payload.title !== undefined) patch.title = payload.title.trim();
  if (payload.category_id !== undefined) patch.category_id = payload.category_id;
  if (payload.tagline !== undefined) patch.tagline = payload.tagline.trim();
  if (payload.description !== undefined) patch.description = payload.description.trim();
  if (payload.price !== undefined) patch.price = Math.round(Number(payload.price));
  if (payload.tech_stack !== undefined) patch.tech_stack = payload.tech_stack;
  if (payload.features !== undefined) patch.features = payload.features;
  if (payload.live_preview_url !== undefined) patch.live_preview_url = payload.live_preview_url.trim();
  if (payload.thumbnail_url !== undefined) patch.thumbnail_url = payload.thumbnail_url;
  if (payload.gallery_urls !== undefined) patch.gallery_urls = payload.gallery_urls;
  if (payload.monthly_revenue !== undefined) patch.monthly_revenue = Number(payload.monthly_revenue || 0);
  if (payload.monthly_traffic !== undefined) patch.monthly_traffic = Number(payload.monthly_traffic || 0);

  const { error } = await client.from('websites').update(patch).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbDeleteListing(id: string): Promise<void> {
  const client = createClient()!;
  const { error } = await client.from('websites').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

async function hydrateOrders(orders: any[]): Promise<OrderRecord[]> {
  if (orders.length === 0) return [];
  const client = createClient()!;
  const [webRes, profRes, payRes] = await Promise.all([
    client.from('websites').select('id, title, thumbnail_url'),
    client.from('profiles').select('id, full_name, email'),
    client.from('payments').select('*').order('created_at', { ascending: false }),
  ]);

  const webMap = new Map((webRes.data || []).map((w: any) => [w.id, w]));
  const profMap = new Map((profRes.data || []).map((p: any) => [p.id, p]));
  const payments = await Promise.all(
    ((payRes.data || []) as PaymentRecord[]).map(async (p) => ({
      ...p,
      proof_url: p.proof_url ? await resolvePrivateProofUrl(p.proof_url) : '',
    }))
  );

  return orders.map((o) => {
    const web = webMap.get(o.website_id);
    const buyer = profMap.get(o.buyer_id);
    const seller = profMap.get(o.seller_id);
    const latestPayment = payments.find((p) => p.order_id === o.id) || null;
    return {
      ...o,
      amount: Number(o.amount),
      website_title: web?.title || 'Website',
      website_thumbnail: web?.thumbnail_url || '',
      buyer_name: buyer?.full_name || 'Buyer',
      buyer_email: buyer?.email || '',
      seller_name: seller?.full_name || 'Seller',
      payment: latestPayment,
    };
  });
}

export async function sbGetSellerOrders(sellerId: string): Promise<OrderRecord[]> {
  const client = createClient()!;
  const { data, error } = await client
    .from('orders')
    .select('*')
    .eq('seller_id', sellerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return hydrateOrders(data || []);
}

export async function sbDeliverOrder(
  orderId: string,
  delivery_url: string,
  delivery_notes: string
): Promise<void> {
  const client = createClient()!;
  const { error } = await client
    .from('orders')
    .update({
      delivery_url: delivery_url.trim(),
      delivery_notes: delivery_notes.trim(),
      delivered_at: new Date().toISOString(),
      status: 'delivered',
      updated_at: new Date().toISOString(),
    })
    .eq('id', orderId);
  if (error) throw new Error(error.message);
}

// --- BUYER ORDERS & PAYMENTS ---
export async function sbGetBuyerOrders(buyerId: string): Promise<OrderRecord[]> {
  const client = createClient()!;
  const { data, error } = await client
    .from('orders')
    .select('*')
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return hydrateOrders(data || []);
}

export async function sbGetPaymentInstructions(): Promise<PaymentInstructions> {
  const client = createClient()!;
  const { data, error } = await client.from('site_settings').select('*').eq('id', 1).single();
  if (error || !data) throw new Error('Could not load payment instructions.');
  return {
    bank_name: data.bank_name,
    bank_account_title: data.bank_account_title,
    bank_iban: data.bank_iban,
    jazzcash_title: data.jazzcash_title,
    jazzcash_number: data.jazzcash_number,
    easypaisa_title: data.easypaisa_title,
    easypaisa_number: data.easypaisa_number,
  };
}

export async function sbCreateOrder(buyerId: string, websiteId: string): Promise<OrderRecord> {
  const client = createClient()!;
  const { data: web, error: webErr } = await client
    .from('websites')
    .select('id, seller_id, price, status')
    .eq('id', websiteId)
    .eq('status', 'approved')
    .single();
  if (webErr || !web) throw new Error('Approved website listing not found.');
  if (web.seller_id === buyerId) throw new Error('You cannot purchase your own website listing.');

  const orderNumber = `WM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
  const { data, error } = await client
    .from('orders')
    .insert({
      order_number: orderNumber,
      website_id: web.id,
      buyer_id: buyerId,
      seller_id: web.seller_id,
      amount: web.price,
      status: 'pending_payment',
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return { ...data, amount: Number(data.amount) } as OrderRecord;
}

export async function sbSubmitPayment(
  buyerId: string,
  payload: {
    order_id: string;
    method: PaymentMethod;
    transaction_ref: string;
    sender_account: string;
    proof_url?: string;
    notes?: string;
  }
): Promise<void> {
  const client = createClient()!;
  const { data: ord, error: ordErr } = await client
    .from('orders')
    .select('id, buyer_id, amount, status')
    .eq('id', payload.order_id)
    .single();
  if (ordErr || !ord) throw new Error('Order not found.');
  if (ord.buyer_id !== buyerId) throw new Error('You can only pay for your own orders.');

  const { error: payErr } = await client.from('payments').insert({
    order_id: ord.id,
    buyer_id: buyerId,
    method: payload.method,
    amount: ord.amount,
    transaction_ref: payload.transaction_ref.trim(),
    sender_account: payload.sender_account.trim(),
    proof_url: payload.proof_url || '',
    notes: (payload.notes || '').trim(),
    status: 'pending_verification',
  });
  if (payErr) throw new Error(payErr.message);

  const { error: updErr } = await client
    .from('orders')
    .update({ status: 'payment_submitted', updated_at: new Date().toISOString() })
    .eq('id', ord.id);
  if (updErr) throw new Error(updErr.message);
}

export async function sbConfirmReceipt(orderId: string): Promise<void> {
  const client = createClient()!;
  const { error } = await client
    .from('orders')
    .update({ status: 'completed', updated_at: new Date().toISOString() })
    .eq('id', orderId);
  if (error) throw new Error(error.message);
}

// --- ADMIN ---
export async function sbGetAdminOverview() {
  const client = createClient()!;
  const [profRes, webRes, ordRes, payRes, catRes, revRes, msgRes, setRes] = await Promise.all([
    client.from('profiles').select('*').order('created_at', { ascending: false }),
    client.from('websites').select('*').order('created_at', { ascending: false }),
    client.from('orders').select('*').order('created_at', { ascending: false }),
    client.from('payments').select('*').order('created_at', { ascending: false }),
    client.from('categories').select('*').order('sort_order', { ascending: true }),
    client.from('reviews').select('*').order('created_at', { ascending: false }),
    client.from('messages').select('*').order('created_at', { ascending: false }),
    client.from('site_settings').select('*').eq('id', 1).single(),
  ]);

  const users = (profRes.data || []).map(mapProfile);
  const categories = (catRes.data || []) as Category[];
  const reviews = (revRes.data || []) as ReviewRecord[];
  const payments = (payRes.data || []) as PaymentRecord[];
  const listings = enrichWebsiteRows(webRes.data || [], categories, users, reviews);
  const orders = await hydrateOrders(ordRes.data || []);

  const profMap = new Map(users.map((u) => [u.id, u]));
  const webMap = new Map(listings.map((w) => [w.id, w]));
  const messages: MessageRecord[] = (msgRes.data || []).map((m: any) => ({
    ...m,
    sender_name: profMap.get(m.sender_id)?.full_name || 'User',
    sender_email: profMap.get(m.sender_id)?.email || '',
    recipient_name: profMap.get(m.recipient_id)?.full_name || 'User',
    website_title: m.website_id ? webMap.get(m.website_id)?.title || null : null,
  }));

  const verifiedVolume = payments
    .filter((p) => p.status === 'verified')
    .reduce((sum, p) => sum + Number(p.amount), 0);

  return {
    stats: {
      total_users: users.length,
      total_sellers: users.filter((u) => u.role === 'seller').length,
      total_buyers: users.filter((u) => u.role === 'buyer').length,
      total_listings: listings.length,
      pending_listings: listings.filter((w) => w.status === 'pending').length,
      approved_listings: listings.filter((w) => w.status === 'approved').length,
      total_orders: orders.length,
      pending_payments: payments.filter((p) => p.status === 'pending_verification').length,
      verified_volume: verifiedVolume,
    },
    users,
    listings,
    orders,
    categories,
    reviews,
    messages,
    settings: setRes.data as SiteSettings,
  };
}

export async function sbAdminUpdateListing(id: string, patch: Record<string, unknown>): Promise<void> {
  const client = createClient()!;
  const { error } = await client
    .from('websites')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbAdminDeleteListing(id: string): Promise<void> {
  const client = createClient()!;
  const { error } = await client.from('websites').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbAdminVerifyPayment(
  adminId: string,
  paymentId: string,
  action: 'verify' | 'reject',
  adminNotes = ''
): Promise<void> {
  const client = createClient()!;
  const { data: payment, error: pErr } = await client
    .from('payments')
    .select('id, order_id')
    .eq('id', paymentId)
    .single();
  if (pErr || !payment) throw new Error('Payment record not found.');

  const now = new Date().toISOString();
  const { error: updPayErr } = await client
    .from('payments')
    .update({
      status: action === 'verify' ? 'verified' : 'rejected',
      admin_notes: adminNotes.trim(),
      verified_by: adminId,
      verified_at: now,
    })
    .eq('id', paymentId);
  if (updPayErr) throw new Error(updPayErr.message);

  const { error: updOrdErr } = await client
    .from('orders')
    .update({
      status: action === 'verify' ? 'paid_verified' : 'pending_payment',
      updated_at: now,
    })
    .eq('id', payment.order_id);
  if (updOrdErr) throw new Error(updOrdErr.message);
}

export async function sbAdminUpdateUser(id: string, patch: Record<string, unknown>): Promise<void> {
  const client = createClient()!;
  const { error } = await client.from('profiles').update(patch).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbAdminCreateCategory(name: string, description: string): Promise<void> {
  const client = createClient()!;
  const { error } = await client.from('categories').insert({
    name: name.trim(),
    slug: slugify(name),
    description: description.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function sbAdminUpdateCategory(id: string, name: string, description: string): Promise<void> {
  const client = createClient()!;
  const { error } = await client
    .from('categories')
    .update({
      name: name.trim(),
      slug: slugify(name),
      description: description.trim(),
    })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbAdminDeleteCategory(id: string): Promise<void> {
  const client = createClient()!;
  const { error } = await client.from('categories').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbAdminUpdateReview(id: string, approved: boolean): Promise<void> {
  const client = createClient()!;
  const { error } = await client.from('reviews').update({ approved }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbAdminDeleteReview(id: string): Promise<void> {
  const client = createClient()!;
  const { error } = await client.from('reviews').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function sbAdminUpdateSettings(patch: Partial<SiteSettings>): Promise<void> {
  const client = createClient()!;
  const { error } = await client
    .from('site_settings')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', 1);
  if (error) throw new Error(error.message);
}

export async function sbAdminSeedShowcase(adminId: string): Promise<number> {
  const client = createClient()!;
  const { data: cats } = await client.from('categories').select('id, slug');
  const catBySlug = new Map((cats || []).map((c: any) => [c.slug, c.id]));
  const saasId = catBySlug.get('saas-applications') || cats?.[0]?.id;
  const ecomId = catBySlug.get('ecommerce-stores') || cats?.[0]?.id;
  const fintechId = catBySlug.get('fintech-portals') || cats?.[0]?.id;
  const businessId = catBySlug.get('business-agency') || cats?.[0]?.id;
  const tplId = catBySlug.get('website-templates') || cats?.[0]?.id;

  if (!saasId) throw new Error('Please make sure starter categories exist before seeding.');

  const starterWebsites = [
    {
      seller_id: adminId,
      category_id: saasId,
      title: 'Metrica — Subscription & MRR Analytics SaaS',
      slug: `metrica-subscription-analytics-${randomShort(4)}`,
      tagline: 'Full-stack SaaS revenue intelligence suite with Stripe webhook ingestion and cohort reporting.',
      description:
        'Metrica is a complete, production-tested subscription analytics platform engineered for B2B SaaS founders. Includes multi-workspace authentication, real-time MRR/ARR waterfall calculations, churn cohort tables, and CSV export pipelines.',
      price: 2400,
      tech_stack: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Tailwind CSS'],
      features: [
        'Multi-tenant team workspaces with role permissions',
        'Automated MRR, ARR, NRR, and churn cohort charts',
        'Webhook ingestion pipeline for Stripe & Paddle events',
        'Full TypeScript source code and deployment scripts',
      ],
      live_preview_url: 'https://example.com/demo/metrica',
      thumbnail_url: '/src/assets/images/listing_saas_analytics_1796728115550.jpg',
      gallery_urls: [
        '/src/assets/images/listing_saas_analytics_1796728115550.jpg',
        '/src/assets/images/hero_marketplace_showcase_1796728114754.jpg',
      ],
      monthly_revenue: 1180,
      monthly_traffic: 4800,
      status: 'approved',
      is_featured: true,
      is_trending: true,
    },
    {
      seller_id: adminId,
      category_id: ecomId,
      title: 'Atelier Lumina — Architectural Furniture Storefront',
      slug: `atelier-lumina-storefront-${randomShort(4)}`,
      tagline: 'Minimalist headless e-commerce platform with variant selector, slide-over cart, and order tracking.',
      description:
        'Built for modern furniture, lighting, and design brands. Features editorial product pages, high-resolution lookbook layouts, persistent cart drawer, inventory stock alerts, and an operator order fulfillment console.',
      price: 1650,
      tech_stack: ['Next.js', 'TypeScript', 'Tailwind CSS', 'PostgreSQL'],
      features: [
        'Editorial collection pages with instant filtering',
        'Slide-over cart drawer with live subtotal calculation',
        'Product variant & material swatch selector',
        'Admin inventory & order status management',
      ],
      live_preview_url: 'https://example.com/demo/atelier-lumina',
      thumbnail_url: '/src/assets/images/listing_ecommerce_atelier_1796728115849.jpg',
      gallery_urls: ['/src/assets/images/listing_ecommerce_atelier_1796728115849.jpg'],
      monthly_revenue: 920,
      monthly_traffic: 6200,
      status: 'approved',
      is_featured: true,
      is_trending: false,
    },
    {
      seller_id: adminId,
      category_id: fintechId,
      title: 'EquityFlow — Corporate Treasury & FX Portal',
      slug: `equityflow-treasury-portal-${randomShort(4)}`,
      tagline: 'Institutional payments, multi-currency cashflow tracking, and approval audit trails.',
      description:
        'EquityFlow provides a crisp institutional interface for multi-currency treasury operations, wire approval workflows, FX rate monitoring, and downloadable compliance ledgers.',
      price: 3200,
      tech_stack: ['React', 'TypeScript', 'Express', 'PostgreSQL', 'Tailwind CSS'],
      features: [
        'Multi-currency cashflow and liquidity dashboard',
        'Dual-approval transfer workflow with audit logs',
        'Role-based access control for finance teams',
        'Exportable CSV & PDF monthly statements',
      ],
      live_preview_url: 'https://example.com/demo/equityflow',
      thumbnail_url: '/src/assets/images/listing_fintech_portal_1796728115648.jpg',
      gallery_urls: ['/src/assets/images/listing_fintech_portal_1796728115648.jpg'],
      monthly_revenue: 1850,
      monthly_traffic: 3100,
      status: 'approved',
      is_featured: true,
      is_trending: true,
    },
    {
      seller_id: adminId,
      category_id: saasId,
      title: 'APIFlow — Developer Workflow & Pipeline Console',
      slug: `apiflow-developer-console-${randomShort(4)}`,
      tagline: 'Interactive API gateway portal, webhook debugger, and CI/CD deployment tracker.',
      description:
        'Designed for developer-first SaaS products and internal engineering platforms. Includes interactive endpoint explorers, API key provisioning, live execution timeline cards, and team billing management.',
      price: 1950,
      tech_stack: ['React', 'TypeScript', 'Node.js', 'Tailwind CSS'],
      features: [
        'Interactive API endpoint tester and docs view',
        'Scoped API token creation and rotation logs',
        'Visual pipeline stage status tracker',
      ],
      live_preview_url: 'https://example.com/demo/apiflow',
      thumbnail_url: '/src/assets/images/listing_ai_workflow_1796728116166.jpg',
      gallery_urls: ['/src/assets/images/listing_ai_workflow_1796728116166.jpg'],
      monthly_revenue: 740,
      monthly_traffic: 5400,
      status: 'approved',
      is_featured: false,
      is_trending: true,
    },
    {
      seller_id: adminId,
      category_id: businessId,
      title: 'Monolith — Product Studio & Agency Flagship',
      slug: `monolith-agency-flagship-${randomShort(4)}`,
      tagline: 'High-contrast editorial agency site with interactive case studies and lead qualification.',
      description:
        'A refined corporate and creative agency website template featuring structured service indices, quantified case study layouts, client inquiry routing, and CMS-ready markdown case studies.',
      price: 680,
      tech_stack: ['React', 'TypeScript', 'Vite', 'Tailwind CSS'],
      features: [
        'Editorial case study pages with metric callouts',
        'Validated client inquiry & project scoping form',
        'Lightweight bundle with instant transitions',
      ],
      live_preview_url: 'https://example.com/demo/monolith',
      thumbnail_url: '/src/assets/images/listing_agency_studio_1796728115868.jpg',
      gallery_urls: ['/src/assets/images/listing_agency_studio_1796728115868.jpg'],
      monthly_revenue: 0,
      monthly_traffic: 2100,
      status: 'approved',
      is_featured: false,
      is_trending: false,
    },
    {
      seller_id: adminId,
      category_id: tplId,
      title: 'Horizon SaaS + Storefront Starter Kit',
      slug: `horizon-starter-kit-${randomShort(4)}`,
      tagline: 'Complete multi-layout React + Express starter kit with auth, billing UI, and storefront views.',
      description:
        'Accelerate client projects or new SaaS launches with Horizon. Includes modular UI components, responsive dashboard shell, storefront catalog layouts, and clean API integration patterns.',
      price: 490,
      tech_stack: ['React', 'TypeScript', 'Express', 'Tailwind CSS'],
      features: [
        '18 production-ready responsive pages & components',
        'Role-aware dashboard layout and navigation',
        'Form validation and toast notification primitives',
      ],
      live_preview_url: 'https://example.com/demo/horizon-kit',
      thumbnail_url: '/src/assets/images/hero_marketplace_showcase_1796728114754.jpg',
      gallery_urls: ['/src/assets/images/hero_marketplace_showcase_1796728114754.jpg'],
      monthly_revenue: 0,
      monthly_traffic: 3900,
      status: 'approved',
      is_featured: false,
      is_trending: true,
    },
  ];

  const { data: inserted, error } = await client
    .from('websites')
    .insert(starterWebsites)
    .select('id');
  if (error) throw new Error(error.message);
  return inserted?.length || 0;
}
