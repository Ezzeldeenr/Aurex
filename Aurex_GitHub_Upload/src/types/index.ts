export type TransactionType = 'expense' | 'income';
export type TransactionSource =
  | 'manual'
  | 'nlp'
  | 'ocr'
  | 'voice'
  | 'obligation'
  | 'salary_auto'
  | 'sms'
  | 'transfer';
export type AssetType = 'gold' | 'stocks' | 'certificates' | 'currency' | 'crypto' | 'other';
export type WalletType = 'cash' | 'bank' | 'instapay' | 'vodafone_cash' | 'credit_card' | 'other';
export type ObligationType = 'installment' | 'bill' | 'gameya' | 'owed_to_me' | 'owed_by_me';
export type SubscriptionPlan = 'free' | 'pro';
export type UserRole =
  | 'super_admin'
  | 'financial_manager'
  | 'accountant'
  | 'family_member'
  | 'viewer';
export type AiProvider = 'local' | 'ollama' | 'gemini';

export interface FinancialRlsPolicy {
  user_id: number;
  can_approve_ledger: number;
  can_disburse_treasury: number;
  can_view_secret_balances: number;
  can_manage_posting_rules: number;
  max_disbursement_limit: number;
}

export interface AuthUser {
  id: number;
  username?: string;
  name: string;
  email: string;
  phone?: string;
  avatar_url?: string;
  role: UserRole;
  role_name_ar?: string;
  plan: SubscriptionPlan;
  currency: string;
  allowed_modules?: string;
  is_active: number;
  is_locked?: number;
  failed_attempts?: number;
  lock_until?: number | null;
  created_at: string;
  rls_policy?: FinancialRlsPolicy;
}

export interface LicenseSettings {
  id: string;
  is_activated: number;
  activation_key_hash: string;
  activated_at: string;
  license_expiry_date: string;
  is_perpetual: number;
  hardware_id: string;
  updated_at: string;
}

export interface SyncTopology {
  id: string;
  install_role: 'main_server' | 'client';
  master_ip: string;
  tailscale_ip: string;
  funnel_url: string;
  sync_passkey: string;
  cloud_snapshot_url: string;
  onedrive_local_dir: string;
  sync_revision: number;
  updated_at: string;
  serverRunning?: boolean;
  serverPort?: number;
  pairingUri?: string;
  lan_url?: string;
  tailscale?: TailscaleExposure | null;
}

export interface TailscaleExposure {
  installed: boolean;
  running: boolean;
  tailscaleIp: string;
  dnsName: string;
  mode: 'funnel' | 'serve' | 'ip' | 'none';
  httpsPort: number;
  mobileUrl: string;
  fallbackUrl: string;
  error: string;
}

export interface SyncDevice {
  id: string;
  device_name: string;
  device_code: string;
  platform: 'windows' | 'android' | 'ios_pwa' | 'web';
  ip_address: string;
  pairing_status: 'paired' | 'pending' | 'unpaired';
  connection_status: string;
  last_sync_at: string;
}

export interface AuditLog {
  id: number;
  user_id: number;
  user_email?: string;
  actor_name?: string;
  actor_role?: string;
  action: string;
  module?: string;
  details: string;
  created_at: string;
}

export interface CloudSyncConfig {
  supabase_url: string;
  supabase_anon_key: string;
  sync_enabled: boolean;
  last_synced_at?: string;
}

export interface Wallet {
  id: number;
  user_id: number;
  name: string;
  wallet_type: WalletType;
  balance: number;
  color: string;
  is_default: number;
}

export interface Obligation {
  id: number;
  user_id: number;
  title: string;
  obligation_type: ObligationType;
  amount: number;
  due_date: string; // YYYY-MM-DD
  person_or_entity: string;
  remaining_months: number;
  status: 'pending' | 'paid';
  notes: string;
}

export interface Transaction {
  id: number;
  user_id: number;
  wallet_id?: number | null;
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  source: TransactionSource;
  created_at: string;
}

