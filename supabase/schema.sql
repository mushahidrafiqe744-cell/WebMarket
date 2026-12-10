-- WebMarket Relational Schema for Supabase (PostgreSQL + RLS + Triggers + Storage)
-- Paste and execute this script in your Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'buyer' CHECK (role IN ('buyer', 'seller', 'admin')),
  avatar_url TEXT DEFAULT '',
  company TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Categories
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Websites
CREATE TABLE IF NOT EXISTS public.websites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id),
  title TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  tagline TEXT NOT NULL,
  description TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL CHECK (price >= 10),
  tech_stack TEXT[] NOT NULL DEFAULT '{}',
  features TEXT[] NOT NULL DEFAULT '{}',
  live_preview_url TEXT DEFAULT '',
  thumbnail_url TEXT NOT NULL,
  gallery_urls TEXT[] NOT NULL DEFAULT '{}',
  monthly_revenue NUMERIC(12,2) NOT NULL DEFAULT 0,
  monthly_traffic INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT DEFAULT '',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_trending BOOLEAN NOT NULL DEFAULT FALSE,
  views_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Orders
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES public.profiles(id),
  seller_id UUID NOT NULL REFERENCES public.profiles(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (
    status IN ('pending_payment', 'payment_submitted', 'paid_verified', 'delivered', 'completed', 'cancelled', 'rejected')
  ),
  delivery_url TEXT DEFAULT '',
  delivery_notes TEXT DEFAULT '',
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Payments
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES public.profiles(id),
  method TEXT NOT NULL CHECK (method IN ('bank_transfer', 'jazzcash', 'easypaisa', 'gateway_future')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  transaction_ref TEXT NOT NULL,
  sender_account TEXT NOT NULL,
  proof_url TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'verified', 'rejected')),
  admin_notes TEXT DEFAULT '',
  verified_by UUID REFERENCES public.profiles(id),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Reviews
CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL DEFAULT '',
  author_role TEXT NOT NULL DEFAULT 'Community Member',
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  approved BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  website_id UUID REFERENCES public.websites(id) ON DELETE SET NULL,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Favorites
CREATE TABLE IF NOT EXISTS public.favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, website_id)
);

-- 9. Site Settings
CREATE TABLE IF NOT EXISTS public.site_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  marketplace_name TEXT NOT NULL DEFAULT 'WebMarket',
  hero_headline TEXT NOT NULL,
  hero_subheadline TEXT NOT NULL,
  commission_rate NUMERIC(5,2) NOT NULL DEFAULT 8.0,
  support_email TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  bank_account_title TEXT NOT NULL,
  bank_iban TEXT NOT NULL,
  jazzcash_title TEXT NOT NULL,
  jazzcash_number TEXT NOT NULL,
  easypaisa_title TEXT NOT NULL,
  easypaisa_number TEXT NOT NULL,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helper Functions
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND status = 'active'
  );
$$ LANGUAGE SQL SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE role = 'admin'
  );
$$ LANGUAGE SQL SECURITY DEFINER STABLE SET search_path = public;

-- One-time first-run admin claim RPC (only succeeds if zero admins exist and caller email is confirmed)
CREATE OR REPLACE FUNCTION public.claim_first_admin()
RETURNS public.profiles AS $$
DECLARE
  current_uid UUID := auth.uid();
  updated_profile public.profiles;
BEGIN
  IF current_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to claim administrator access.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = current_uid AND (email_confirmed_at IS NOT NULL OR confirmed_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Email confirmation is required before claiming administrator access.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') THEN
    RAISE EXCEPTION 'An administrator account already exists.';
  END IF;

  UPDATE public.profiles
  SET role = 'admin', verified = TRUE, status = 'active'
  WHERE id = current_uid
  RETURNING * INTO updated_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  RETURN updated_profile;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Safe public view counter RPC
CREATE OR REPLACE FUNCTION public.increment_website_views(website_uuid UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE public.websites
  SET views_count = views_count + 1
  WHERE id = website_uuid AND status = 'approved';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Automatic profile creation on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  req_role TEXT := COALESCE(NEW.raw_user_meta_data->>'role', 'buyer');
  safe_role TEXT := CASE WHEN req_role = 'seller' THEN 'seller' ELSE 'buyer' END;
  safe_name TEXT := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1));
  safe_company TEXT := COALESCE(TRIM(NEW.raw_user_meta_data->>'company'), '');
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, company)
  VALUES (NEW.id, NEW.email, safe_name, safe_role, safe_company)
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Prevent non-admin users from escalating privileges on profiles
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT public.is_admin() THEN
    NEW.role := OLD.role;
    NEW.verified := OLD.verified;
    NEW.status := OLD.status;
    NEW.email := OLD.email;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_profile_columns ON public.profiles;
