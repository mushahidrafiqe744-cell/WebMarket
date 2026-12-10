-- WebMarket Non-Destructive Storage Migration
-- Creates `user-avatars` (public read) and `payment-proofs` (private) buckets
-- and applies folder-scoped Storage RLS policies without overwriting existing buckets
-- or deleting existing files in `website-images`.
--
-- Execute in: Supabase Dashboard -> SQL Editor

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('user-avatars', 'user-avatars', TRUE),
  ('payment-proofs', 'payment-proofs', FALSE)
ON CONFLICT (id) DO NOTHING;

-- 1. user-avatars policies (Public read; active authenticated user folder-scoped upload/update/delete)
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

-- 2. payment-proofs policies (STRICTLY PRIVATE: only uploader or admin can read/sign URLs; folder-scoped upload)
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