export interface Budget {
  id: number;
  user_id: number;
  category: string;
  monthly_limit: number;
  alert_threshold: number;
  month: string; // YYYY-MM
}

export interface SavingsGoal {
  id: number;
  user_id: number;
  title: string;
  target_amount: number;
  current_amount: number;
  deadline: string;
  color: string;
  is_shared?: number;
  contributors_json?: string;
}

export interface GoalContribution {
  name: string;
  amount: number;
  date: string;
}

export interface Gameya {
  id: number;
  user_id: number;
  title: string;
  organizer: string;
  monthly_amount: number;
  total_months: number;
  paid_months: number;
  payout_month: number;
  start_ym: string;
  wallet_id: number | null;
  payout_received: number;
  notes: string;
  created_at?: string;
}

export interface PersonalDebt {
  id: number;
  user_id: number;
  direction: 'owed_to_me' | 'owed_by_me';
  person_name: string;
  phone: string;
  total_amount: number;
  paid_amount: number;
  due_date: string;
  wallet_id: number | null;
  status: 'open' | 'settled';
  notes: string;
  created_at?: string;
}

export interface CreditCardAccount {
  id: number;
  user_id: number;
  name: string;
  provider: string;
  credit_limit: number;
  used_amount: number;
  statement_day: number;
  grace_days: number;
  wallet_id: number | null;
  notes: string;
  created_at?: string;
}

export interface CreditCardInstallment {
  id: number;
  user_id: number;
  card_id: number;
  title: string;
  monthly_amount: number;
  total_months: number;
  remaining_months: number;
  source_wallet_id: number | null;
  auto_on_payday: number;
  last_paid_ym: string;
  status: 'active' | 'completed';
  created_at?: string;
}

export interface RecurringBill {
  id: number;
  user_id: number;
  title: string;
  category: string;
  amount: number;
  bill_day: number;
  wallet_id: number | null;
  is_active: number;
  last_paid_ym: string;
  notes: string;
  created_at?: string;
}

export interface Investment {
  id: number;
  user_id: number;
  name: string;
  asset_type: AssetType;
  quantity: number;
  buy_price: number;
  current_price: number;
  notes: string;
  updated_at: string;
}

export interface ChatMessage {
  id: number;
  user_id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface UserSettings {
  user_name: string;
  user_phone?: string;
  currency: string;
  plan: SubscriptionPlan;
  license_key: string;
  pro_expires_at?: string;
  daily_closing_enabled?: boolean;
  daily_closing_time?: string; // HH:mm e.g. "22:00"
  ai_provider: AiProvider;
  ollama_url: string;
  ollama_model: string;
  gemini_api_key: string;
  monthly_income_goal: number;
  supabase_url: string;
  supabase_anon_key: string;
  salary_auto_deposit: boolean;
  salary_day: number;
  salary_wallet_id: number;
  salary_last_deposit: string;
}

export interface CategoryMeta {
  id: string;
  label: string;
  color: string;
  type: TransactionType;
}

export const EXPENSE_CATEGORIES: CategoryMeta[] = [
  { id: 'food', label: 'طعام ومطاعم', color: '#f97316', type: 'expense' },
  { id: 'groceries', label: 'سوبر ماركت', color: '#eab308', type: 'expense' },
  { id: 'transport', label: 'مواصلات وبنزين', color: '#3b82f6', type: 'expense' },
  { id: 'bills', label: 'فواتير ومرافق', color: '#ef4444', type: 'expense' },
  { id: 'housing', label: 'إيجار وسكن', color: '#8b5cf6', type: 'expense' },
  { id: 'shopping', label: 'تسوق وملابس', color: '#ec4899', type: 'expense' },
  { id: 'health', label: 'صحة وأدوية', color: '#14b8a6', type: 'expense' },
  { id: 'education', label: 'تعليم وكورسات', color: '#6366f1', type: 'expense' },
  { id: 'entertainment', label: 'ترفيه وخروجات', color: '#f43f5e', type: 'expense' },
  { id: 'subscriptions', label: 'اشتراكات وإنترنت', color: '#06b6d4', type: 'expense' },
  { id: 'installments', label: 'أقساط وجمعيات', color: '#a855f7', type: 'expense' },
  { id: 'transfer', label: 'التحويلات', color: '#0ea5e9', type: 'expense' },
  { id: 'other_expense', label: 'مصاريف أخرى', color: '#64748b', type: 'expense' },
];

export const INCOME_CATEGORIES: CategoryMeta[] = [
  { id: 'salary', label: 'مرتب شهري', color: '#10b981', type: 'income' },
  { id: 'freelance', label: 'عمل حر ومشاريع', color: '#22c55e', type: 'income' },
  { id: 'business', label: 'أرباح تجارة', color: '#84cc16', type: 'income' },
  { id: 'investment_return', label: 'عوائد استثمار', color: '#14b8a6', type: 'income' },
  { id: 'bonus', label: 'مكافأة أو حافز', color: '#0ea5e9', type: 'income' },
  { id: 'other_income', label: 'دخل آخر', color: '#64748b', type: 'income' },
];

export const ALL_CATEGORIES: CategoryMeta[] = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];