CREATE TRIGGER trg_guard_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_columns();

-- Prevent sellers from self-approving or featuring websites
CREATE OR REPLACE FUNCTION public.guard_website_moderation_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT public.is_admin() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.status := 'pending';
      NEW.is_featured := FALSE;
      NEW.is_trending := FALSE;
      NEW.rejection_reason := '';
    ELSIF TG_OP = 'UPDATE' THEN
      IF OLD.status = 'rejected' THEN
        NEW.status := 'pending';
        NEW.rejection_reason := '';
      ELSE
        NEW.status := OLD.status;
      END IF;
      NEW.is_featured := OLD.is_featured;
      NEW.is_trending := OLD.is_trending;
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_website_columns ON public.websites;
CREATE TRIGGER trg_guard_website_columns
  BEFORE INSERT OR UPDATE ON public.websites
  FOR EACH ROW EXECUTE FUNCTION public.guard_website_moderation_columns();

-- Prevent buyers or sellers from forging admin payment verification or delivery states
CREATE OR REPLACE FUNCTION public.guard_order_workflow_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF NOT public.is_admin() THEN
    NEW.order_number := OLD.order_number;
    NEW.website_id := OLD.website_id;
    NEW.buyer_id := OLD.buyer_id;
    NEW.seller_id := OLD.seller_id;
    NEW.amount := OLD.amount;

    IF auth.uid() = OLD.buyer_id THEN
      NEW.delivery_url := OLD.delivery_url;
      NEW.delivery_notes := OLD.delivery_notes;
      NEW.delivered_at := OLD.delivered_at;
      IF NOT (
        (OLD.status = 'pending_payment' AND NEW.status = 'payment_submitted') OR
        (OLD.status = 'delivered' AND NEW.status = 'completed') OR
        (NEW.status = OLD.status)
      ) THEN
        RAISE EXCEPTION 'Unauthorized buyer order status transition.';
      END IF;
    ELSIF auth.uid() = OLD.seller_id THEN
      IF NOT (
        (OLD.status IN ('paid_verified', 'delivered') AND NEW.status = 'delivered') OR
        (NEW.status = OLD.status)
      ) THEN
        RAISE EXCEPTION 'Delivery is only permitted after admin payment verification.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Not authorized to modify this order.';
    END IF;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_guard_order_columns ON public.orders;
CREATE TRIGGER trg_guard_order_columns
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_workflow_columns();

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Public read profiles" ON public.profiles;
CREATE POLICY "Public read profiles" ON public.profiles FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Users insert own profile" ON public.profiles;
CREATE POLICY "Users insert own profile" ON public.profiles FOR INSERT
  WITH CHECK (id = auth.uid() AND role IN ('buyer', 'seller'));

DROP POLICY IF EXISTS "Users update own profile or admin" ON public.profiles;
CREATE POLICY "Users update own profile or admin" ON public.profiles FOR UPDATE
  USING (id = auth.uid() OR public.is_admin());

-- Categories Policies
DROP POLICY IF EXISTS "Public read categories" ON public.categories;
CREATE POLICY "Public read categories" ON public.categories FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Admin manage categories" ON public.categories;
CREATE POLICY "Admin manage categories" ON public.categories FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Websites Policies
DROP POLICY IF EXISTS "Public read approved websites" ON public.websites;
CREATE POLICY "Public read approved websites" ON public.websites FOR SELECT
  USING (status = 'approved' OR seller_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Seller insert own website" ON public.websites;
CREATE POLICY "Seller insert own website" ON public.websites FOR INSERT
  WITH CHECK (
    seller_id = auth.uid() AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('seller', 'admin') AND status = 'active')
  );

