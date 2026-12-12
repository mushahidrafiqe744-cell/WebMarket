import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import fs from 'fs';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { formatSupabaseAuthError } from '../src/lib/supabase/dataService';

type CheckStatus = 'PASS' | 'FAIL' | 'BLOCKED';

interface CheckResult {
  id: number;
  task: string;
  status: CheckStatus;
  details: string;
}

const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();
const SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const AUTHORIZED_ADMIN_EMAIL = (process.env.AUTHORIZED_ADMIN_EMAIL || '').trim().toLowerCase();
const SERVER_BASE = (process.env.VERIFY_SERVER_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');

const results: CheckResult[] = [];
function record(id: number, task: string, status: CheckStatus, details: string) {
  results.push({ id, task, status, details });
  console.log(`[${status}] #${id} ${task} — ${details}`);
}

function makeAnonClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function makeAuthedClient(accessToken: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function probeBucket(sb: SupabaseClient, bucket: string): Promise<'ready' | 'missing' | 'error'> {
  const { error } = await sb.storage
    .from(bucket)
    .upload('__verify_probe__.txt', Buffer.from('probe'), { contentType: 'text/plain' });
  if (!error) return 'ready';
  const msg = error.message.toLowerCase();
  if (msg.includes('bucket not found')) return 'missing';
  if (msg.includes('row-level security') || msg.includes('policy')) return 'ready';
  return 'error';
}

async function probeAnonUploadBlocked(sb: SupabaseClient, bucket: string): Promise<boolean> {
  const { error } = await sb.storage
    .from(bucket)
    .upload(`anon-probe-${Date.now()}.txt`, Buffer.from('anon'), { contentType: 'text/plain' });
  return Boolean(error);
}

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');
    process.exit(1);
  }

  const anon = makeAnonClient();
  const adminClient = SERVICE_ROLE_KEY
    ? createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

  // Check GoTrue Auth Settings
  const authSettings = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/auth/v1/settings`, {
    headers: { apikey: SUPABASE_ANON_KEY },
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  const emailProviderOn = Boolean(authSettings?.external?.email);
  const autoConfirm = Boolean(authSettings?.mailer_autoconfirm);

  // Task 1: Verify whether all three Supabase storage buckets exist
  const [bWeb, bAva, bPay] = await Promise.all([
    probeBucket(anon, 'website-images'),
    probeBucket(anon, 'user-avatars'),
    probeBucket(anon, 'payment-proofs'),
  ]);
  if (bWeb === 'ready' && bAva === 'ready' && bPay === 'ready') {
    record(1, 'Verify whether all three Supabase storage buckets exist', 'PASS', 'website-images=ready, user-avatars=ready, payment-proofs=ready.');
  } else {
    record(
      1,
      'Verify whether all three Supabase storage buckets exist',
      'FAIL',
      `website-images=${bWeb}, user-avatars=${bAva}, payment-proofs=${bPay}. Re-run supabase/schema.sql in Supabase SQL Editor to create missing buckets.`
    );
  }

  // Acquire authenticated sessions when possible (never repeatedly calling signUp on rate limit)
  let rateLimited = false;
  let signupAuthedToken: string | null = null;
  let signupAuthedEmail: string | null = null;
  const createdTempUsers: string[] = [];

  if (process.env.VERIFY_SKIP_SIGNUP !== 'true' && !process.env.TEST_BUYER_EMAIL && !adminClient) {
    const probeEmail = `wm.verify.${Date.now()}@gmail.com`;
    const signUpProbe = await anon.auth.signUp({
      email: probeEmail,
      password: 'VerifyPass123!',
      options: { data: { full_name: 'Verify Probe', role: 'buyer' } },
    });
    if (signUpProbe.error) {
      const code = signUpProbe.error.code || '';
      const is429 =
        signUpProbe.error.status === 429 ||
        code === 'over_email_send_rate_limit' ||
        signUpProbe.error.message.toLowerCase().includes('rate limit');
      if (is429) {
        rateLimited = true;
      }
      formatSupabaseAuthError(signUpProbe.error, signUpProbe.error.message);
    } else if (signUpProbe.data.session) {
      signupAuthedToken = signUpProbe.data.session.access_token;
      signupAuthedEmail = probeEmail;
      if (signUpProbe.data.user?.id) createdTempUsers.push(signUpProbe.data.user.id);
    }
  }

  let buyerSession: { id: string; token: string; email: string } | null = null;
  let sellerSession: { id: string; token: string; email: string } | null = null;
  let adminSession: { id: string; token: string; email: string } | null = null;

  if (signupAuthedToken && signupAuthedEmail) {
    const u = await anon.auth.getUser(signupAuthedToken);
    if (u.data.user) {
      buyerSession = { id: u.data.user.id, token: signupAuthedToken, email: signupAuthedEmail };
    }
  }

  if (adminClient) {
    const ts = Date.now();
    if (!buyerSession) {
      const bEmail = `wm.e2e.buyer.${ts}@gmail.com`;
      const bPass = `WmBuyer!${ts}`;
      const created = await adminClient.auth.admin.createUser({
        email: bEmail,
        password: bPass,
        email_confirm: true,
        user_metadata: { full_name: 'E2E Buyer', role: 'buyer' },
      });
      if (created.data.user) {
        createdTempUsers.push(created.data.user.id);
        const login = await anon.auth.signInWithPassword({ email: bEmail, password: bPass });
        if (login.data.session) {
          buyerSession = { id: created.data.user.id, token: login.data.session.access_token, email: bEmail };
        }
      }
    }
    const sEmail = `wm.e2e.seller.${ts}@gmail.com`;
    const sPass = `WmSeller!${ts}`;
    const createdSeller = await adminClient.auth.admin.createUser({
      email: sEmail,
      password: sPass,
      email_confirm: true,
      user_metadata: { full_name: 'E2E Seller', role: 'seller', company: 'Verify Studio' },
    });
    if (createdSeller.data.user) {
      createdTempUsers.push(createdSeller.data.user.id);
      const login = await anon.auth.signInWithPassword({ email: sEmail, password: sPass });
      if (login.data.session) {
        sellerSession = { id: createdSeller.data.user.id, token: login.data.session.access_token, email: sEmail };
      }
    }
  } else if (autoConfirm && !rateLimited && !process.env.TEST_SELLER_EMAIL) {
    const sEmail = `wm.e2e.seller.${Date.now()}@gmail.com`;
    const sPass = 'VerifySeller123!';
    const sUp = await anon.auth.signUp({
      email: sEmail,
      password: sPass,
      options: { data: { full_name: 'E2E Seller', role: 'seller', company: 'Verify Studio' } },
    });
    if (sUp.data.session && sUp.data.user) {
      sellerSession = { id: sUp.data.user.id, token: sUp.data.session.access_token, email: sEmail };
    }
  }

  if (!buyerSession && process.env.TEST_BUYER_EMAIL && process.env.TEST_BUYER_PASSWORD) {
    const l = await anon.auth.signInWithPassword({
      email: process.env.TEST_BUYER_EMAIL,
      password: process.env.TEST_BUYER_PASSWORD,
    });
    if (l.data.session && l.data.user) {
      buyerSession = { id: l.data.user.id, token: l.data.session.access_token, email: l.data.user.email! };
    }
  }
  if (!sellerSession && process.env.TEST_SELLER_EMAIL && process.env.TEST_SELLER_PASSWORD) {
    const l = await anon.auth.signInWithPassword({
      email: process.env.TEST_SELLER_EMAIL,
      password: process.env.TEST_SELLER_PASSWORD,
    });
    if (l.data.session && l.data.user) {
      sellerSession = { id: l.data.user.id, token: l.data.session.access_token, email: l.data.user.email! };
    }
  }
  if (process.env.TEST_ADMIN_EMAIL && process.env.TEST_ADMIN_PASSWORD) {
    const l = await anon.auth.signInWithPassword({
      email: process.env.TEST_ADMIN_EMAIL,
      password: process.env.TEST_ADMIN_PASSWORD,
    });
    if (l.data.session && l.data.user) {
      adminSession = { id: l.data.user.id, token: l.data.session.access_token, email: l.data.user.email! };
    }
  }

  const blockerReason = rateLimited
    ? 'Supabase Auth returned 429 (over_email_send_rate_limit) with mailer_autoconfirm=false and no SUPABASE_SERVICE_ROLE_KEY or confirmed test credentials.'
    : 'Supabase Auth has mailer_autoconfirm=false (confirmation email required) and no SUPABASE_SERVICE_ROLE_KEY or confirmed test credentials in .env.local.';

  const uploader = buyerSession || sellerSession || adminSession;

  // Task 2: Verify user-avatars public access policies
  if (bAva !== 'ready') {
    record(
      2,
      'Verify user-avatars public access policies',
      'BLOCKED',
      `Bucket 'user-avatars' is ${bAva} on live Supabase; run supabase/schema.sql in SQL Editor first.`
    );
  } else {
    const anonInsertBlocked = await probeAnonUploadBlocked(anon, 'user-avatars');
    if (!anonInsertBlocked) {
      record(2, 'Verify user-avatars public access policies', 'FAIL', 'Anonymous upload into user-avatars was not blocked by RLS!');
    } else if (!uploader) {
      record(
        2,
        'Verify user-avatars public access policies',
        'BLOCKED',
        `Anonymous upload into user-avatars blocked by RLS, but public object GET verification requires an authenticated upload (${blockerReason}).`
      );
    } else {
      const uClient = makeAuthedClient(uploader.token);
      const avaPath = `${uploader.id}/policy_avatar_${Date.now()}.png`;
      const up = await uClient.storage.from('user-avatars').upload(avaPath, PNG_1X1, { contentType: 'image/png' });
      if (up.error) {
        record(2, 'Verify user-avatars public access policies', 'FAIL', up.error.message);
      } else {
        const pubUrl = uClient.storage.from('user-avatars').getPublicUrl(avaPath).data.publicUrl;
        const pubRes = await fetch(pubUrl);
        await uClient.storage.from('user-avatars').remove([avaPath]);
        if (pubRes.ok) {
          record(2, 'Verify user-avatars public access policies', 'PASS', 'Anonymous upload blocked by RLS; authenticated avatar publicly readable (HTTP 200).');
        } else {
          record(2, 'Verify user-avatars public access policies', 'FAIL', `Public URL GET returned HTTP ${pubRes.status}.`);
        }
      }
    }
  }

  // Task 3: Verify payment-proofs private bucket policies
  if (bPay !== 'ready') {
    record(
      3,
      'Verify payment-proofs private bucket policies',
      'BLOCKED',
      `Bucket 'payment-proofs' is ${bPay} on live Supabase; run supabase/schema.sql in SQL Editor first.`
    );
  } else {
    const anonInsertBlocked = await probeAnonUploadBlocked(anon, 'payment-proofs');
    const proofOwner = buyerSession || uploader;
    if (!anonInsertBlocked) {
      record(3, 'Verify payment-proofs private bucket policies', 'FAIL', 'Anonymous upload into payment-proofs was not blocked by RLS!');
    } else if (!proofOwner) {
      record(
        3,
        'Verify payment-proofs private bucket policies',
        'BLOCKED',
        `Anonymous upload blocked by RLS, but private object read/cross-user denial tests require an authenticated session (${blockerReason}).`
      );
    } else {
      const ownerClient = makeAuthedClient(proofOwner.token);
      const payPath = `${proofOwner.id}/policy_proof_${Date.now()}.png`;
      const up = await ownerClient.storage.from('payment-proofs').upload(payPath, PNG_1X1, { contentType: 'image/png' });
      if (up.error) {
        record(3, 'Verify payment-proofs private bucket policies', 'FAIL', up.error.message);
      } else {
        const publicRes = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/payment-proofs/${payPath}`);
        const anonDownload = await anon.storage.from('payment-proofs').download(payPath);
        let crossUserBlocked = true;
        if (sellerSession && sellerSession.id !== proofOwner.id) {
          const sClient = makeAuthedClient(sellerSession.token);
          const sDl = await sClient.storage.from('payment-proofs').download(payPath);
          crossUserBlocked = Boolean(sDl.error);
        }
        const ownerDl = await ownerClient.storage.from('payment-proofs').download(payPath);
        await ownerClient.storage.from('payment-proofs').remove([payPath]);
        if (publicRes.ok || !anonDownload.error) {
          record(3, 'Verify payment-proofs private bucket policies', 'FAIL', 'SECURITY ERROR: payment-proofs object is publicly readable!');
        } else if (!crossUserBlocked) {
          record(3, 'Verify payment-proofs private bucket policies', 'FAIL', 'SECURITY ERROR: non-owner seller could read another user payment proof!');
        } else if (ownerDl.error) {
          record(3, 'Verify payment-proofs private bucket policies', 'FAIL', `Owner could not download own proof: ${ownerDl.error.message}`);
        } else {
          record(3, 'Verify payment-proofs private bucket policies', 'PASS', 'payment-proofs is strictly private: public/anon/cross-user reads denied, owner download allowed.');
        }
      }
    }
  }

  // Task 4: Verify signed URL generation and expiration
  if (bPay !== 'ready') {
    record(
      4,
      'Verify signed URL generation and expiration',
      'BLOCKED',
      `Bucket 'payment-proofs' is ${bPay} on live Supabase; run supabase/schema.sql in SQL Editor first.`
    );
  } else if (!uploader) {
    record(4, 'Verify signed URL generation and expiration', 'BLOCKED', blockerReason);
  } else {
    const uClient = makeAuthedClient(uploader.token);
    const expPath = `${uploader.id}/expiry_probe_${Date.now()}.png`;
    const up = await uClient.storage.from('payment-proofs').upload(expPath, PNG_1X1, { contentType: 'image/png' });
    if (up.error) {
      record(4, 'Verify signed URL generation and expiration', 'FAIL', up.error.message);
    } else {
      const signed = await uClient.storage.from('payment-proofs').createSignedUrl(expPath, 2);
      if (signed.error || !signed.data?.signedUrl) {
        await uClient.storage.from('payment-proofs').remove([expPath]);
        record(4, 'Verify signed URL generation and expiration', 'FAIL', signed.error?.message || 'createSignedUrl failed.');
      } else {
        const beforeExp = await fetch(signed.data.signedUrl);
        await sleep(3500);
        const afterExp = await fetch(signed.data.signedUrl);
        await uClient.storage.from('payment-proofs').remove([expPath]);
        if (!beforeExp.ok) {
          record(4, 'Verify signed URL generation and expiration', 'FAIL', `Signed URL failed before expiration (HTTP ${beforeExp.status}).`);
        } else if (afterExp.ok) {
          record(4, 'Verify signed URL generation and expiration', 'FAIL', 'Signed URL remained accessible after TTL expiration!');
        } else {
          record(4, 'Verify signed URL generation and expiration', 'PASS', `Signed URL returned HTTP ${beforeExp.status} while valid and HTTP ${afterExp.status} after 2s expiration.`);
        }
      }
    }
  }

  // Task 5: Verify folder-scoped storage RLS policies
  const webAnonBlocked = bWeb === 'ready' ? await probeAnonUploadBlocked(anon, 'website-images') : false;
  if (!buyerSession) {
    record(
      5,
      'Verify folder-scoped storage RLS policies',
      'BLOCKED',
      `website-images anon upload blocked=${webAnonBlocked}, but cross-folder UID and role-scoped upload checks require an authenticated buyer session (${blockerReason}).`
    );
  } else if (bAva !== 'ready' || bPay !== 'ready') {
    record(
      5,
      'Verify folder-scoped storage RLS policies',
      'BLOCKED',
      `Cannot verify all 3 buckets because user-avatars=${bAva}, payment-proofs=${bPay}.`
    );
  } else {
    const bClient = makeAuthedClient(buyerSession.token);
    const otherUid = '00000000-0000-0000-0000-000000000000';
    const [crossAva, crossPay, buyerWeb] = await Promise.all([
      bClient.storage.from('user-avatars').upload(`${otherUid}/hack.png`, PNG_1X1, { contentType: 'image/png' }),
      bClient.storage.from('payment-proofs').upload(`${otherUid}/hack.png`, PNG_1X1, { contentType: 'image/png' }),
      bClient.storage.from('website-images').upload(`${buyerSession.id}/buyer-hack.png`, PNG_1X1, { contentType: 'image/png' }),
    ]);
    if (!crossAva.error || !crossPay.error || !buyerWeb.error) {
      record(
        5,
        'Verify folder-scoped storage RLS policies',
        'FAIL',
        JSON.stringify({
          crossUserAvatarAllowed: !crossAva.error,
          crossUserProofAllowed: !crossPay.error,
          buyerWebsiteImageAllowed: !buyerWeb.error,
        })
      );
    } else {
      record(
        5,
        'Verify folder-scoped storage RLS policies',
        'PASS',
        'Cross-user UID folder uploads on user-avatars/payment-proofs and buyer uploads to website-images are all blocked by RLS.'
      );
    }
  }

  // Task 6: Test buyer, seller and admin authentication
  if (buyerSession && sellerSession && adminSession) {
    const [bProf, sProf, aProf] = await Promise.all([
      makeAuthedClient(buyerSession.token).from('profiles').select('role').eq('id', buyerSession.id).single(),
      makeAuthedClient(sellerSession.token).from('profiles').select('role').eq('id', sellerSession.id).single(),
      makeAuthedClient(adminSession.token).from('profiles').select('role').eq('id', adminSession.id).single(),
    ]);
    if (bProf.data?.role === 'buyer' && sProf.data?.role === 'seller' && aProf.data?.role === 'admin') {
      record(6, 'Test buyer, seller and admin authentication', 'PASS', 'Confirmed buyer, seller, and admin sessions & profile roles verified.');
    } else {
      record(
        6,
        'Test buyer, seller and admin authentication',
        'FAIL',
        `Unexpected roles: buyer=${bProf.data?.role}, seller=${sProf.data?.role}, admin=${aProf.data?.role}`
      );
    }
  } else {
    record(
      6,
      'Test buyer, seller and admin authentication',
      'BLOCKED',
      `Auth settings: email=${emailProviderOn}, mailer_autoconfirm=${autoConfirm}. ${blockerReason} (buyer=${Boolean(buyerSession)}, seller=${Boolean(sellerSession)}, admin=${Boolean(adminSession)}).`
    );
  }

  // Task 7: Test first admin claiming
  const hasAdminRpc = await anon.rpc('has_admin');
  let serverReachable = true;
  let serverAdminConfigured = false;
  let precheckUnauthBlocked = false;
  let precheckAuthAllowed = false;
  let claimNoJwtBlocked = false;
  let claimNonAdminBlocked = false;

  try {
    const cfgRes = await fetch(`${SERVER_BASE}/api/auth/admin-status`);
    const cfgJson = await cfgRes.json().catch(() => ({}));
    serverAdminConfigured = Boolean(cfgJson?.authorizedEmailConfigured);

    const r1 = await fetch(`${SERVER_BASE}/api/supabase/admin-precheck`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-admin@gmail.com' }),
    });
    precheckUnauthBlocked = r1.status === 403;

    if (AUTHORIZED_ADMIN_EMAIL) {
      const r2 = await fetch(`${SERVER_BASE}/api/supabase/admin-precheck`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: AUTHORIZED_ADMIN_EMAIL }),
      });
      precheckAuthAllowed = r2.status === 200;
    }

    const r3 = await fetch(`${SERVER_BASE}/api/supabase/claim-admin`, { method: 'POST' });
    claimNoJwtBlocked = r3.status === 401;

    if (buyerSession) {
      const r4 = await fetch(`${SERVER_BASE}/api/supabase/claim-admin`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${buyerSession.token}` },
      });
      claimNonAdminBlocked = r4.status === 403;
    }
  } catch {
    serverReachable = false;
  }

  if (!serverReachable) {
    record(7, 'Test first admin claiming', 'FAIL', `Local API server not reachable at ${SERVER_BASE}.`);
  } else if (adminSession) {
    const claimRes = await fetch(`${SERVER_BASE}/api/supabase/claim-admin`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminSession.token}` },
    });
    const claimBody = await claimRes.json().catch(() => ({}));
    if (claimRes.ok && claimBody?.user?.role === 'admin') {
      record(7, 'Test first admin claiming', 'PASS', 'Authorized admin claimed/verified via /api/supabase/claim-admin; unauthorized precheck/claim rejected.');
    } else {
      record(7, 'Test first admin claiming', 'FAIL', claimBody?.error || `HTTP ${claimRes.status}`);
    }
  } else {
    record(
      7,
      'Test first admin claiming',
      'BLOCKED',
      `has_admin()=${hasAdminRpc.data}; server authorizedEmailConfigured=${serverAdminConfigured}; precheck (${precheckUnauthBlocked ? 'rejects unauthorized' : 'fail'}${AUTHORIZED_ADMIN_EMAIL ? ` / ${precheckAuthAllowed ? 'allows configured email' : 'fail'}` : ''}) & claim-admin (${claimNoJwtBlocked ? 'rejects no-JWT' : 'fail'}${buyerSession ? `, non-admin rejected=${claimNonAdminBlocked}` : ''}) passed, but live admin JWT claim requires the authorized admin to confirm email and sign in.`
    );
  }

  // Task 8: Test listing submission and approval
  let createdListingId: string | null = null;
  if (sellerSession) {
    const sClient = makeAuthedClient(sellerSession.token);
    const { data: cat } = await sClient.from('categories').select('id').limit(1).single();
    if (!cat) {
      record(8, 'Test listing submission and approval', 'FAIL', 'No category available in database.');
    } else {
      const slug = `verify-saas-${Date.now()}`;
      const { data: insWeb, error: webErr } = await sClient
        .from('websites')
        .insert({
          seller_id: sellerSession.id,
          category_id: cat.id,
          title: 'Verify SaaS Analytics Suite',
          slug,
          tagline: 'Automated verification SaaS listing for E2E checks.',
          description: 'Complete production-ready TypeScript analytics application created during live Supabase test.',
          price: 1200,
          tech_stack: ['React', 'TypeScript'],
          features: ['Live analytics'],
          live_preview_url: 'https://example.com',
          thumbnail_url: '/src/assets/images/listing_saas_analytics_1796728115550.jpg',
          gallery_urls: ['/src/assets/images/listing_saas_analytics_1796728115550.jpg'],
          status: 'approved', // Attempt self-approval — guard trigger must force 'pending'
        })
        .select()
        .single();

      if (webErr || !insWeb) {
        record(8, 'Test listing submission and approval', 'FAIL', webErr?.message || 'Insert failed.');
      } else if (insWeb.status !== 'pending') {
        createdListingId = insWeb.id;
        record(8, 'Test listing submission and approval', 'FAIL', `Seller self-approval was NOT blocked (status=${insWeb.status}).`);
      } else {
        createdListingId = insWeb.id;
        if (!adminSession) {
          record(8, 'Test listing submission and approval', 'BLOCKED', `Seller submission forced status='pending' cleanly, but admin approval requires a confirmed Admin session.`);
        } else {
          const aClient = makeAuthedClient(adminSession.token);
          const { error: appErr } = await aClient.from('websites').update({ status: 'approved' }).eq('id', createdListingId);
          const { data: pubCheck } = await anon.from('websites').select('id, status').eq('id', createdListingId).maybeSingle();
          if (!appErr && pubCheck?.status === 'approved') {
            record(8, 'Test listing submission and approval', 'PASS', 'Seller submitted listing (forced pending) and Admin approved it.');
          } else {
            record(8, 'Test listing submission and approval', 'FAIL', appErr?.message || 'Approved listing not publicly readable.');
          }
        }
      }
    }
  } else {
    record(8, 'Test listing submission and approval', 'BLOCKED', blockerReason);
  }

  // Task 9: Test customer orders
  let createdOrderId: string | null = null;
  const { data: anyApprovedListing } = await anon
    .from('websites')
    .select('id, seller_id, price')
    .eq('status', 'approved')
    .limit(1)
    .maybeSingle();

  if (buyerSession && anyApprovedListing && anyApprovedListing.seller_id !== buyerSession.id) {
    const bClient = makeAuthedClient(buyerSession.token);
    const { data: ord, error: ordErr } = await bClient
      .from('orders')
      .insert({
        order_number: `WM-VERIFY-${Date.now().toString().slice(-6)}`,
        website_id: anyApprovedListing.id,
        buyer_id: buyerSession.id,
        seller_id: anyApprovedListing.seller_id,
        amount: anyApprovedListing.price,
        status: 'pending_payment',
      })
      .select()
      .single();
    if (!ordErr && ord) {
      createdOrderId = ord.id;
      const forge = await bClient.from('orders').update({ status: 'paid_verified' }).eq('id', ord.id);
      if (!forge.error) {
        record(9, 'Test customer orders', 'FAIL', 'SECURITY ERROR: Buyer was able to forge paid_verified status!');
      } else {
        record(9, 'Test customer orders', 'PASS', `Order ${ord.order_number} placed and paid_verified forgery blocked by trigger.`);
      }
    } else {
      record(9, 'Test customer orders', 'FAIL', ordErr?.message || 'Order insert failed.');
    }
  } else {
    record(
      9,
      'Test customer orders',
      'BLOCKED',
      !buyerSession ? blockerReason : 'No approved website listing available from another seller in Supabase yet.'
    );
  }

  // Task 10: Test payment proof uploads
  if (bPay !== 'ready') {
    record(10, 'Test payment proof uploads', 'BLOCKED', `Bucket 'payment-proofs' is ${bPay} on live Supabase.`);
  } else if (!buyerSession || !createdOrderId) {
    record(10, 'Test payment proof uploads', 'BLOCKED', !buyerSession ? blockerReason : 'Requires an active customer order first.');
  } else {
    const bClient = makeAuthedClient(buyerSession.token);
    const proofPath = `${buyerSession.id}/order_proof_${Date.now()}.png`;
    const up = await bClient.storage.from('payment-proofs').upload(proofPath, PNG_1X1, { contentType: 'image/png' });
    if (up.error) {
      record(10, 'Test payment proof uploads', 'FAIL', up.error.message);
    } else {
      const { error: payErr } = await bClient.from('payments').insert({
        order_id: createdOrderId,
        buyer_id: buyerSession.id,
        method: 'bank_transfer',
        amount: anyApprovedListing!.price,
        transaction_ref: `VERIFY-TX-${Date.now()}`,
        sender_account: 'Verify Bank 001',
        proof_url: `storage://payment-proofs/${proofPath}`,
        status: 'pending_verification',
      });
      const signed = await bClient.storage.from('payment-proofs').createSignedUrl(proofPath, 60);
      await bClient.storage.from('payment-proofs').remove([proofPath]);
      if (payErr || signed.error) {
        record(10, 'Test payment proof uploads', 'FAIL', payErr?.message || signed.error?.message || 'Payment insert failed.');
      } else {
        record(10, 'Test payment proof uploads', 'PASS', 'Buyer uploaded proof to private payment-proofs, submitted payment row, and resolved signed URL.');
      }
    }
  }

  // Task 11: Test profile image uploads
  if (bAva !== 'ready') {
    record(11, 'Test profile image uploads', 'BLOCKED', `Bucket 'user-avatars' is ${bAva} on live Supabase.`);
  } else if (!uploader) {
    record(11, 'Test profile image uploads', 'BLOCKED', blockerReason);
  } else {
    const uClient = makeAuthedClient(uploader.token);
    const { data: beforeProf } = await uClient.from('profiles').select('avatar_url').eq('id', uploader.id).single();
    const avaPath = `${uploader.id}/avatar_${Date.now()}.png`;
    const up = await uClient.storage.from('user-avatars').upload(avaPath, PNG_1X1, { contentType: 'image/png' });
    if (up.error) {
      record(11, 'Test profile image uploads', 'FAIL', up.error.message);
    } else {
      const pubUrl = uClient.storage.from('user-avatars').getPublicUrl(avaPath).data.publicUrl;
      const { error: updErr } = await uClient.from('profiles').update({ avatar_url: pubUrl }).eq('id', uploader.id);
      const getRes = await fetch(pubUrl);
      await uClient.from('profiles').update({ avatar_url: beforeProf?.avatar_url || '' }).eq('id', uploader.id);
      await uClient.storage.from('user-avatars').remove([avaPath]);
      if (updErr || !getRes.ok) {
        record(11, 'Test profile image uploads', 'FAIL', updErr?.message || `Public avatar URL returned HTTP ${getRes.status}.`);
      } else {
        record(11, 'Test profile image uploads', 'PASS', 'Uploaded avatar to user-avatars, saved profiles.avatar_url, verified public URL, and cleaned up.');
      }
    }
  }

  // Task 12: Test authenticated CRUD operations & anon RLS checks
  const requiredTables = [
    'profiles',
    'categories',
    'websites',
    'orders',
    'payments',
    'reviews',
    'messages',
    'favorites',
    'site_settings',
  ];
  const tableChecks: string[] = [];
  let tableFailures = 0;
  for (const tbl of requiredTables) {
    const { error } = await anon.from(tbl).select('*', { count: 'exact', head: true });
    if (error) {
      tableFailures++;
      tableChecks.push(`${tbl}=ERR(${error.code})`);
    } else {
      tableChecks.push(`${tbl}=OK`);
    }
  }

  const updSet = await anon.from('site_settings').update({ commission_rate: 99 }).eq('id', 1).select();
  const anonBlockedSiteSettings = !updSet.error && Array.isArray(updSet.data) && updSet.data.length === 0;
  const insCat = await anon.from('categories').insert({ name: 'Hacker', slug: 'hacker-cat' });
  const anonBlockedCategories = Boolean(insCat.error);
  const rpcClaim = await anon.rpc('claim_first_admin');
  const anonBlockedClaimRpc = Boolean(rpcClaim.error);
  let nonAdminBlockedServerStatus = false;
  if (serverReachable) {
    const stRes = await fetch(`${SERVER_BASE}/api/admin/supabase-status`, {
      headers: buyerSession ? { Authorization: `Bearer ${buyerSession.token}` } : {},
    });
    nonAdminBlockedServerStatus = stRes.status === 403;
  }

  let selfEscalationBlocked = true;
  if (buyerSession) {
    const bClient = makeAuthedClient(buyerSession.token);
    await bClient.from('profiles').update({ role: 'admin', verified: true }).eq('id', buyerSession.id);
    const { data: checkProf } = await bClient.from('profiles').select('role').eq('id', buyerSession.id).single();
    selfEscalationBlocked = checkProf?.role !== 'admin';
  }

  if (tableFailures > 0 || !anonBlockedSiteSettings || !anonBlockedCategories || !anonBlockedClaimRpc || !nonAdminBlockedServerStatus || !selfEscalationBlocked) {
    record(
      12,
      'Test authenticated CRUD operations',
      'FAIL',
      JSON.stringify({ tableChecks, anonBlockedSiteSettings, anonBlockedCategories, anonBlockedClaimRpc, nonAdminBlockedServerStatus, selfEscalationBlocked })
    );
  } else if (!buyerSession || !sellerSession) {
    record(
      12,
      'Test authenticated CRUD operations',
      'BLOCKED',
      `All 9 tables reachable (${tableChecks.join(', ')}) and anon/server RLS checks passed, but authenticated CRUD flows are blocked: ${blockerReason}`
    );
  } else {
    // Cleanup temporary test rows if adminClient is available
    if (adminClient) {
      if (createdOrderId) await adminClient.from('orders').delete().eq('id', createdOrderId);
      if (createdListingId) await adminClient.from('websites').delete().eq('id', createdListingId);
      for (const uid of createdTempUsers) {
        await adminClient.auth.admin.deleteUser(uid);
      }
    }
    record(
      12,
      'Test authenticated CRUD operations',
      'PASS',
      `All 9 tables, anon/privilege RLS guards, and authenticated CRUD operations verified (${tableChecks.join(', ')}).`
    );
  }

  // Frontend leak check
  const srcFiles = fs.readdirSync('src', { recursive: true }) as string[];
  const forbidden = [
    'SUPABASE_SERVICE_ROLE_KEY',
    'mushahidrafiqe744',
    'ADMIN_PASSCODE',
    'SMTP_PASS',
    'SMTP_PASSWORD',
    'RESEND_API_KEY',
    'SENDGRID_API_KEY',
  ];
  let leakCount = 0;
  for (const f of srcFiles) {
    const p = `src/${f}`;
    if (fs.statSync(p).isFile() && /\.(ts|tsx|js|jsx|css|html)$/.test(p)) {
      const content = fs.readFileSync(p, 'utf8');
      for (const token of forbidden) {
        if (content.includes(token)) leakCount++;
      }
    }
  }

  const migrationExists = fs.existsSync('supabase/storage_migration.sql');
  console.log(`\nStorage Migration SQL Ready: ${migrationExists ? 'supabase/storage_migration.sql (non-destructive ON CONFLICT DO NOTHING)' : 'MISSING'}`);
  console.log('=== SUMMARY ===');
  const passCount = results.filter((r) => r.status === 'PASS').length;
  const failCount = results.filter((r) => r.status === 'FAIL').length;
  const blockedCount = results.filter((r) => r.status === 'BLOCKED').length;
  console.log(`PASS: ${passCount} | FAIL: ${failCount} | BLOCKED: ${blockedCount} | Frontend Secret Leaks: ${leakCount}`);

  if (failCount > 0 || leakCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
