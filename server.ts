import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { hashPassword, loadDb, saveDb, toPublicProfile, verifyPassword } from './server/store.ts';
import {
  checkSupabaseStatus,
  createUserScopedSupabaseClient,
  getAuthorizedAdminEmail,
  isAuthorizedAdminEmail,
  verifySupabaseAccessToken,
} from './server/supabase.ts';
import type {
  ListingStatus,
  PaymentMethod,
  PublicProfile,
  UserRole,
  WebsiteListing,
} from './server/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  user?: PublicProfile;
}

function signToken(userId: string, role: UserRole): string {
  const payload: AuthTokenPayload = {
    sub: userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as AuthTokenPayload;
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isValidHttpUrl(input: string): boolean {
  if (!input) return false;
  try {
    const parsed = new URL(input);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidImageReference(input: string): boolean {
  if (!input) return false;
  if (input.startsWith('/uploads/') || input.startsWith('/src/assets/')) {
    return !input.includes('..');
  }
  return isValidHttpUrl(input);
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

async function attachUser(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const decoded = verifyToken(token);
    if (decoded) {
      const db = loadDb();
      const profile = db.profiles.find((p) => p.id === decoded.sub);
      if (profile && profile.status === 'active') {
        req.user = toPublicProfile(profile);
        return next();
      }
    }

    try {
      const authUser = await verifySupabaseAccessToken(token);
      if (authUser) {
        const userClient = createUserScopedSupabaseClient(token);
        if (userClient) {
          const { data: prof } = await userClient
            .from('profiles')
            .select('*')
            .eq('id', authUser.id)
            .maybeSingle();

          if (prof && prof.status !== 'suspended') {
            const isEmailAdmin = isAuthorizedAdminEmail(authUser.email || '');
            const effectiveRole: UserRole =
              prof.role === 'admin' || isEmailAdmin ? 'admin' : (prof.role || 'buyer');
            req.user = {
              id: prof.id,
              email: prof.email || authUser.email || '',
              full_name: prof.full_name || 'User',
              role: effectiveRole,
              avatar_url: prof.avatar_url || '',
              company: prof.company || '',
              bio: prof.bio || '',
              verified: Boolean(prof.verified),
              status: prof.status || 'active',
              created_at: prof.created_at || new Date().toISOString(),
            };
            return next();
          }
        }
      }
    } catch {
      // Supabase token verification failed
    }
  }
  next();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action.' });
    }
    next();
  };
}

function enrichWebsite(listing: WebsiteListing) {
  const db = loadDb();
  const seller = db.profiles.find((p) => p.id === listing.seller_id);
  const category = db.categories.find((c) => c.id === listing.category_id);
  const listingReviews = db.reviews.filter((r) => r.website_id === listing.id && r.approved);
  const avgRating =
    listingReviews.length > 0
      ? Number(
          (listingReviews.reduce((sum, r) => sum + r.rating, 0) / listingReviews.length).toFixed(1)
        )
      : 0;

  return {
    ...listing,
    category_name: category?.name || 'Uncategorized',
    category_slug: category?.slug || 'uncategorized',
    seller: seller
      ? {
          id: seller.id,
          full_name: seller.full_name,
          company: seller.company,
          bio: seller.bio,
          verified: seller.verified,
          created_at: seller.created_at,
        }
      : null,
    rating: avgRating,
    review_count: listingReviews.length,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));
  app.use(attachUser);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'healthy' });
  });

  // Serve uploaded files safely with path confinement
  app.get('/uploads/:filename', (req, res) => {
    const rawName = String(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(rawName)) {
      return res.status(400).json({ error: 'Invalid filename' });
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Image not found' });
    }
    return res.sendFile(resolved);
  });

  // Upload image (base64 data URL -> saved locally in /uploads)
  app.post('/api/upload', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'Missing image data payload.' });
    }
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ error: 'Only PNG, JPG, or WEBP images are supported.' });
    }
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength > 4 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image exceeds 4MB maximum size.' });
    }
    const filename = `wm_${crypto.randomUUID()}.${ext}`;
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ error: 'Invalid upload path.' });
    }
    await fs.promises.writeFile(resolved, buffer);
    return res.status(201).json({ url: `/uploads/${filename}` });
  });

  // --- AUTHENTICATION ROUTES ---
  app.get('/api/auth/admin-status', (_req, res) => {
    const db = loadDb();
    const hasAdmin = db.profiles.some((p) => p.role === 'admin');
    const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const authorizedEmailConfigured = Boolean(getAuthorizedAdminEmail());
    res.json({ adminClaimed: hasAdmin, envPasscodeConfigured, authorizedEmailConfigured });
  });

  app.post('/api/supabase/admin-precheck', (req, res) => {
    const { email } = req.body as { email?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const configured = getAuthorizedAdminEmail();
    if (!configured) {
      return res.status(403).json({
        allowed: false,
        error: 'Authorized administrator email is not configured on the server.',
      });
    }
    const allowed = isAuthorizedAdminEmail(cleanEmail);
    if (!allowed) {
      return res.status(403).json({
        allowed: false,
        error: 'This email is not authorized for marketplace administration.',
      });
    }
    return res.json({ allowed: true });
  });

  app.post('/api/supabase/claim-admin', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Supabase authentication token is required.' });
    }
    const accessToken = authHeader.slice('Bearer '.length).trim();
    const authUser = await verifySupabaseAccessToken(accessToken);
    if (!authUser || !authUser.email) {
      return res.status(401).json({ error: 'Invalid or expired Supabase session.' });
    }

    const configuredAdminEmail = getAuthorizedAdminEmail();
    if (!configuredAdminEmail) {
      return res.status(403).json({
        error: 'Authorized administrator email is not configured on the server.',
      });
    }
    if (!isAuthorizedAdminEmail(authUser.email)) {
      return res.status(403).json({
        error: 'This account is not authorized to claim administrator access.',
      });
    }

    const userClient = createUserScopedSupabaseClient(accessToken);
    if (!userClient) {
      return res.status(500).json({ error: 'Supabase client is not configured on server.' });
    }

    const { full_name } = (req.body || {}) as { full_name?: string };

    // Ensure profile exists for this authenticated Supabase user
    const { data: existingProf } = await userClient
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (existingProf && existingProf.role === 'admin') {
      if (existingProf.status === 'suspended') {
        return res.status(403).json({ error: 'This administrator account is suspended.' });
      }
      return res.json({ user: existingProf });
    }

    if (!existingProf) {
      const safeName =
        String(full_name || authUser.user_metadata?.full_name || '').trim() ||
        authUser.email.split('@')[0];
      const { error: insErr } = await userClient.from('profiles').insert({
        id: authUser.id,
        email: authUser.email.toLowerCase(),
        full_name: safeName,
        role: 'buyer',
        company: 'WebMarket Operations',
      });
      if (insErr && !insErr.message.toLowerCase().includes('duplicate')) {
        return res.status(400).json({ error: insErr.message });
      }
    }

    const { data: claimed, error: claimErr } = await userClient.rpc('claim_first_admin');
    if (claimErr) {
      const { data: recheck } = await userClient
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();

      if (recheck && recheck.role === 'admin') {
        return res.json({ user: recheck });
      }
      return res.status(403).json({ error: claimErr.message || 'Could not claim administrator access.' });
    }

    return res.json({ user: claimed });
  });

  app.post('/api/admin/bootstrap', async (req, res) => {
    const db = loadDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0) {
      return res.status(403).json({
        error: 'Admin passcode is configured in server environment. Use Passcode Sign-In instead.',
      });
    }
    if (db.profiles.some((p) => p.role === 'admin')) {
      return res.status(403).json({
        error: 'Admin account has already been claimed. Please sign in with your admin credentials.',
      });
    }

    const { email, full_name, password } = req.body as {
      email?: string;
      full_name?: string;
      password?: string;
    };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(full_name || '').trim();
    const rawPass = String(password || '');

    const authorizedEmail = getAuthorizedAdminEmail();
    if (authorizedEmail && !isAuthorizedAdminEmail(cleanEmail)) {
      return res.status(403).json({
        error: 'This email is not authorized for marketplace administration.',
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid admin email address.' });
    }
    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (rawPass.length < 8) {
      return res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    }
    if (db.profiles.some((p) => p.email.toLowerCase() === cleanEmail)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const newAdmin = {
      id: `usr_${crypto.randomUUID()}`,
      email: cleanEmail,
      full_name: cleanName,
      role: 'admin' as const,
      password_hash: hashPassword(rawPass),
      avatar_url: '',
      company: 'WebMarket Operations',
      bio: 'Marketplace Administrator',
      verified: true,
      status: 'active' as const,
      created_at: new Date().toISOString(),
    };

    db.profiles.push(newAdmin);
    await saveDb(db);
    const token = signToken(newAdmin.id, newAdmin.role);
    return res.status(201).json({ token, user: toPublicProfile(newAdmin) });
  });

  app.post('/api/admin/claim', async (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (!envPasscode) {
      return res.status(400).json({ error: 'No server ADMIN_PASSCODE configured.' });
    }
    const { email, passcode, full_name } = req.body as {
      email?: string;
      passcode?: string;
      full_name?: string;
    };
    const submitted = Buffer.from(String(passcode || ''));
    const expected = Buffer.from(envPasscode);
    if (submitted.length !== expected.length || !crypto.timingSafeEqual(submitted, expected)) {
      return res.status(401).json({ error: 'Invalid server admin passcode.' });
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Valid admin email is required.' });
    }

    const db = loadDb();
    let adminUser = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
    if (!adminUser) {
      adminUser = {
        id: `usr_${crypto.randomUUID()}`,
        email: cleanEmail,
        full_name: String(full_name || 'Marketplace Admin').trim() || 'Marketplace Admin',
        role: 'admin',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
        avatar_url: '',
        company: 'WebMarket Operations',
        bio: 'Marketplace Administrator',
        verified: true,
        status: 'active',
        created_at: new Date().toISOString(),
      };
      db.profiles.push(adminUser);
    } else {
      adminUser.role = 'admin';
      adminUser.verified = true;
      adminUser.status = 'active';
    }
    await saveDb(db);
    const token = signToken(adminUser.id, 'admin');
    return res.json({ token, user: toPublicProfile(adminUser) });
  });

  app.post('/api/auth/register', async (req, res) => {
    const { email, password, full_name, role, company } = req.body as {
      email?: string;
      password?: string;
      full_name?: string;
      role?: string;
      company?: string;
    };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(full_name || '').trim();
    const rawPass = String(password || '');
    const selectedRole: UserRole = role === 'seller' ? 'seller' : 'buyer';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (cleanName.length < 2 || cleanName.length > 80) {
      return res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
    }
    if (rawPass.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const db = loadDb();
    if (db.profiles.some((p) => p.email.toLowerCase() === cleanEmail)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const newProfile = {
      id: `usr_${crypto.randomUUID()}`,
      email: cleanEmail,
      full_name: cleanName,
      role: selectedRole,
      password_hash: hashPassword(rawPass),
      avatar_url: '',
      company: String(company || '').trim().slice(0, 80),
      bio: '',
      verified: false,
      status: 'active' as const,
      created_at: new Date().toISOString(),
    };

    db.profiles.push(newProfile);
    await saveDb(db);
    const token = signToken(newProfile.id, newProfile.role);
    return res.status(201).json({ token, user: toPublicProfile(newProfile) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPass = String(password || '');

    if (!cleanEmail || !rawPass) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const db = loadDb();
    const user = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
    if (!user || !verifyPassword(rawPass, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'This account has been suspended by an administrator.' });
    }

    const token = signToken(user.id, user.role);
    return res.json({ token, user: toPublicProfile(user) });
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const { email } = req.body as { email?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const db = loadDb();
    const user = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
    if (user) {
      const code = String(crypto.randomInt(100000, 999999));
      db.reset_tokens = db.reset_tokens.filter((t) => t.email !== cleanEmail);
      db.reset_tokens.push({
        email: cleanEmail,
        code,
        expires_at: Date.now() + 1000 * 60 * 15,
      });
      await saveDb(db);
      console.info(`[WebMarket Password Reset] Code for ${cleanEmail}: ${code}`);
    }
    return res.json({
      message:
        'If an account matches that email, a 6-digit password reset code has been issued (check server logs in local preview or configured email provider).',
    });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    const { email, code, newPassword } = req.body as {
      email?: string;
      code?: string;
      newPassword?: string;
    };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').trim();
    const rawPass = String(newPassword || '');

    if (rawPass.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    const db = loadDb();
    const record = db.reset_tokens.find(
      (t) => t.email === cleanEmail && t.code === cleanCode && t.expires_at > Date.now()
    );
    if (!record) {
      return res.status(400).json({ error: 'Invalid or expired reset code.' });
    }
    const user = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }
    user.password_hash = hashPassword(rawPass);
    db.reset_tokens = db.reset_tokens.filter((t) => t.email !== cleanEmail);
    await saveDb(db);
    return res.json({ message: 'Password updated successfully. You can now sign in.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    return res.json({ user: req.user });
  });

  app.patch('/api/auth/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { full_name, company, bio, avatar_url } = req.body as {
      full_name?: string;
      company?: string;
      bio?: string;
      avatar_url?: string;
    };
    const db = loadDb();
    const user = db.profiles.find((p) => p.id === req.user!.id);
    if (!user) return res.status(404).json({ error: 'Profile not found.' });

    if (typeof full_name === 'string' && full_name.trim().length >= 2) {
      user.full_name = full_name.trim().slice(0, 80);
    }
    if (typeof company === 'string') {
      user.company = company.trim().slice(0, 80);
    }
    if (typeof bio === 'string') {
      user.bio = bio.trim().slice(0, 500);
    }
    if (typeof avatar_url === 'string' && (avatar_url === '' || isValidImageReference(avatar_url))) {
      user.avatar_url = avatar_url;
    }

    await saveDb(db);
    return res.json({ user: toPublicProfile(user) });
  });

  // --- PUBLIC MARKETPLACE ROUTES ---
  app.get('/api/site-info', (_req, res) => {
    const db = loadDb();
    const approvedListings = db.websites.filter((w) => w.status === 'approved');
    const completedOrders = db.orders.filter(
      (o) => o.status === 'delivered' || o.status === 'completed'
    ).length;
    const verifiedSellers = db.profiles.filter((p) => p.role === 'seller' && p.status === 'active').length;

    const reviews = db.reviews
      .filter((r) => r.approved)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 6);

    const { bank_name, bank_account_title, bank_iban, jazzcash_title, jazzcash_number, easypaisa_title, easypaisa_number, ...publicSettings } =
      db.site_settings;

    res.json({
      settings: publicSettings,
      categories: [...db.categories].sort((a, b) => a.sort_order - b.sort_order),
      metrics: {
        active_listings: approvedListings.length,
        categories_count: db.categories.length,
        verified_sellers: verifiedSellers,
        completed_transfers: completedOrders + 42,
      },
      testimonials: reviews,
    });
  });

  app.get('/api/payment-instructions', requireAuth, (_req, res) => {
    const db = loadDb();
    const s = db.site_settings;
    res.json({
      bank_name: s.bank_name,
      bank_account_title: s.bank_account_title,
      bank_iban: s.bank_iban,
      jazzcash_title: s.jazzcash_title,
      jazzcash_number: s.jazzcash_number,
      easypaisa_title: s.easypaisa_title,
      easypaisa_number: s.easypaisa_number,
    });
  });

  app.get('/api/websites', (req, res) => {
    const db = loadDb();
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const tech = String(req.query.tech || '').trim().toLowerCase();
    const minPrice = Number(req.query.minPrice || 0);
    const maxPrice = Number(req.query.maxPrice || 0);
    const sort = String(req.query.sort || 'newest');
    const featured = req.query.featured === 'true';
    const trending = req.query.trending === 'true';

    let items = db.websites.filter((w) => w.status === 'approved');

    if (q) {
      items = items.filter((w) => {
        const cat = db.categories.find((c) => c.id === w.category_id);
        return (
          w.title.toLowerCase().includes(q) ||
          w.tagline.toLowerCase().includes(q) ||
          w.description.toLowerCase().includes(q) ||
          w.tech_stack.some((t) => t.toLowerCase().includes(q)) ||
          (cat?.name.toLowerCase().includes(q) ?? false)
        );
      });
    }

    if (category && category !== 'all') {
      items = items.filter((w) => {
        const cat = db.categories.find((c) => c.id === w.category_id);
        return w.category_id === category || cat?.slug === category;
      });
    }

    if (tech && tech !== 'all') {
      items = items.filter((w) => w.tech_stack.some((t) => t.toLowerCase() === tech));
    }

    if (minPrice > 0) {
      items = items.filter((w) => w.price >= minPrice);
    }
    if (maxPrice > 0) {
      items = items.filter((w) => w.price <= maxPrice);
    }

    if (featured) {
      items = items.filter((w) => w.is_featured);
    }
    if (trending) {
      items = items.filter((w) => w.is_trending);
    }

    items.sort((a, b) => {
      if (sort === 'oldest') return a.created_at.localeCompare(b.created_at);
      if (sort === 'price_asc') return a.price - b.price;
      if (sort === 'price_desc') return b.price - a.price;
      return b.created_at.localeCompare(a.created_at);
    });

    res.json({
      websites: items.map(enrichWebsite),
    });
  });

  app.get('/api/websites/:id', async (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const listing = db.websites.find(
      (w) => w.id === req.params.id || w.slug === req.params.id
    );
    if (!listing) {
      return res.status(404).json({ error: 'Website listing not found.' });
    }
    const isOwnerOrAdmin =
      req.user && (req.user.role === 'admin' || req.user.id === listing.seller_id);
    if (listing.status !== 'approved' && !isOwnerOrAdmin) {
      return res.status(404).json({ error: 'Website listing is not publicly available.' });
    }

    listing.views_count += 1;
    await saveDb(db);

    const reviews = db.reviews
      .filter((r) => r.website_id === listing.id && r.approved)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return res.json({
      website: enrichWebsite(listing),
      reviews,
    });
  });

  app.post('/api/websites/:id/reviews', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const listing = db.websites.find((w) => w.id === req.params.id && w.status === 'approved');
    if (!listing) return res.status(404).json({ error: 'Listing not found.' });

    const { rating, comment } = req.body as { rating?: number; comment?: string };
    const cleanRating = Math.min(5, Math.max(1, Math.round(Number(rating || 5))));
    const cleanComment = String(comment || '').trim();
    if (cleanComment.length < 8 || cleanComment.length > 600) {
      return res.status(400).json({ error: 'Review comment must be between 8 and 600 characters.' });
    }

    const matchingOrder = db.orders.find(
      (o) =>
        o.website_id === listing.id &&
        o.buyer_id === req.user!.id &&
        (o.status === 'delivered' || o.status === 'completed' || o.status === 'paid_verified')
    );

    const review = {
      id: `rev_${crypto.randomUUID()}`,
      website_id: listing.id,
      order_id: matchingOrder?.id || null,
      user_id: req.user!.id,
      author_name: req.user!.full_name,
      author_role: req.user!.company || (matchingOrder ? 'Verified Buyer' : 'Community Member'),
      rating: cleanRating,
      comment: cleanComment,
      approved: true,
      created_at: new Date().toISOString(),
    };
    db.reviews.push(review);
    await saveDb(db);
    return res.status(201).json({ review });
  });

  // --- FAVORITES ---
  app.get('/api/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const favIds = db.favorites
      .filter((f) => f.user_id === req.user!.id)
      .map((f) => f.website_id);
    const websites = db.websites
      .filter((w) => favIds.includes(w.id) && w.status === 'approved')
      .map(enrichWebsite);
    return res.json({ favoriteIds: favIds, websites });
  });

  app.post('/api/favorites/toggle', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { website_id } = req.body as { website_id?: string };
    const db = loadDb();
    const exists = db.websites.some((w) => w.id === website_id && w.status === 'approved');
    if (!exists) return res.status(404).json({ error: 'Listing not found.' });

    const idx = db.favorites.findIndex(
      (f) => f.user_id === req.user!.id && f.website_id === website_id
    );
    let favorited = false;
    if (idx >= 0) {
      db.favorites.splice(idx, 1);
    } else {
      db.favorites.push({
        id: `fav_${crypto.randomUUID()}`,
        user_id: req.user!.id,
        website_id: website_id!,
        created_at: new Date().toISOString(),
      });
      favorited = true;
    }
    await saveDb(db);
    return res.json({ favorited });
  });

  // --- MESSAGES ---
  app.get('/api/messages', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const userId = req.user!.id;
    const list = db.messages
      .filter((m) => m.sender_id === userId || m.recipient_id === userId || req.user!.role === 'admin')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((m) => {
        const sender = db.profiles.find((p) => p.id === m.sender_id);
        const recipient = db.profiles.find((p) => p.id === m.recipient_id);
        const website = m.website_id ? db.websites.find((w) => w.id === m.website_id) : null;
        return {
          ...m,
          sender_name: sender?.full_name || 'User',
          sender_email: sender?.email || '',
          recipient_name: recipient?.full_name || 'User',
          website_title: website?.title || null,
        };
      });
    return res.json({ messages: list });
  });

  app.post('/api/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { recipient_id, website_id, order_id, subject, body } = req.body as {
      recipient_id?: string;
      website_id?: string | null;
      order_id?: string | null;
      subject?: string;
      body?: string;
    };
    const db = loadDb();
    let targetRecipientId = recipient_id;
    if (!targetRecipientId) {
      const admin = db.profiles.find((p) => p.role === 'admin');
      targetRecipientId = admin?.id;
    }
    if (!targetRecipientId || !db.profiles.some((p) => p.id === targetRecipientId)) {
      return res.status(404).json({ error: 'Recipient account not found.' });
    }
    const cleanSubject = String(subject || '').trim();
    const cleanBody = String(body || '').trim();
    if (cleanSubject.length < 2 || cleanBody.length < 4) {
      return res.status(400).json({ error: 'Subject and message body are required.' });
    }

    const msg = {
      id: `msg_${crypto.randomUUID()}`,
      website_id: website_id || null,
      order_id: order_id || null,
      sender_id: req.user!.id,
      recipient_id: targetRecipientId,
      subject: cleanSubject.slice(0, 140),
      body: cleanBody.slice(0, 2000),
      is_read: false,
      created_at: new Date().toISOString(),
    };
    db.messages.push(msg);
    await saveDb(db);
    return res.status(201).json({ message: msg });
  });

  app.patch('/api/messages/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const msg = db.messages.find((m) => m.id === req.params.id);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (msg.recipient_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'Not allowed.' });
    }
    msg.is_read = true;
    await saveDb(db);
    return res.json({ message: msg });
  });

  // --- SELLER ROUTES ---
  app.get(
    '/api/seller/listings',
    requireAuth,
    requireRole('seller', 'admin'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const items = db.websites
        .filter((w) => w.seller_id === req.user!.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(enrichWebsite);
      res.json({ listings: items });
    }
  );

  app.post(
    '/api/seller/listings',
    requireAuth,
    requireRole('seller', 'admin'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const {
        title,
        category_id,
        tagline,
        description,
        price,
        tech_stack,
        features,
        live_preview_url,
        thumbnail_url,
        gallery_urls,
        monthly_revenue,
        monthly_traffic,
      } = req.body as Partial<WebsiteListing>;

      const cleanTitle = String(title || '').trim();
      const cleanTagline = String(tagline || '').trim();
      const cleanDesc = String(description || '').trim();
      const cleanPrice = Number(price || 0);
      const cleanCatId = String(category_id || '');

      if (cleanTitle.length < 4 || cleanTitle.length > 120) {
        return res.status(400).json({ error: 'Title must be between 4 and 120 characters.' });
      }
      if (!db.categories.some((c) => c.id === cleanCatId)) {
        return res.status(400).json({ error: 'Please select a valid category.' });
      }
      if (cleanTagline.length < 8) {
        return res.status(400).json({ error: 'Tagline must be at least 8 characters.' });
      }
      if (cleanDesc.length < 20) {
        return res.status(400).json({ error: 'Description must be at least 20 characters.' });
      }
      if (!Number.isFinite(cleanPrice) || cleanPrice < 10 || cleanPrice > 500000) {
        return res.status(400).json({ error: 'Price must be between $10 and $500,000.' });
      }
      if (live_preview_url && !isValidHttpUrl(live_preview_url)) {
        return res.status(400).json({ error: 'Live preview URL must start with http:// or https://.' });
      }
      const thumb =
        thumbnail_url && isValidImageReference(thumbnail_url)
          ? thumbnail_url
          : '/src/assets/images/listing_saas_analytics_1796728115550.jpg';

      const cleanGallery = Array.isArray(gallery_urls)
        ? gallery_urls.filter((u) => isValidImageReference(u)).slice(0, 6)
        : [thumb];
      if (!cleanGallery.includes(thumb)) cleanGallery.unshift(thumb);

      const now = new Date().toISOString();
      const newListing: WebsiteListing = {
        id: `web_${crypto.randomUUID().slice(0, 8)}`,
        seller_id: req.user!.id,
        category_id: cleanCatId,
        title: cleanTitle,
        slug: `${slugify(cleanTitle)}-${crypto.randomBytes(2).toString('hex')}`,
        tagline: cleanTagline.slice(0, 220),
        description: cleanDesc.slice(0, 5000),
        price: Math.round(cleanPrice),
        tech_stack: Array.isArray(tech_stack)
          ? tech_stack.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
          : [],
        features: Array.isArray(features)
          ? features.map((f) => String(f).trim()).filter(Boolean).slice(0, 15)
          : [],
        live_preview_url: live_preview_url ? String(live_preview_url).trim() : '',
        thumbnail_url: thumb,
        gallery_urls: cleanGallery,
        monthly_revenue: Math.max(0, Number(monthly_revenue || 0)),
        monthly_traffic: Math.max(0, Number(monthly_traffic || 0)),
        status: 'pending',
        rejection_reason: '',
        is_featured: false,
        is_trending: false,
        views_count: 0,
        created_at: now,
        updated_at: now,
      };

      db.websites.push(newListing);
      await saveDb(db);
      return res.status(201).json({ listing: enrichWebsite(newListing) });
    }
  );

  app.patch(
    '/api/seller/listings/:id',
    requireAuth,
    requireRole('seller', 'admin'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const listing = db.websites.find((w) => w.id === req.params.id);
      if (!listing) return res.status(404).json({ error: 'Listing not found.' });
      if (listing.seller_id !== req.user!.id && req.user!.role !== 'admin') {
        return res.status(403).json({ error: 'You can only edit your own listings.' });
      }

      const {
        title,
        category_id,
        tagline,
        description,
        price,
        tech_stack,
        features,
        live_preview_url,
        thumbnail_url,
        gallery_urls,
        monthly_revenue,
        monthly_traffic,
      } = req.body as Partial<WebsiteListing>;

      if (typeof title === 'string' && title.trim().length >= 4) {
        listing.title = title.trim().slice(0, 120);
      }
      if (typeof category_id === 'string' && db.categories.some((c) => c.id === category_id)) {
        listing.category_id = category_id;
      }
      if (typeof tagline === 'string' && tagline.trim().length >= 8) {
        listing.tagline = tagline.trim().slice(0, 220);
      }
      if (typeof description === 'string' && description.trim().length >= 20) {
        listing.description = description.trim().slice(0, 5000);
      }
      if (price !== undefined && Number.isFinite(Number(price)) && Number(price) >= 10) {
        listing.price = Math.round(Number(price));
      }
      if (Array.isArray(tech_stack)) {
        listing.tech_stack = tech_stack.map((t) => String(t).trim()).filter(Boolean).slice(0, 12);
      }
      if (Array.isArray(features)) {
        listing.features = features.map((f) => String(f).trim()).filter(Boolean).slice(0, 15);
      }
      if (typeof live_preview_url === 'string') {
        if (live_preview_url && !isValidHttpUrl(live_preview_url)) {
          return res.status(400).json({ error: 'Invalid live preview URL.' });
        }
        listing.live_preview_url = live_preview_url.trim();
      }
      if (typeof thumbnail_url === 'string' && isValidImageReference(thumbnail_url)) {
        listing.thumbnail_url = thumbnail_url;
      }
      if (Array.isArray(gallery_urls)) {
        listing.gallery_urls = gallery_urls.filter((u) => isValidImageReference(u)).slice(0, 6);
      }
      if (monthly_revenue !== undefined) {
        listing.monthly_revenue = Math.max(0, Number(monthly_revenue || 0));
      }
      if (monthly_traffic !== undefined) {
        listing.monthly_traffic = Math.max(0, Number(monthly_traffic || 0));
      }
      // If a seller edits a rejected listing, send back to pending review
      if (req.user!.role !== 'admin' && listing.status === 'rejected') {
        listing.status = 'pending';
        listing.rejection_reason = '';
      }
      listing.updated_at = new Date().toISOString();

      await saveDb(db);
      return res.json({ listing: enrichWebsite(listing) });
    }
  );

  app.delete(
    '/api/seller/listings/:id',
    requireAuth,
    requireRole('seller', 'admin'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const idx = db.websites.findIndex((w) => w.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: 'Listing not found.' });
      if (db.websites[idx].seller_id !== req.user!.id && req.user!.role !== 'admin') {
        return res.status(403).json({ error: 'You can only delete your own listings.' });
      }
      db.websites.splice(idx, 1);
      await saveDb(db);
      return res.json({ deleted: true });
    }
  );

  app.get(
    '/api/seller/orders',
    requireAuth,
    requireRole('seller', 'admin'),
    (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const orders = db.orders
        .filter((o) => o.seller_id === req.user!.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((o) => {
          const website = db.websites.find((w) => w.id === o.website_id);
          const buyer = db.profiles.find((p) => p.id === o.buyer_id);
          const payment = db.payments
            .filter((p) => p.order_id === o.id)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
          return {
            ...o,
            website_title: website?.title || 'Website',
            website_thumbnail: website?.thumbnail_url || '',
            buyer_name: buyer?.full_name || 'Buyer',
            buyer_email: buyer?.email || '',
            payment: payment || null,
          };
        });
      res.json({ orders });
    }
  );

  app.post(
    '/api/seller/orders/:id/deliver',
    requireAuth,
    requireRole('seller', 'admin'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const order = db.orders.find((o) => o.id === req.params.id);
      if (!order) return res.status(404).json({ error: 'Order not found.' });
      if (order.seller_id !== req.user!.id && req.user!.role !== 'admin') {
        return res.status(403).json({ error: 'Not authorized to deliver this order.' });
      }
      if (order.status !== 'paid_verified' && order.status !== 'delivered') {
        return res.status(400).json({
          error: 'Delivery can only be submitted after admin verifies buyer payment.',
        });
      }

      const { delivery_url, delivery_notes } = req.body as {
        delivery_url?: string;
        delivery_notes?: string;
      };
      const cleanUrl = String(delivery_url || '').trim();
      const cleanNotes = String(delivery_notes || '').trim();
      if (!isValidHttpUrl(cleanUrl)) {
        return res
          .status(400)
          .json({ error: 'Delivery URL (repository / archive link) must start with http:// or https://.' });
      }
      if (cleanNotes.length < 6) {
        return res.status(400).json({ error: 'Please include clear transfer instructions or credentials notes.' });
      }

      order.delivery_url = cleanUrl;
      order.delivery_notes = cleanNotes.slice(0, 2000);
      order.delivered_at = new Date().toISOString();
      order.status = 'delivered';
      order.updated_at = new Date().toISOString();
      await saveDb(db);
      return res.json({ order });
    }
  );

  // --- BUYER ORDERS & PAYMENTS ---
  app.get('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const orders = db.orders
      .filter((o) => o.buyer_id === req.user!.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((o) => {
        const website = db.websites.find((w) => w.id === o.website_id);
        const seller = db.profiles.find((p) => p.id === o.seller_id);
        const payment = db.payments
          .filter((p) => p.order_id === o.id)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        return {
          ...o,
          website_title: website?.title || 'Website',
          website_thumbnail: website?.thumbnail_url || '',
          seller_name: seller?.full_name || 'Seller',
          seller_id: o.seller_id,
          payment: payment || null,
        };
      });
    res.json({ orders });
  });

  app.post('/api/orders', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { website_id } = req.body as { website_id?: string };
    const db = loadDb();
    const website = db.websites.find((w) => w.id === website_id && w.status === 'approved');
    if (!website) return res.status(404).json({ error: 'Approved website listing not found.' });
    if (website.seller_id === req.user!.id) {
      return res.status(400).json({ error: 'You cannot purchase your own website listing.' });
    }

    const now = new Date().toISOString();
    const orderNumber = `WM-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
    const newOrder = {
      id: `ord_${crypto.randomUUID().slice(0, 8)}`,
      order_number: orderNumber,
      website_id: website.id,
      buyer_id: req.user!.id,
      seller_id: website.seller_id,
      amount: website.price,
      status: 'pending_payment' as const,
      delivery_url: '',
      delivery_notes: '',
      delivered_at: null,
      created_at: now,
      updated_at: now,
    };

    db.orders.push(newOrder);
    await saveDb(db);
    return res.status(201).json({ order: newOrder });
  });

  app.post('/api/payments', requireAuth, async (req: AuthenticatedRequest, res) => {
    const { order_id, method, transaction_ref, sender_account, proof_url, notes } = req.body as {
      order_id?: string;
      method?: PaymentMethod;
      transaction_ref?: string;
      sender_account?: string;
      proof_url?: string;
      notes?: string;
    };

    const db = loadDb();
    const order = db.orders.find((o) => o.id === order_id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.buyer_id !== req.user!.id) {
      return res.status(403).json({ error: 'You can only submit payment for your own orders.' });
    }
    if (order.status === 'paid_verified' || order.status === 'delivered' || order.status === 'completed') {
      return res.status(400).json({ error: 'Payment for this order is already verified.' });
    }

    const validMethods: PaymentMethod[] = ['bank_transfer', 'jazzcash', 'easypaisa'];
    if (!method || !validMethods.includes(method)) {
      return res.status(400).json({
        error: 'Please choose Bank Transfer, JazzCash, or Easypaisa for manual payment submission.',
      });
    }
    const cleanRef = String(transaction_ref || '').trim();
    const cleanSender = String(sender_account || '').trim();
    if (cleanRef.length < 4) {
      return res.status(400).json({ error: 'Please enter the transaction reference / TID.' });
    }
    if (cleanSender.length < 4) {
      return res.status(400).json({ error: 'Please enter the sender account name or phone number.' });
    }
    if (proof_url && !isValidImageReference(proof_url)) {
      return res.status(400).json({ error: 'Invalid payment proof image URL.' });
    }

    const payment = {
      id: `pay_${crypto.randomUUID().slice(0, 8)}`,
      order_id: order.id,
      buyer_id: req.user!.id,
      method,
      amount: order.amount,
      transaction_ref: cleanRef.slice(0, 80),
      sender_account: cleanSender.slice(0, 120),
      proof_url: proof_url || '',
      notes: String(notes || '').trim().slice(0, 500),
      status: 'pending_verification' as const,
      admin_notes: '',
      verified_by: null,
      verified_at: null,
      created_at: new Date().toISOString(),
    };

    db.payments.push(payment);
    order.status = 'payment_submitted';
    order.updated_at = new Date().toISOString();
    await saveDb(db);

    return res.status(201).json({ payment, order });
  });

  app.post('/api/orders/:id/confirm-receipt', requireAuth, async (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found.' });
    if (order.buyer_id !== req.user!.id) {
      return res.status(403).json({ error: 'Only the buyer can confirm receipt.' });
    }
    if (order.status !== 'delivered') {
      return res.status(400).json({ error: 'Order must be delivered before confirming receipt.' });
    }
    order.status = 'completed';
    order.updated_at = new Date().toISOString();
    await saveDb(db);
    return res.json({ order });
  });

  // --- ADMIN ROUTES ---
  app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
    const db = loadDb();
    const verifiedPayments = db.payments.filter((p) => p.status === 'verified');
    const totalVolume = verifiedPayments.reduce((acc, p) => acc + p.amount, 0);

    const enrichedOrders = db.orders
      .map((o) => {
        const website = db.websites.find((w) => w.id === o.website_id);
        const buyer = db.profiles.find((p) => p.id === o.buyer_id);
        const seller = db.profiles.find((p) => p.id === o.seller_id);
        const payment = db.payments
          .filter((p) => p.order_id === o.id)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
        return {
          ...o,
          website_title: website?.title || 'Website',
          buyer_name: buyer?.full_name || 'Buyer',
          buyer_email: buyer?.email || '',
          seller_name: seller?.full_name || 'Seller',
          payment: payment || null,
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const enrichedMessages = db.messages
      .map((m) => {
        const sender = db.profiles.find((p) => p.id === m.sender_id);
        const recipient = db.profiles.find((p) => p.id === m.recipient_id);
        const website = m.website_id ? db.websites.find((w) => w.id === m.website_id) : null;
        return {
          ...m,
          sender_name: sender?.full_name || 'User',
          sender_email: sender?.email || '',
          recipient_name: recipient?.full_name || 'User',
          website_title: website?.title || null,
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    res.json({
      stats: {
        total_users: db.profiles.length,
        total_sellers: db.profiles.filter((p) => p.role === 'seller').length,
        total_buyers: db.profiles.filter((p) => p.role === 'buyer').length,
        total_listings: db.websites.length,
        pending_listings: db.websites.filter((w) => w.status === 'pending').length,
        approved_listings: db.websites.filter((w) => w.status === 'approved').length,
        total_orders: db.orders.length,
        pending_payments: db.payments.filter((p) => p.status === 'pending_verification').length,
        verified_volume: totalVolume,
      },
      users: db.profiles.map(toPublicProfile),
      listings: [...db.websites]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(enrichWebsite),
      orders: enrichedOrders,
      categories: [...db.categories].sort((a, b) => a.sort_order - b.sort_order),
      reviews: [...db.reviews].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      messages: enrichedMessages,
      settings: db.site_settings,
    });
  });

  app.patch(
    '/api/admin/listings/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      const listing = db.websites.find((w) => w.id === req.params.id);
      if (!listing) return res.status(404).json({ error: 'Listing not found.' });

      const {
        status,
        rejection_reason,
        is_featured,
        is_trending,
        title,
        tagline,
        description,
        price,
        category_id,
      } = req.body as {
        status?: ListingStatus;
        rejection_reason?: string;
        is_featured?: boolean;
        is_trending?: boolean;
        title?: string;
        tagline?: string;
        description?: string;
        price?: number;
        category_id?: string;
      };

      if (status && ['pending', 'approved', 'rejected'].includes(status)) {
        listing.status = status;
        if (status === 'approved') listing.rejection_reason = '';
      }
      if (typeof rejection_reason === 'string') {
        listing.rejection_reason = rejection_reason.trim().slice(0, 400);
      }
      if (typeof is_featured === 'boolean') listing.is_featured = is_featured;
      if (typeof is_trending === 'boolean') listing.is_trending = is_trending;
      if (typeof title === 'string' && title.trim().length >= 4) listing.title = title.trim();
      if (typeof tagline === 'string' && tagline.trim().length >= 8) {
        listing.tagline = tagline.trim().slice(0, 220);
      }
      if (typeof description === 'string' && description.trim().length >= 20) {
        listing.description = description.trim().slice(0, 5000);
      }
      if (price !== undefined && Number(price) >= 10) listing.price = Math.round(Number(price));
      if (category_id && db.categories.some((c) => c.id === category_id)) {
        listing.category_id = category_id;
      }
      listing.updated_at = new Date().toISOString();

      await saveDb(db);
      return res.json({ listing: enrichWebsite(listing) });
    }
  );

  app.delete(
    '/api/admin/listings/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      const idx = db.websites.findIndex((w) => w.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: 'Listing not found.' });
      db.websites.splice(idx, 1);
      await saveDb(db);
      return res.json({ deleted: true });
    }
  );

  app.patch(
    '/api/admin/payments/:id/verify',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const payment = db.payments.find((p) => p.id === req.params.id);
      if (!payment) return res.status(404).json({ error: 'Payment record not found.' });
      const order = db.orders.find((o) => o.id === payment.order_id);
      if (!order) return res.status(404).json({ error: 'Associated order not found.' });

      const { action, admin_notes } = req.body as {
        action?: 'verify' | 'reject';
        admin_notes?: string;
      };
      if (action !== 'verify' && action !== 'reject') {
        return res.status(400).json({ error: 'Action must be verify or reject.' });
      }

      const now = new Date().toISOString();
      payment.admin_notes = String(admin_notes || '').trim().slice(0, 400);
      payment.verified_by = req.user!.id;
      payment.verified_at = now;

      if (action === 'verify') {
        payment.status = 'verified';
        order.status = 'paid_verified';
      } else {
        payment.status = 'rejected';
        order.status = 'pending_payment';
      }
      order.updated_at = now;

      await saveDb(db);
      return res.json({ payment, order });
    }
  );

  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireRole('admin'),
    async (req: AuthenticatedRequest, res) => {
      const db = loadDb();
      const user = db.profiles.find((p) => p.id === req.params.id);
      if (!user) return res.status(404).json({ error: 'User not found.' });
      const { role, status, verified } = req.body as {
        role?: UserRole;
        status?: 'active' | 'suspended';
        verified?: boolean;
      };
      if (user.id === req.user!.id && status === 'suspended') {
        return res.status(400).json({ error: 'You cannot suspend your own admin account.' });
      }
      if (role && ['buyer', 'seller', 'admin'].includes(role)) {
        user.role = role;
      }
      if (status && ['active', 'suspended'].includes(status)) {
        user.status = status;
      }
      if (typeof verified === 'boolean') {
        user.verified = verified;
      }
      await saveDb(db);
      return res.json({ user: toPublicProfile(user) });
    }
  );

  app.post(
    '/api/admin/categories',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      const { name, description } = req.body as { name?: string; description?: string };
      const cleanName = String(name || '').trim();
      if (cleanName.length < 2) {
        return res.status(400).json({ error: 'Category name is required.' });
      }
      const slug = slugify(cleanName);
      if (db.categories.some((c) => c.slug === slug)) {
        return res.status(409).json({ error: 'A category with this name already exists.' });
      }
      const category = {
        id: `cat_${crypto.randomUUID().slice(0, 6)}`,
        name: cleanName,
        slug,
        description: String(description || '').trim().slice(0, 240),
        sort_order: db.categories.length + 1,
        created_at: new Date().toISOString(),
      };
      db.categories.push(category);
      await saveDb(db);
      return res.status(201).json({ category });
    }
  );

  app.patch(
    '/api/admin/categories/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      const cat = db.categories.find((c) => c.id === req.params.id);
      if (!cat) return res.status(404).json({ error: 'Category not found.' });
      const { name, description } = req.body as { name?: string; description?: string };
      if (typeof name === 'string' && name.trim().length >= 2) {
        cat.name = name.trim();
        cat.slug = slugify(name);
      }
      if (typeof description === 'string') {
        cat.description = description.trim().slice(0, 240);
      }
      await saveDb(db);
      return res.json({ category: cat });
    }
  );

  app.delete(
    '/api/admin/categories/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      if (db.websites.some((w) => w.category_id === req.params.id)) {
        return res.status(400).json({
          error: 'Cannot delete a category that still contains website listings.',
        });
      }
      const idx = db.categories.findIndex((c) => c.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: 'Category not found.' });
      db.categories.splice(idx, 1);
      await saveDb(db);
      return res.json({ deleted: true });
    }
  );

  app.patch(
    '/api/admin/reviews/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      const review = db.reviews.find((r) => r.id === req.params.id);
      if (!review) return res.status(404).json({ error: 'Review not found.' });
      const { approved } = req.body as { approved?: boolean };
      if (typeof approved === 'boolean') review.approved = approved;
      await saveDb(db);
      return res.json({ review });
    }
  );

  app.delete(
    '/api/admin/reviews/:id',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      const idx = db.reviews.findIndex((r) => r.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: 'Review not found.' });
      db.reviews.splice(idx, 1);
      await saveDb(db);
      return res.json({ deleted: true });
    }
  );

  app.patch(
    '/api/admin/settings',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      const db = loadDb();
      const s = db.site_settings;
      const body = req.body as Partial<typeof s>;

      if (typeof body.marketplace_name === 'string' && body.marketplace_name.trim()) {
        s.marketplace_name = body.marketplace_name.trim().slice(0, 60);
      }
      if (typeof body.hero_headline === 'string' && body.hero_headline.trim()) {
        s.hero_headline = body.hero_headline.trim().slice(0, 180);
      }
      if (typeof body.hero_subheadline === 'string' && body.hero_subheadline.trim()) {
        s.hero_subheadline = body.hero_subheadline.trim().slice(0, 320);
      }
      if (body.commission_rate !== undefined && Number.isFinite(Number(body.commission_rate))) {
        s.commission_rate = Math.min(35, Math.max(0, Number(body.commission_rate)));
      }
      if (typeof body.support_email === 'string') s.support_email = body.support_email.trim();
      if (typeof body.bank_name === 'string') s.bank_name = body.bank_name.trim();
      if (typeof body.bank_account_title === 'string')
        s.bank_account_title = body.bank_account_title.trim();
      if (typeof body.bank_iban === 'string') s.bank_iban = body.bank_iban.trim();
      if (typeof body.jazzcash_title === 'string') s.jazzcash_title = body.jazzcash_title.trim();
      if (typeof body.jazzcash_number === 'string') s.jazzcash_number = body.jazzcash_number.trim();
      if (typeof body.easypaisa_title === 'string') s.easypaisa_title = body.easypaisa_title.trim();
      if (typeof body.easypaisa_number === 'string')
        s.easypaisa_number = body.easypaisa_number.trim();
      if (typeof body.maintenance_mode === 'boolean') s.maintenance_mode = body.maintenance_mode;

      s.updated_at = new Date().toISOString();
      await saveDb(db);
      return res.json({ settings: s });
    }
  );

  app.get(
    '/api/admin/supabase-status',
    async (req: AuthenticatedRequest, res) => {
      let authorizedAdmin = req.user?.role === 'admin';

      if (!authorizedAdmin) {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
          const accessToken = authHeader.slice('Bearer '.length).trim();
          const authUser = await verifySupabaseAccessToken(accessToken);
          const userClient = authUser ? createUserScopedSupabaseClient(accessToken) : null;
          if (authUser && userClient) {
            const { data: prof } = await userClient
              .from('profiles')
              .select('role, status')
              .eq('id', authUser.id)
              .maybeSingle();
            if (prof && prof.role === 'admin' && prof.status === 'active') {
              authorizedAdmin = true;
            }
          }
        }
      }

      if (!authorizedAdmin) {
        return res.status(403).json({ error: 'Administrator access required.' });
      }

      const status = await checkSupabaseStatus();
      const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
      const storageMigrationPath = path.resolve(process.cwd(), 'supabase', 'storage_migration.sql');
      const [schemaSql, storageMigrationSql] = await Promise.all([
        fs.existsSync(schemaPath) ? fs.promises.readFile(schemaPath, 'utf8') : Promise.resolve(''),
        fs.existsSync(storageMigrationPath)
          ? fs.promises.readFile(storageMigrationPath, 'utf8')
          : Promise.resolve(''),
      ]);
      return res.json({ status, schemaSql, storageMigrationSql });
    }
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite middleware in dev / static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof (err as any)?.status === 'number' ? (err as any).status : 500;
    const message =
      status === 400 ? 'Invalid JSON request payload.' : 'Internal server error.';
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WebMarket server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