export const ASSET_TYPE_LABELS: Record<AssetType, { label: string; color: string }> = {
  gold: { label: 'ذهب', color: '#eab308' },
  stocks: { label: 'أسهم وبورصة', color: '#3b82f6' },
  certificates: { label: 'شهادات وودائع', color: '#10b981' },
  currency: { label: 'عملات أجنبية', color: '#8b5cf6' },
  crypto: { label: 'عملات رقمية', color: '#f97316' },
  other: { label: 'استثمارات أخرى', color: '#64748b' },
};

export const WALLET_TYPE_LABELS: Record<WalletType, { label: string; gradient: string }> = {
  cash: { label: 'كاش (نقدي)', gradient: 'from-emerald-600 to-teal-800' },
  bank: { label: 'حساب بنكي', gradient: 'from-blue-600 to-indigo-800' },
  instapay: { label: 'إنستا باي (InstaPay)', gradient: 'from-violet-600 to-purple-800' },
  vodafone_cash: { label: 'فودافون كاش', gradient: 'from-rose-600 to-red-800' },
  credit_card: { label: 'بطاقة ائتمان', gradient: 'from-amber-600 to-orange-800' },
  other: { label: 'محفظة أخرى', gradient: 'from-slate-600 to-slate-800' },
};

export const OBLIGATION_TYPE_LABELS: Record<ObligationType, { label: string; color: string }> = {
  installment: { label: 'قسط شهري', color: '#a855f7' },
  bill: { label: 'فاتورة ثابتة', color: '#ef4444' },
  gameya: { label: 'جمعية', color: '#f59e0b' },
  owed_to_me: { label: 'فلوس ليا عند حد', color: '#10b981' },
  owed_by_me: { label: 'فلوس عليا لحد', color: '#f43f5e' },
};

export function getCategoryMeta(id: string): CategoryMeta {
  return (
    ALL_CATEGORIES.find((c) => c.id === id) || {
      id,
      label: 'أخرى',
      color: '#64748b',
      type: 'expense',
    }
  );
}

let globalPrivacyMask =
  typeof localStorage !== 'undefined' && localStorage.getItem('aurex_privacy_mode') === '1';

export function getPrivacyMode(): boolean {
  return globalPrivacyMask;
}

export function setPrivacyMode(masked: boolean): void {
  globalPrivacyMask = masked;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('aurex_privacy_mode', masked ? '1' : '0');
  }
}

export function formatMoney(amount: number, currency = 'ج.م'): string {
  if (globalPrivacyMask) {
    return `••••• ${currency}`;
  }
  const formatted = new Intl.NumberFormat('ar-EG', {
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} ${currency}`;
}