DROP POLICY IF EXISTS "Seller update own website" ON public.websites;
CREATE POLICY "Seller update own website" ON public.websites FOR UPDATE
  USING (seller_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Seller delete own website" ON public.websites;
CREATE POLICY "Seller delete own website" ON public.websites FOR DELETE
  USING (seller_id = auth.uid() OR public.is_admin());

-- Orders Policies
DROP POLICY IF EXISTS "Participants read orders" ON public.orders;
CREATE POLICY "Participants read orders" ON public.orders FOR SELECT
  USING (buyer_id = auth.uid() OR seller_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Buyers create orders" ON public.orders;
CREATE POLICY "Buyers create orders" ON public.orders FOR INSERT
  WITH CHECK (buyer_id = auth.uid() AND status = 'pending_payment');

DROP POLICY IF EXISTS "Order workflow updates" ON public.orders;
CREATE POLICY "Order workflow updates" ON public.orders FOR UPDATE
  USING (buyer_id = auth.uid() OR seller_id = auth.uid() OR public.is_admin());

-- Payments Policies
DROP POLICY IF EXISTS "Participants read payments" ON public.payments;
CREATE POLICY "Participants read payments" ON public.payments FOR SELECT
  USING (
    buyer_id = auth.uid() OR
    public.is_admin() OR
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.seller_id = auth.uid())
  );

DROP POLICY IF EXISTS "Buyers submit payments" ON public.payments;
CREATE POLICY "Buyers submit payments" ON public.payments FOR INSERT
  WITH CHECK (buyer_id = auth.uid() AND status = 'pending_verification');

DROP POLICY IF EXISTS "Admin verify payments" ON public.payments;
CREATE POLICY "Admin verify payments" ON public.payments FOR UPDATE
  USING (public.is_admin());

-- Reviews Policies
DROP POLICY IF EXISTS "Public read approved reviews" ON public.reviews;
CREATE POLICY "Public read approved reviews" ON public.reviews FOR SELECT
  USING (approved = TRUE OR user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Authenticated create reviews" ON public.reviews;
CREATE POLICY "Authenticated create reviews" ON public.reviews FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Admin manage reviews" ON public.reviews;
CREATE POLICY "Admin manage reviews" ON public.reviews FOR UPDATE
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admin delete reviews" ON public.reviews;
CREATE POLICY "Admin delete reviews" ON public.reviews FOR DELETE
  USING (public.is_admin());

-- Messages Policies
DROP POLICY IF EXISTS "Participants read messages" ON public.messages;
CREATE POLICY "Participants read messages" ON public.messages FOR SELECT
  USING (sender_id = auth.uid() OR recipient_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "Authenticated send messages" ON public.messages;
CREATE POLICY "Authenticated send messages" ON public.messages FOR INSERT
  WITH CHECK (sender_id = auth.uid());

DROP POLICY IF EXISTS "Recipient mark message read" ON public.messages;
CREATE POLICY "Recipient mark message read" ON public.messages FOR UPDATE
  USING (recipient_id = auth.uid() OR public.is_admin());

-- Favorites Policies
DROP POLICY IF EXISTS "Owners manage favorites" ON public.favorites;
CREATE POLICY "Owners manage favorites" ON public.favorites FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Site Settings Policies
DROP POLICY IF EXISTS "Public read settings" ON public.site_settings;
CREATE POLICY "Public read settings" ON public.site_settings FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Admin update settings" ON public.site_settings;
CREATE POLICY "Admin update settings" ON public.site_settings FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Storage Buckets: public website-images & user-avatars, strictly PRIVATE payment-proofs (non-destructive)
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('website-images', 'website-images', TRUE),
  ('user-avatars', 'user-avatars', TRUE),
  ('payment-proofs', 'payment-proofs', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Clean up old shared policies if re-running
DROP POLICY IF EXISTS "Public read website images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated upload website images" ON storage.objects;
DROP POLICY IF EXISTS "Users delete own website images" ON storage.objects;

-- 1. website-images policies (Public showcase read; seller/admin folder-scoped upload; owner/admin delete)
DROP POLICY IF EXISTS "Public read website-images" ON storage.objects;
CREATE POLICY "Public read website-images" ON storage.objects FOR SELECT
  USING (bucket_id = 'website-images');

DROP POLICY IF EXISTS "Sellers upload website-images" ON storage.objects;
CREATE POLICY "Sellers upload website-images" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'website-images'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('seller', 'admin') AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Owners delete website-images" ON storage.objects;
CREATE POLICY "Owners delete website-images" ON storage.objects FOR DELETE
  USING (
    bucket_id = 'website-images'
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR auth.uid() = owner OR public.is_admin())
  );

-- 2. user-avatars policies (Public avatar read; active user folder-scoped upload/update/delete)
DROP POLICY IF EXISTS "Public read user-avatars" ON storage.objects;
CREATE POLICY "Public read user-avatars" ON storage.objects FOR SELECT
  USING (bucket_id = 'user-avatars');

DROP POLICY IF EXISTS "Users upload own avatar" ON storage.objects;
CREATE POLICY "Users upload own avatar" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'user-avatars'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Users update own avatar" ON storage.objects;
CREATE POLICY "Users update own avatar" ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'user-avatars'
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR auth.uid() = owner)
  )
  WITH CHECK (
    bucket_id = 'user-avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users delete own avatar" ON storage.objects;
CREATE POLICY "Users delete own avatar" ON storage.objects FOR DELETE
  USING (
    bucket_id = 'user-avatars'
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR auth.uid() = owner OR public.is_admin())
  );

-- 3. payment-proofs policies (STRICTLY PRIVATE: only uploader or admin can read/sign URLs; folder-scoped upload)
DROP POLICY IF EXISTS "Private read payment-proofs" ON storage.objects;
CREATE POLICY "Private read payment-proofs" ON storage.objects FOR SELECT
  USING (
    bucket_id = 'payment-proofs'
    AND auth.role() = 'authenticated'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR auth.uid() = owner
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Users upload own payment-proofs" ON storage.objects;
CREATE POLICY "Users upload own payment-proofs" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS "Admins or owners delete payment-proofs" ON storage.objects;
CREATE POLICY "Admins or owners delete payment-proofs" ON storage.objects FOR DELETE
  USING (
    bucket_id = 'payment-proofs'
    AND auth.role() = 'authenticated'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR auth.uid() = owner OR public.is_admin())
  );

-- Starter Categories
INSERT INTO public.categories (name, slug, description, sort_order) VALUES
  ('SaaS Applications', 'saas-applications', 'Subscription software, analytics dashboards, and B2B platforms ready to scale.', 1),
  ('E-Commerce Stores', 'ecommerce-stores', 'Turnkey digital storefronts with cart flows, inventory management, and clean UX.', 2),
  ('Business & Agency', 'business-agency', 'High-conversion corporate websites, agency showcases, and service portals.', 3),
  ('Fintech & Portals', 'fintech-portals', 'Treasury dashboards, payment portals, and multi-tenant client workspaces.', 4),
  ('Website Templates', 'website-templates', 'Production-grade starter kits and multi-page templates for rapid launches.', 5)
ON CONFLICT (slug) DO NOTHING;

-- Default Site Settings
INSERT INTO public.site_settings (
  id, marketplace_name, hero_headline, hero_subheadline, commission_rate,
  support_email, bank_name, bank_account_title, bank_iban,
  jazzcash_title, jazzcash_number, easypaisa_title, easypaisa_number
) VALUES (
  1,
  'WebMarket',
  'Acquire production-ready websites and profitable web apps.',
  'Curated SaaS platforms, e-commerce storefronts, and bespoke digital businesses vetted for clean code and verified transfer.',
  8.0,
  'desk@webmarket.io',
  'Meezan Bank / International Wire',
  'WebMarket Escrow Operations Ltd',
  'PK36MEZN0002140104829104',
  'WebMarket Escrow Desk',
  '0300-5550192',
  'WebMarket Escrow Desk',
  '0345-5550198'
) ON CONFLICT (id) DO NOTHING;

-- Enable Realtime for live marketplace updates (safe to re-run)
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.websites;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
