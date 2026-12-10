import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DatabaseState, Profile, PublicProfile } from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'webmarket.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, key] = parts;
  const keyBuf = Buffer.from(key, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function toPublicProfile(profile: Profile): PublicProfile {
  const { password_hash: _ignored, ...rest } = profile;
  return rest;
}

function createInitialState(): DatabaseState {
  const now = new Date().toISOString();
  // Demo showcase seller accounts (no admin accounts are seeded; admins claim via first-run setup or env passcode)
  const seller1Id = 'usr_seller_nordic';
  const seller2Id = 'usr_seller_verge';
  const buyer1Id = 'usr_buyer_demo';

  // Use random non-guessable hashes for seeded display profiles (users register their own accounts to sign in)
  const lockedHash = hashPassword(crypto.randomBytes(32).toString('hex'));

  return {
    profiles: [
      {
        id: seller1Id,
        email: 'studio@nordiccode.example',
        full_name: 'Henrik Lindqvist',
        role: 'seller',
        password_hash: lockedHash,
        avatar_url: '',
        company: 'Nordic Code Studio',
        bio: 'Full-stack product studio shipping revenue-generating SaaS platforms and modern React storefronts.',
        verified: true,
        status: 'active',
        created_at: '2026-06-12T10:00:00.000Z',
      },
      {
        id: seller2Id,
        email: 'founders@vergelabs.example',
        full_name: 'Amina Farooq',
        role: 'seller',
        password_hash: lockedHash,
        avatar_url: '',
        company: 'Verge Labs',
        bio: 'Fintech, developer tooling, and high-conversion web templates built with TypeScript and Tailwind.',
        verified: true,
        status: 'active',
        created_at: '2026-07-04T14:20:00.000Z',
      },
      {
        id: buyer1Id,
        email: 'procurement@horizonventures.example',
        full_name: 'David Mercer',
        role: 'buyer',
        password_hash: lockedHash,
        avatar_url: '',
        company: 'Horizon Ventures',
        bio: 'Acquiring turnkey SaaS applications and niche content storefronts.',
        verified: true,
        status: 'active',
        created_at: '2026-08-19T09:15:00.000Z',
      },
    ],
    categories: [
      {
        id: 'cat_saas',
        name: 'SaaS Applications',
        slug: 'saas-applications',
        description: 'Subscription software, analytics dashboards, and B2B platforms ready to scale.',
        sort_order: 1,
        created_at: now,
      },
      {
        id: 'cat_ecommerce',
        name: 'E-Commerce Stores',
        slug: 'ecommerce-stores',
        description: 'Turnkey digital storefronts with cart flows, inventory management, and clean UX.',
        sort_order: 2,
        created_at: now,
      },
      {
        id: 'cat_business',
        name: 'Business & Agency',
        slug: 'business-agency',
        description: 'High-conversion corporate websites, agency showcases, and service portals.',
        sort_order: 3,
        created_at: now,
      },
      {
        id: 'cat_fintech',
        name: 'Fintech & Portals',
        slug: 'fintech-portals',
        description: 'Treasury dashboards, payment portals, and multi-tenant client workspaces.',
        sort_order: 4,
        created_at: now,
      },
      {
        id: 'cat_templates',
        name: 'Website Templates',
        slug: 'website-templates',
        description: 'Production-grade starter kits and multi-page templates for rapid launches.',
        sort_order: 5,
        created_at: now,
      },
    ],
    websites: [
      {
        id: 'web_metrica_saas',
        seller_id: seller1Id,
        category_id: 'cat_saas',
        title: 'Metrica — Subscription & MRR Analytics SaaS',
        slug: 'metrica-subscription-analytics-saas',
        tagline: 'Full-stack SaaS revenue intelligence suite with Stripe webhook ingestion and cohort reporting.',
        description:
          'Metrica is a complete, production-tested subscription analytics platform engineered for B2B SaaS founders. Includes multi-workspace authentication, real-time MRR/ARR waterfall calculations, churn cohort tables, CSV export pipelines, and clean dark-mode reporting views.',
        price: 2400,
        tech_stack: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Tailwind CSS'],
        features: [
          'Multi-tenant team workspaces with role permissions',
          'Automated MRR, ARR, NRR, and churn cohort charts',
          'Webhook ingestion pipeline for Stripe & Paddle events',
          'Scheduled weekly executive digest email templates',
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
        rejection_reason: '',
        is_featured: true,
        is_trending: true,
        views_count: 342,
        created_at: '2026-10-15T12:00:00.000Z',
        updated_at: '2026-11-01T10:00:00.000Z',
      },
      {
        id: 'web_atelier_lumina',
        seller_id: seller1Id,
        category_id: 'cat_ecommerce',
        title: 'Atelier Lumina — Architectural Furniture Storefront',
        slug: 'atelier-lumina-ecommerce-storefront',
        tagline: 'Minimalist headless e-commerce platform with variant selector, slide-over cart, and order tracking.',
        description:
          'Built for modern furniture, lighting, and design brands. Atelier Lumina features editorial product pages, high-resolution lookbook layouts, persistent cart drawer, inventory stock alerts, and an operator order fulfillment console.',
        price: 1650,
        tech_stack: ['Next.js', 'TypeScript', 'Tailwind CSS', 'PostgreSQL'],
        features: [
          'Editorial collection pages with instant filtering',
          'Slide-over cart drawer with live subtotal calculation',
          'Product variant & material swatch selector',
          'Admin inventory & order status management',
          'SEO-optimized metadata and fast edge caching',
        ],
        live_preview_url: 'https://example.com/demo/atelier-lumina',
        thumbnail_url: '/src/assets/images/listing_ecommerce_atelier_1796728115849.jpg',
        gallery_urls: [
          '/src/assets/images/listing_ecommerce_atelier_1796728115849.jpg',
        ],
        monthly_revenue: 920,
        monthly_traffic: 6200,
        status: 'approved',
        rejection_reason: '',
        is_featured: true,
        is_trending: false,
        views_count: 289,
        created_at: '2026-10-22T09:30:00.000Z',
        updated_at: '2026-11-05T09:30:00.000Z',
      },
      {
        id: 'web_equity_treasury',
        seller_id: seller2Id,
        category_id: 'cat_fintech',
        title: 'EquityFlow — Corporate Treasury & FX Portal',
        slug: 'equityflow-corporate-treasury-portal',
        tagline: 'Institutional payments, multi-currency cashflow tracking, and approval audit trails.',
        description:
          'EquityFlow provides a crisp institutional interface for multi-currency treasury operations, wire approval workflows, FX rate monitoring, and downloadable compliance ledgers. Ready to connect to banking or payment processor APIs.',
        price: 3200,
        tech_stack: ['React', 'TypeScript', 'Express', 'PostgreSQL', 'Tailwind CSS'],
        features: [
          'Multi-currency cashflow and liquidity dashboard',
          'Dual-approval transfer workflow with audit logs',
          'Role-based access control for finance teams',
          'Exportable CSV & PDF monthly statements',
          'Responsive desktop and tablet command layout',
        ],
        live_preview_url: 'https://example.com/demo/equityflow',
        thumbnail_url: '/src/assets/images/listing_fintech_portal_1796728115648.jpg',
        gallery_urls: [
          '/src/assets/images/listing_fintech_portal_1796728115648.jpg',
        ],
        monthly_revenue: 1850,
        monthly_traffic: 3100,
        status: 'approved',
        rejection_reason: '',
        is_featured: true,
        is_trending: true,
        views_count: 418,
        created_at: '2026-11-02T16:45:00.000Z',
        updated_at: '2026-11-18T11:20:00.000Z',
      },
      {
        id: 'web_apiflow_dev',
        seller_id: seller2Id,
        category_id: 'cat_saas',
        title: 'APIFlow — Developer Workflow & Pipeline Console',
        slug: 'apiflow-developer-workflow-console',
        tagline: 'Interactive API gateway portal, webhook debugger, and CI/CD deployment tracker.',
        description:
          'Designed for developer-first SaaS products and internal engineering platforms. APIFlow includes interactive endpoint explorers, API key provisioning, live execution timeline cards, and team billing management.',
        price: 1950,
        tech_stack: ['React', 'TypeScript', 'Node.js', 'Tailwind CSS'],
        features: [
          'Interactive API endpoint tester and documentation view',
          'Scoped API token creation and rotation logs',
          'Visual pipeline stage status tracker',
          'Usage metering and rate-limit configuration panel',
        ],
        live_preview_url: 'https://example.com/demo/apiflow',
        thumbnail_url: '/src/assets/images/listing_ai_workflow_1796728116166.jpg',
        gallery_urls: [
          '/src/assets/images/listing_ai_workflow_1796728116166.jpg',
        ],
        monthly_revenue: 740,
        monthly_traffic: 5400,
        status: 'approved',
        rejection_reason: '',
        is_featured: false,
        is_trending: true,
        views_count: 267,
        created_at: '2026-11-14T08:10:00.000Z',
        updated_at: '2026-11-24T14:00:00.000Z',
      },
      {
        id: 'web_monolith_agency',
        seller_id: seller1Id,
        category_id: 'cat_business',
        title: 'Monolith — Product Studio & Agency Flagship',
        slug: 'monolith-product-studio-agency',
        tagline: 'High-contrast editorial agency site with interactive case studies and lead qualification.',
        description:
          'A refined corporate and creative agency website template featuring structured service indices, quantified case study layouts, client inquiry routing, and CMS-ready markdown case studies.',
        price: 680,
        tech_stack: ['React', 'TypeScript', 'Vite', 'Tailwind CSS'],
        features: [
          'Editorial case study pages with metric callouts',
          'Validated client inquiry & project scoping form',
          'Clean 3-zone header and accessible typography',
          'Lightweight bundle with instant page transitions',
        ],
        live_preview_url: 'https://example.com/demo/monolith',
        thumbnail_url: '/src/assets/images/listing_agency_studio_1796728115868.jpg',
        gallery_urls: [
          '/src/assets/images/listing_agency_studio_1796728115868.jpg',
        ],
        monthly_revenue: 0,
        monthly_traffic: 2100,
        status: 'approved',
        rejection_reason: '',
        is_featured: false,
        is_trending: false,
        views_count: 194,
        created_at: '2026-11-26T15:30:00.000Z',
        updated_at: '2026-12-01T09:00:00.000Z',
      },
      {
        id: 'web_commerce_suite_tpl',
        seller_id: seller2Id,
        category_id: 'cat_templates',
        title: 'Horizon SaaS + Storefront Starter Kit',
        slug: 'horizon-saas-storefront-starter',
        tagline: 'Complete multi-layout React + Express starter kit with auth, billing UI, and storefront views.',
        description:
          'Accelerate client projects or new SaaS launches with Horizon. Includes modular UI components, responsive dashboard shell, storefront catalog layouts, and clean API integration patterns.',
        price: 490,
        tech_stack: ['React', 'TypeScript', 'Express', 'Tailwind CSS'],
        features: [
          '18 production-ready responsive pages & components',
          'Role-aware dashboard layout and navigation',
          'Form validation and toast notification primitives',
          'Vercel and Docker deployment configurations',
        ],
        live_preview_url: 'https://example.com/demo/horizon-kit',
        thumbnail_url: '/src/assets/images/hero_marketplace_showcase_1796728114754.jpg',
        gallery_urls: [
          '/src/assets/images/hero_marketplace_showcase_1796728114754.jpg',
        ],
        monthly_revenue: 0,
        monthly_traffic: 3900,
        status: 'approved',
        rejection_reason: '',
        is_featured: false,
        is_trending: true,
        views_count: 231,
        created_at: '2026-12-02T11:00:00.000Z',
        updated_at: '2026-12-05T13:15:00.000Z',
      },
    ],
    orders: [],
    payments: [],
    reviews: [
      {
        id: 'rev_1',
        website_id: 'web_metrica_saas',
        order_id: null,
        user_id: buyer1Id,
        author_name: 'David Mercer',
        author_role: 'Managing Partner, Horizon Ventures',
        rating: 5,
        comment:
          'Transferred the repository and domain within 24 hours of payment verification. Codebase was cleanly typed and passed our engineering audit immediately.',
        approved: true,
        created_at: '2026-11-19T14:20:00.000Z',
      },
      {
        id: 'rev_2',
        website_id: 'web_atelier_lumina',
        order_id: null,
        user_id: buyer1Id,
        author_name: 'Sana Tariq',
        author_role: 'Founder, Kanso Living',
        rating: 5,
        comment:
          'Launched our flagship furniture storefront in four days instead of three months. Manual payment verification and delivery tracking felt transparent from end to end.',
        approved: true,
        created_at: '2026-11-28T09:45:00.000Z',
      },
      {
        id: 'rev_3',
        website_id: 'web_equity_treasury',
        order_id: null,
        user_id: buyer1Id,
        author_name: 'Marcus Chen',
        author_role: 'Head of Product, LedgerBridge',
        rating: 5,
        comment:
          'Clean architecture, thoughtful financial table alignments, and zero bloat. Our team customized the FX portal in a single sprint.',
        approved: true,
        created_at: '2026-12-03T17:10:00.000Z',
      },
    ],
    messages: [],
    favorites: [],
    site_settings: {
      marketplace_name: 'WebMarket',
      hero_headline: 'Acquire production-ready websites and profitable web apps.',
      hero_subheadline:
        'Curated SaaS platforms, e-commerce storefronts, and bespoke digital businesses vetted for clean code and verified transfer.',
      commission_rate: 8,
      support_email: 'desk@webmarket.io',
      bank_name: 'Meezan Bank / International Wire',
      bank_account_title: 'WebMarket Escrow Operations Ltd',
      bank_iban: 'PK36MEZN0002140104829104',
      jazzcash_title: 'WebMarket Escrow Desk',
      jazzcash_number: '0300-5550192',
      easypaisa_title: 'WebMarket Escrow Desk',
      easypaisa_number: '0345-5550198',
      maintenance_mode: false,
      updated_at: now,
    },
    reset_tokens: [],
  };
}

let cachedState: DatabaseState | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export function loadDb(): DatabaseState {
  if (cachedState) return cachedState;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialState();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    cachedState = initial;
    return cachedState;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    cachedState = JSON.parse(raw) as DatabaseState;
    return cachedState;
  } catch (err) {
    console.error('Failed to read database file, reinitializing:', err);
    const initial = createInitialState();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    cachedState = initial;
    return cachedState;
  }
}

export function saveDb(nextState: DatabaseState): Promise<void> {
  cachedState = nextState;
  writeQueue = writeQueue.then(async () => {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp`;
    await fs.promises.writeFile(tmpFile, JSON.stringify(nextState, null, 2), 'utf8');
    await fs.promises.rename(tmpFile, DB_FILE);
  });
  return writeQueue;
}
