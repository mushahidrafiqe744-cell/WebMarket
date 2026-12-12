import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedServerClient: SupabaseClient | null = null;

export function getSupabaseEnv() {
  const url =
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    '';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';
  return { url: url.trim(), key: key.trim(), hasServiceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) };
}

export function getSupabaseServerClient(): SupabaseClient | null {
  const { url, key } = getSupabaseEnv();
  if (!url || !key) return null;
  if (!cachedServerClient) {
    cachedServerClient = createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedServerClient;
}

export function createUserScopedSupabaseClient(accessToken: string): SupabaseClient | null {
  const { url } = getSupabaseEnv();
  const anonOrPublishableKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  if (!url || !anonOrPublishableKey || !accessToken) return null;

  return createClient(url, anonOrPublishableKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function verifySupabaseAccessToken(accessToken: string) {
  const client = getSupabaseServerClient();
  if (!client || !accessToken) return null;
  const { data, error } = await client.auth.getUser(accessToken);
  if (error || !data?.user) return null;
  return data.user;
}

export function getAuthorizedAdminEmail(): string {
  return (process.env.AUTHORIZED_ADMIN_EMAIL || 'mushahidrafiqe744@gmail.com').trim().toLowerCase();
}

export function isAuthorizedAdminEmail(email: string): boolean {
  const configured = getAuthorizedAdminEmail();
  if (!configured) return false;
  return email.trim().toLowerCase() === configured;
}

async function probeStorageBucketExists(url: string, anonKey: string, bucket: string): Promise<boolean> {
  try {
    const probeClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await probeClient.storage
      .from(bucket)
      .upload('__status_probe__.txt', new Uint8Array([120]), { contentType: 'text/plain' });
    if (!error) return true;
    return !error.message.toLowerCase().includes('bucket not found');
  } catch {
    return false;
  }
}

export async function checkSupabaseStatus(): Promise<{
  configured: boolean;
  reachable: boolean;
  tablesReady: boolean;
  hasServiceRole: boolean;
  projectHost: string;
  emailAutoconfirm: boolean | null;
  buckets: Record<'website-images' | 'user-avatars' | 'payment-proofs', boolean>;
  message: string;
}> {
  const { url, key, hasServiceRole } = getSupabaseEnv();
  const emptyBuckets = {
    'website-images': false,
    'user-avatars': false,
    'payment-proofs': false,
  };
  if (!url || !key) {
    return {
      configured: false,
      reachable: false,
      tablesReady: false,
      hasServiceRole: false,
      projectHost: '',
      emailAutoconfirm: null,
      buckets: emptyBuckets,
      message: 'Supabase environment variables are not configured.',
    };
  }

  let projectHost = '';
  try {
    projectHost = new URL(url).host;
  } catch {
    projectHost = 'invalid-url';
  }

  const anonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    key
  ).trim();

  try {
    const client = getSupabaseServerClient()!;
    const [{ error }, authSettingsRes, websiteImagesOk, userAvatarsOk, paymentProofsOk] =
      await Promise.all([
        client.from('categories').select('id').limit(1),
        fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, {
          headers: { apikey: anonKey },
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        probeStorageBucketExists(url, anonKey, 'website-images'),
        probeStorageBucketExists(url, anonKey, 'user-avatars'),
        probeStorageBucketExists(url, anonKey, 'payment-proofs'),
      ]);

    const emailAutoconfirm =
      typeof authSettingsRes?.mailer_autoconfirm === 'boolean'
        ? authSettingsRes.mailer_autoconfirm
        : null;
    const buckets = {
      'website-images': websiteImagesOk,
      'user-avatars': userAvatarsOk,
      'payment-proofs': paymentProofsOk,
    };

    if (!error) {
      return {
        configured: true,
        reachable: true,
        tablesReady: true,
        hasServiceRole,
        projectHost,
        emailAutoconfirm,
        buckets,
        message: 'Connected to Supabase and marketplace schema is initialized.',
      };
    }
    if (error.code === 'PGRST205' || error.code === '42P01') {
      return {
        configured: true,
        reachable: true,
        tablesReady: false,
        hasServiceRole,
        projectHost,
        emailAutoconfirm,
        buckets,
        message:
          'Connected to Supabase project, but tables have not been created yet. Run supabase/schema.sql in your Supabase SQL Editor.',
      };
    }
    return {
      configured: true,
      reachable: true,
      tablesReady: false,
      hasServiceRole,
      projectHost,
      emailAutoconfirm,
      buckets,
      message: error.message || 'Supabase responded with an error.',
    };
  } catch (err: any) {
    return {
      configured: true,
      reachable: false,
      tablesReady: false,
      hasServiceRole,
      projectHost,
      emailAutoconfirm: null,
      buckets: emptyBuckets,
      message: err?.message || 'Could not reach Supabase endpoint.',
    };
  }
}
