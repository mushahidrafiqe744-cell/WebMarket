export type UserRole = 'buyer' | 'seller' | 'admin';
export type UserStatus = 'active' | 'suspended';
export type ListingStatus = 'pending' | 'approved' | 'rejected';
export type OrderStatus =
  | 'pending_payment'
  | 'payment_submitted'
  | 'paid_verified'
  | 'delivered'
  | 'completed'
  | 'cancelled'
  | 'rejected';
export type PaymentMethod = 'bank_transfer' | 'jazzcash' | 'easypaisa' | 'gateway_future';
export type PaymentStatus = 'pending_verification' | 'verified' | 'rejected';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  password_hash: string;
  avatar_url: string;
  company: string;
  bio: string;
  verified: boolean;
  status: UserStatus;
  created_at: string;
}

export interface PublicProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  avatar_url: string;
  company: string;
  bio: string;
  verified: boolean;
  status: UserStatus;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  sort_order: number;
  created_at: string;
}

export interface WebsiteListing {
  id: string;
  seller_id: string;
  category_id: string;
  title: string;
  slug: string;
  tagline: string;
  description: string;
  price: number;
  tech_stack: string[];
  features: string[];
  live_preview_url: string;
  thumbnail_url: string;
  gallery_urls: string[];
  monthly_revenue: number;
  monthly_traffic: number;
  status: ListingStatus;
  rejection_reason: string;
  is_featured: boolean;
  is_trending: boolean;
  views_count: number;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  website_id: string;
  buyer_id: string;
  seller_id: string;
  amount: number;
  status: OrderStatus;
  delivery_url: string;
  delivery_notes: string;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  order_id: string;
  buyer_id: string;
  method: PaymentMethod;
  amount: number;
  transaction_ref: string;
  sender_account: string;
  proof_url: string;
  notes: string;
  status: PaymentStatus;
  admin_notes: string;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
}

export interface Review {
  id: string;
  website_id: string;
  order_id: string | null;
  user_id: string;
  author_name: string;
  author_role: string;
  rating: number;
  comment: string;
  approved: boolean;
  created_at: string;
}

export interface Message {
  id: string;
  website_id: string | null;
  order_id: string | null;
  sender_id: string;
  recipient_id: string;
  subject: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface Favorite {
  id: string;
  user_id: string;
  website_id: string;
  created_at: string;
}

export interface SiteSettings {
  marketplace_name: string;
  hero_headline: string;
  hero_subheadline: string;
  commission_rate: number;
  support_email: string;
  bank_name: string;
  bank_account_title: string;
  bank_iban: string;
  jazzcash_title: string;
  jazzcash_number: string;
  easypaisa_title: string;
  easypaisa_number: string;
  maintenance_mode: boolean;
  updated_at: string;
}

export interface ResetTokenRecord {
  email: string;
  code: string;
  expires_at: number;
}

export interface DatabaseState {
  profiles: Profile[];
  categories: Category[];
  websites: WebsiteListing[];
  orders: Order[];
  payments: Payment[];
  reviews: Review[];
  messages: Message[];
  favorites: Favorite[];
  site_settings: SiteSettings;
  reset_tokens: ResetTokenRecord[];
}
