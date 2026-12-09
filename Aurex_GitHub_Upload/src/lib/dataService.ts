import { decryptStorageSync, encryptStorageSync } from './vaultCrypto';
import {
  AuditLog,
  AuthUser,
  Budget,
  ChatMessage,
  CreditCardAccount,
  CreditCardInstallment,
  FinancialRlsPolicy,
  Gameya,
  Investment,
  LicenseSettings,
  Obligation,
  PersonalDebt,
  RecurringBill,
  SavingsGoal,
  SyncDevice,
  SyncTopology,
  Transaction,
  UserRole,
  UserSettings,
  Wallet,
} from '../types';

interface AurexElectronAPI {
  isElectron: boolean;
  getCurrentUser: () => Promise<AuthUser | null>;
  login: (email: string, password: string) => Promise<{ ok: boolean; user?: AuthUser; error?: string }>;
  register: (
    name: string,
    email: string,
    password: string,
    phone?: string,
    username?: string
  ) => Promise<{ ok: boolean; user?: AuthUser; error?: string }>;
  logout: () => Promise<{ ok: boolean }>;

  adminListUsers: () => Promise<AuthUser[]>;
  adminCreateUser: (data: {
    name: string;
    username?: string;
    email?: string;
    avatar_url?: string;
    password: string;
    role: UserRole;
    plan: 'free' | 'pro';
    max_disbursement_limit?: number;
  }) => Promise<AuthUser[]>;
  adminUpdateUser: (
    id: number,
    patch: {
      name?: string;
      username?: string;
      email?: string;
      avatar_url?: string;
      password?: string;
      role?: UserRole;
      plan?: 'free' | 'pro';
      is_active?: number;
      unlock?: boolean;
      allowed_modules?: string[];
      rls_policy?: Partial<FinancialRlsPolicy>;
    }
  ) => Promise<AuthUser[]>;
  adminDeleteUser: (id: number) => Promise<AuthUser[]>;
  adminGetAuditLogs: () => Promise<AuditLog[]>;

  getLicenseSettings: () => Promise<LicenseSettings>;
  updateLicenseSettings: (patch: {
    activation_code?: string;
    license_expiry_date?: string;
    is_perpetual?: number;
    admin_passcode?: string;
    confirm_passcode?: string;
  }) => Promise<LicenseSettings>;
  verifyAdminPasscode: (passcode: string) => Promise<boolean>;
  lockLicenseForTest: (passcode: string) => Promise<{ ok: boolean; error?: string }>;
  activateLicenseCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  adminGetUserPermissions: (userId: number) => Promise<Record<string, boolean>>;
  adminSaveUserPermissions: (
    userId: number,
    perms: Record<string, boolean>,
    allowedModules?: string[]
  ) => Promise<{ saved: boolean }>;

  getSyncTopology: () => Promise<SyncTopology>;
  updateSyncTopology: (patch: Partial<SyncTopology>) => Promise<SyncTopology>;
  getSyncDevices: () => Promise<SyncDevice[]>;
  registerSyncDevice: (dev: {
    device_name: string;
    platform: 'windows' | 'android' | 'ios_pwa' | 'web';
    ip_address?: string;
  }) => Promise<SyncDevice[]>;
  deleteSyncDevice: (id: string) => Promise<SyncDevice[]>;
  writeEncryptedSnapshot: (customDir?: string) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
  refreshTailscale: () => Promise<SyncTopology>;
  probeUrl: (url: string) => Promise<{ ok: boolean; error?: string; ms?: number }>;
  depositSalaryNow: () => Promise<{ ok: boolean; error?: string }>;
  runSalaryCheck: () => Promise<{
    deposited: Array<{ userId: number; amount: number; walletId: number }>;
    billsCount?: number;
  }>;
  onDataChanged: (cb: (payload: unknown) => void) => () => void;
  getGameyat: () => Promise<Gameya[]>;
  addGameya: (g: Omit<Gameya, 'id' | 'user_id' | 'payout_received' | 'created_at'>) => Promise<Gameya[]>;
  payGameyaMonth: (id: number) => Promise<Gameya[]>;
  receiveGameyaPayout: (id: number, wid?: number) => Promise<Gameya[]>;
  deleteGameya: (id: number) => Promise<{ deleted: boolean }>;
  getPersonalDebts: () => Promise<PersonalDebt[]>;
  addPersonalDebt: (
    d: Omit<PersonalDebt, 'id' | 'user_id' | 'paid_amount' | 'status' | 'created_at'> & { recordNowInWallet?: boolean }
  ) => Promise<PersonalDebt[]>;
  settlePersonalDebt: (id: number, amount: number, wid?: number | null) => Promise<PersonalDebt[]>;
  deletePersonalDebt: (id: number) => Promise<{ deleted: boolean }>;
  getCreditCards: () => Promise<CreditCardAccount[]>;
  addCreditCard: (c: Omit<CreditCardAccount, 'id' | 'user_id' | 'created_at'>) => Promise<CreditCardAccount[]>;
  chargeCreditCard: (id: number, amount: number, desc: string) => Promise<CreditCardAccount[]>;
  payCreditCard: (id: number, amount: number, wid?: number | null) => Promise<CreditCardAccount[]>;
  deleteCreditCard: (id: number) => Promise<{ deleted: boolean }>;
  getCardInstallments: () => Promise<CreditCardInstallment[]>;
  addCardInstallment: (inst: {
    card_id: number;
    title: string;
    monthly_amount: number;
    total_months: number;
    remaining_months?: number;
    source_wallet_id?: number | null;
    auto_on_payday?: boolean;
  }) => Promise<CreditCardInstallment[]>;
  payCardInstallmentNow: (id: number) => Promise<CreditCardInstallment[]>;
  deleteCardInstallment: (id: number) => Promise<{ deleted: boolean }>;
  getRecurringBills: () => Promise<RecurringBill[]>;
  addRecurringBill: (
    b: Omit<RecurringBill, 'id' | 'user_id' | 'is_active' | 'last_paid_ym' | 'created_at'>
  ) => Promise<RecurringBill[]>;
  toggleRecurringBill: (id: number, isActive: boolean) => Promise<RecurringBill[]>;
  payRecurringBillNow: (id: number) => Promise<RecurringBill[]>;
  deleteRecurringBill: (id: number) => Promise<{ deleted: boolean }>;

  getWallets: () => Promise<Wallet[]>;
  addWallet: (w: Omit<Wallet, 'id' | 'user_id' | 'is_default'>) => Promise<Wallet[]>;
  transferWallet: (fromId: number, toId: number, amount: number, note?: string) => Promise<Wallet[]>;
  updateWalletBalance: (id: number, amount: number, mode: 'set' | 'add') => Promise<Wallet[]>;
  deleteWallet: (id: number) => Promise<{ deleted: boolean }>;

  getObligations: () => Promise<Obligation[]>;
  addObligation: (o: Omit<Obligation, 'id' | 'user_id' | 'status'>) => Promise<Obligation[]>;
  markObligationPaid: (id: number) => Promise<Obligation[]>;
  deleteObligation: (id: number) => Promise<{ deleted: boolean }>;

  getTransactions: () => Promise<Transaction[]>;
  addTransaction: (tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>) => Promise<Transaction>;
  deleteTransaction: (id: number) => Promise<{ deleted: boolean }>;
  getBudgets: (month?: string) => Promise<Budget[]>;
  upsertBudget: (b: Omit<Budget, 'id' | 'user_id'>) => Promise<Budget[]>;
  deleteBudget: (id: number) => Promise<{ deleted: boolean }>;
  getGoals: () => Promise<SavingsGoal[]>;
  addGoal: (g: Omit<SavingsGoal, 'id' | 'user_id'>) => Promise<SavingsGoal[]>;
  contributeGoal: (id: number, amount: number, contributorName?: string) => Promise<SavingsGoal[]>;
  deleteGoal: (id: number) => Promise<{ deleted: boolean }>;
  getInvestments: () => Promise<Investment[]>;
  addInvestment: (inv: Omit<Investment, 'id' | 'user_id' | 'updated_at'>) => Promise<Investment[]>;
  updateInvestmentPrice: (id: number, price: number) => Promise<Investment[]>;
  deleteInvestment: (id: number) => Promise<{ deleted: boolean }>;
  getChatMessages: () => Promise<ChatMessage[]>;
  addChatMessage: (role: 'user' | 'assistant', content: string) => Promise<ChatMessage[]>;
  clearChat: () => Promise<ChatMessage[]>;
  getSettings: () => Promise<Record<string, string>>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<Record<string, string>>;
  resetAllData: () => Promise<{ reset: boolean }>;
  getDbPath: () => Promise<string>;
  selectFolder: (title?: string) => Promise<string | null>;
  performDualBackup: (opts: {
    localDir: string;
    oneDriveDir: string;
    retentionDays?: number;
  }) => Promise<{ ok: boolean; fileName?: string; localPath?: string; oneDrivePath?: string; snapshotPath?: string }>;
  restoreBackupDb: () => Promise<{ ok: boolean; path?: string; error?: string }>;
  getVersionInfo: () => Promise<{ version: string; platform: string; arch: string }>;
  checkGithubUpdate: (repoUrl?: string) => Promise<{
    success: boolean;
    hasUpdate: boolean;
    currentVersion: string;
    latestVersion: string;
    releaseName?: string;
    releaseNotes?: string;
    downloadUrl?: string;
    assetName?: string;
    assetSize?: number;
    apkDownloadUrl?: string;
    publishedAt?: string;
    message?: string;
    error?: string;
  }>;
  downloadGithubUpdate: (params: {
    downloadUrl: string;
    assetName?: string;
    expectedSize?: number;
  }) => Promise<{ success: boolean; filePath?: string; fileName?: string; alreadyDownloaded?: boolean; error?: string }>;
  applyGithubUpdate: (params?: { filePath?: string; silent?: boolean }) => Promise<{ success: boolean; action: string }>;
  setInstallOnClose: (shouldInstall: boolean) => Promise<{ success: boolean; installOnClose: boolean }>;
  onUpdateDownloadProgress: (cb: (p: { percent: number; downloaded: number; total: number }) => void) => () => void;
  exportDb: () => Promise<{ exported: boolean; path?: string }>;
  exportPdf: () => Promise<{ exported: boolean; path?: string }>;
}

declare global {
  interface Window {
    mizanAPI?: AurexElectronAPI;
    aurexAPI?: AurexElectronAPI;
  }
}

const DEFAULT_SETTINGS: UserSettings = {
  user_name: 'مالك Aurex',
  currency: 'ج.م',
  plan: 'free',
  license_key: '',
  ai_provider: 'local',
  ollama_url: 'http://localhost:11434',
  ollama_model: 'llama3.2',
  gemini_api_key: '',
  monthly_income_goal: 20000,
  supabase_url: '',
  supabase_anon_key: '',
  salary_auto_deposit: false,
  salary_day: 1,
  salary_wallet_id: 0,
  salary_last_deposit: '',
};

function parseSettings(raw: Record<string, string>): UserSettings {
  return {
    user_name: raw.user_name || DEFAULT_SETTINGS.user_name,
    currency: raw.currency || DEFAULT_SETTINGS.currency,
    plan: (raw.plan as UserSettings['plan']) || 'free',
    license_key: raw.license_key || '',
    ai_provider: (raw.ai_provider as UserSettings['ai_provider']) || 'local',
    ollama_url: raw.ollama_url || DEFAULT_SETTINGS.ollama_url,
    ollama_model: raw.ollama_model || DEFAULT_SETTINGS.ollama_model,
    gemini_api_key: raw.gemini_api_key || '',
    monthly_income_goal: Number(raw.monthly_income_goal) || 20000,
    supabase_url: raw.supabase_url || '',
    supabase_anon_key: raw.supabase_anon_key || '',
    salary_auto_deposit: raw.salary_auto_deposit === '1' || raw.salary_auto_deposit === 'true',
    salary_day: Number(raw.salary_day) || 1,
    salary_wallet_id: Number(raw.salary_wallet_id) || 0,
    salary_last_deposit: raw.salary_last_deposit || '',
  };
}

/** Default PC endpoint for the Android APK: Aurex's DEDICATED Tailscale HTTPS port (never bare :443). */
export const DEFAULT_AUREX_SERVER_URL = 'https://abdelazizhelmy.tail245dbf.ts.net:8443';

function isBareTsNet(u: string): boolean {
  try {
    const p = new URL(u);
    return p.hostname.endsWith('.ts.net') && !p.port;
  } catch {
    return true;
  }
}

/**
 * Resolves the PC server URL on mobile:
 * 1. Saved (paired) URL (ignoring legacy bare *.ts.net that points to other apps)
 * 2. If this PWA was opened from the PC itself (iPhone Safari) -> window.location.origin
 * 3. Built-in default (dedicated :8443 port)
 */
export function resolveMobileServerUrl(): string {
  const saved = localStorage.getItem('aurex_mobile_server_url') || '';
  if (saved && !isBareTsNet(saved)) return saved.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const { protocol, hostname, origin } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      return origin;
    }
  }
  return DEFAULT_AUREX_SERVER_URL;
}

/** Reads ?server=...&key=... pairing params (from QR / shared link) into localStorage. */
export function bootstrapPairingFromUrl(): { server?: string; key?: string } {
  try {
    const params = new URLSearchParams(window.location.search);
    const server = params.get('server') || '';
    const key = params.get('key') || '';
    if (server) localStorage.setItem('aurex_mobile_server_url', server.replace(/\/$/, ''));
    if (key) localStorage.setItem('aurex_mobile_sync_key', key);
    if ((server || key) && window.history?.replaceState) {
      params.delete('server');
      params.delete('key');
      const q = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
    }
    return { server: server || undefined, key: key || undefined };
  } catch {
    return {};
  }
}

/** Parses AUREX://<base64 json> pairing URIs or http(s) links with ?server=&key=. */
export function parsePairingPayload(text: string): { server: string; key: string } | null {
  const t = text.trim();
  try {
    if (/^AUREX:\/\//i.test(t)) {
      const json = JSON.parse(decodeURIComponent(escape(atob(t.replace(/^AUREX:\/\//i, '')))));
      if (json?.ip) return { server: String(json.ip).replace(/\/$/, ''), key: String(json.syncKey || '') };
    }
    if (/^https?:\/\//i.test(t)) {
      const u = new URL(t);
      const key = u.searchParams.get('key') || '';
      const server = u.searchParams.get('server') || u.origin;
      return { server: server.replace(/\/$/, ''), key };
    }
  } catch {
    // ignore
  }
  return null;
}

const LS_KEY = 'mizan_local_store_v2';

function normDigits(s: string): string {
  return String(s || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

interface LocalStore {
  wallets: Wallet[];
  obligations: Obligation[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  investments: Investment[];
  gameyat?: Gameya[];
  personal_debts?: PersonalDebt[];
  credit_cards?: CreditCardAccount[];
  credit_card_installments?: CreditCardInstallment[];
  recurring_bills?: RecurringBill[];
  chat: ChatMessage[];
  settings: UserSettings;
  nextId: number;
}

let _memLocalStore: LocalStore | null = null;
let _persistTimer: number | null = null;
let _memWebUser: AuthUser | null | undefined = undefined;

function getLocalStore(): LocalStore {
  if (_memLocalStore) return _memLocalStore;
  const existingRaw = localStorage.getItem(LS_KEY);
  const existing = decryptStorageSync(existingRaw);
  if (existing) {
    try {
      _memLocalStore = JSON.parse(existing);
      return _memLocalStore!;
    } catch {
      // fall through to fresh store
    }
  }
  // Fresh install starts 100% clean (zero sample data); existing users keep all their data on update!
  const initial: LocalStore = {
    nextId: 100,
    settings: { ...DEFAULT_SETTINGS, monthly_income_goal: 0 },
    wallets: [
      { id: 1, user_id: 1, name: 'المحفظة النقدية (كاش)', wallet_type: 'cash', balance: 0, color: '#10b981', is_default: 1 },
      { id: 2, user_id: 1, name: 'الحساب البنكي', wallet_type: 'bank', balance: 0, color: '#3b82f6', is_default: 0 },
    ],
    obligations: [],
    transactions: [],
    budgets: [],
    goals: [],
    investments: [],
    gameyat: [],
    personal_debts: [],
    credit_cards: [],
    credit_card_installments: [],
    recurring_bills: [],
    chat: [
      { id: 1, user_id: 1, role: 'assistant', content: 'أهلاً بك في Aurex! ابدأ بإضافة رصيد محافظك أو تسجيل أول حركة بالصوت أو الكتابة.', created_at: new Date().toISOString() },
    ],
  };
  _memLocalStore = initial;
  localStorage.setItem(LS_KEY, encryptStorageSync(JSON.stringify(initial)));
  return initial;
}

function saveLocalStore(store: LocalStore) {
  _memLocalStore = store;
  // Debounced async persistence so UI remains 0ms instant even with 10,000+ transactions!
  if (_persistTimer !== null) {
    window.clearTimeout(_persistTimer);
  }
  _persistTimer = window.setTimeout(() => {
    _persistTimer = null;
    try {
      const serialized = JSON.stringify(store);
      const encrypted = encryptStorageSync(serialized);
      localStorage.setItem(LS_KEY, encrypted);
      import('./persistentStorage').then((m) => m.mirrorKeyToVault(LS_KEY, serialized)).catch(() => undefined);
    } catch {
      // ignore quota errors
    }
  }, 150);
}

export const dataService = {
  isElectron(): boolean {
    return Boolean(window.aurexAPI?.isElectron || window.mizanAPI?.isElectron);
  },

  async getCurrentUser(): Promise<AuthUser | null> {
    if (window.mizanAPI) return window.mizanAPI.getCurrentUser();
    if (_memWebUser !== undefined) return _memWebUser;
    const raw = localStorage.getItem('aurex_web_user') || sessionStorage.getItem('aurex_web_user');
    const saved = decryptStorageSync(raw);
    _memWebUser = saved ? JSON.parse(saved) : null;
    return _memWebUser ?? null;
  },

  async login(email: string, password: string): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
    if (window.mizanAPI) return window.mizanAPI.login(email, password);
    const idTrim = normDigits(email).trim().toLowerCase();
    const pwTrim = normDigits(password).trim();
    const customRaw = localStorage.getItem('aurex_mobile_users_v1');
    const customUsers: Array<AuthUser & { password?: string; username?: string }> = customRaw ? JSON.parse(customRaw) : [];

    // Super Admin on Mobile: username "1" / password "1" (or admin / 1)
    if ((idTrim === '1' || idTrim === 'admin' || idTrim === 'admin@aurex.app') && pwTrim === '1') {
      const saUser: AuthUser = {
        id: 1,
        username: '1',
        name: 'مالك Aurex',
        email: 'admin@aurex.app',
        role: 'super_admin',
        role_name_ar: 'المدير الأعلى (Super Admin)',
        plan: 'pro',
        currency: 'ج.م',
        is_active: 1,
        created_at: new Date().toISOString(),
      };
      const saStr = JSON.stringify(saUser);
      localStorage.setItem('aurex_web_user', saStr);
      sessionStorage.setItem('aurex_web_user', saStr);
      import('./persistentStorage').then((m) => m.mirrorKeyToVault('aurex_web_user', saStr)).catch(() => undefined);
      return { ok: true, user: saUser };
    }

    // If linked to PC via Tailscale, verify against PC's live SQLite users table!
    const savedKey = localStorage.getItem('aurex_mobile_sync_key') || '';
    if (savedKey) {
      try {
        const base = resolveMobileServerUrl().replace(/\/$/, '');
        const res = await fetch(`${base}/api/lan/mobile-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-aurex-sync-key': savedKey },
          body: JSON.stringify({ identifier: idTrim, password: pwTrim }),
        });
        if (res.ok) {
          const remote = await res.json();
          if (remote?.ok && remote.user) {
            const cached = { ...remote.user, password: pwTrim };
            const others = customUsers.filter((u) => u.id !== remote.user.id);
            localStorage.setItem('aurex_mobile_users_v1', JSON.stringify([...others, cached]));
            localStorage.setItem('aurex_web_user', JSON.stringify(remote.user));
            sessionStorage.setItem('aurex_web_user', JSON.stringify(remote.user));
            return { ok: true, user: remote.user };
          }
        }
      } catch {
        // offline fallback to cached mobile users below
      }
    }

    const found = customUsers.find(
      (u) =>
        (u.username?.toLowerCase() === idTrim || u.email?.toLowerCase() === idTrim || u.name.toLowerCase() === idTrim) &&
        (!u.password || normDigits(u.password) === pwTrim)
    );
    if (found) {
      localStorage.setItem('aurex_web_user', JSON.stringify(found));
      sessionStorage.setItem('aurex_web_user', JSON.stringify(found));
      return { ok: true, user: found };
    }

    return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة. (لو الحساب على الكمبيوتر اضغط زرار الربط أولاً).' };
  },

  async register(
    name: string,
    email: string,
    password: string,
    phone = '',
    username = ''
  ): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
    if (window.mizanAPI) return window.mizanAPI.register(name, email, password, phone, username);
    const idClean = normDigits(email).trim().toLowerCase();
    const userClean = normDigits(username || idClean.split('@')[0]).trim().toLowerCase().replace(/\s+/g, '');
    const pwClean = normDigits(password).trim();
    const phoneClean = normDigits(phone).trim();
    if (!name.trim() || !userClean || !idClean || !pwClean) {
      return { ok: false, error: 'يرجى إدخال الاسم واسم المستخدم والبريد الإلكتروني وكلمة المرور.' };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(idClean)) {
      return { ok: false, error: 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com).' };
    }
    if (phoneClean.replace(/\D/g, '').length < 10) {
      return { ok: false, error: 'رقم التليفون إلزامي (يرجى إدخال رقم موبايل صحيح مثل 010xxxxxxxx).' };
    }
    const customRaw = localStorage.getItem('aurex_mobile_users_v1');
    const customUsers: Array<AuthUser & { password?: string; username?: string }> = customRaw ? JSON.parse(customRaw) : [];
    if (customUsers.some((x) => x.username?.toLowerCase() === userClean || x.email?.toLowerCase() === idClean)) {
      return { ok: false, error: 'اسم المستخدم أو البريد الإلكتروني مسجل بالفعل.' };
    }
    const u: AuthUser & { password?: string; username?: string } = {
      id: Date.now(),
      username: userClean,
      name: name.trim(),
      email: idClean,
      phone: phoneClean,
      password: pwClean,
      role: 'family_member',
      role_name_ar: 'عضو عائلة / شريك',
      plan: 'free',
      currency: 'ج.م',
      is_active: 1,
      created_at: new Date().toISOString(),
    };
    customUsers.push(u);
    const usersStr = JSON.stringify(customUsers);
    const userStr = JSON.stringify(u);
    localStorage.setItem('aurex_mobile_users_v1', usersStr);
    localStorage.setItem('aurex_web_user', userStr);
    sessionStorage.setItem('aurex_web_user', userStr);
    // Also persist user_name & user_phone into local store settings
    const store = getLocalStore();
    store.settings.user_name = name.trim();
    store.settings.user_phone = phoneClean;
    saveLocalStore(store);
    import('./persistentStorage')
      .then((m) => {
        m.mirrorKeyToVault('aurex_mobile_users_v1', usersStr);
        m.mirrorKeyToVault('aurex_web_user', userStr);
      })
      .catch(() => undefined);
    return { ok: true, user: u };
  },

  async logout(): Promise<void> {
    _memWebUser = null;
    if (window.mizanAPI) {
      await window.mizanAPI.logout();
      return;
    }
    localStorage.removeItem('aurex_web_user');
    sessionStorage.removeItem('aurex_web_user');
  },

  async adminListUsers(): Promise<AuthUser[]> {
    if (window.mizanAPI) return window.mizanAPI.adminListUsers();
    const u = await this.getCurrentUser();
    return u ? [u] : [];
  },

  async adminCreateUser(data: {
    name: string;
    username?: string;
    email?: string;
    avatar_url?: string;
    password: string;
    role: UserRole;
    plan: 'free' | 'pro';
    max_disbursement_limit?: number;
  }): Promise<AuthUser[]> {
    if (window.mizanAPI) return window.mizanAPI.adminCreateUser(data);
    return this.adminListUsers();
  },

  async adminUpdateUser(
    id: number,
    patch: {
      name?: string;
      username?: string;
      email?: string;
      avatar_url?: string;
      password?: string;
      role?: UserRole;
      plan?: 'free' | 'pro';
      is_active?: number;
      unlock?: boolean;
      allowed_modules?: string[];
      rls_policy?: Partial<FinancialRlsPolicy>;
    }
  ): Promise<AuthUser[]> {
    if (window.mizanAPI) return window.mizanAPI.adminUpdateUser(id, patch);
    return this.adminListUsers();
  },

  async adminDeleteUser(id: number): Promise<AuthUser[]> {
    if (window.mizanAPI) return window.mizanAPI.adminDeleteUser(id);
    return this.adminListUsers();
  },

  async adminGetAuditLogs(): Promise<AuditLog[]> {
    if (window.mizanAPI) return window.mizanAPI.adminGetAuditLogs();
    return [];
  },

  async getLicenseSettings(): Promise<LicenseSettings> {
    if (window.mizanAPI) return window.mizanAPI.getLicenseSettings();
    const isAct = localStorage.getItem('aurex_mobile_activated') === '1' ? 1 : 0;
    const hw =
      localStorage.getItem('aurex_mobile_hwid') ||
      (() => {
        const gen = 'AXMOB-' + Math.random().toString(36).slice(2, 10).toUpperCase();
        localStorage.setItem('aurex_mobile_hwid', gen);
        return gen;
      })();
    return {
      id: 'primary_license',
      is_activated: isAct,
      activation_key_hash: '',
      activated_at: localStorage.getItem('aurex_mobile_activated_at') || '',
      license_expiry_date: '2027-12-31',
      is_perpetual: 0,
      hardware_id: hw,
      updated_at: new Date().toISOString(),
    };
  },

  async updateLicenseSettings(patch: {
    activation_code?: string;
    license_expiry_date?: string;
    is_perpetual?: number;
    admin_passcode?: string;
    confirm_passcode?: string;
  }): Promise<LicenseSettings> {
    if (window.mizanAPI) return window.mizanAPI.updateLicenseSettings(patch);
    return this.getLicenseSettings();
  },

  async verifyAdminPasscode(passcode: string): Promise<boolean> {
    if (window.mizanAPI) return window.mizanAPI.verifyAdminPasscode(passcode);
    const p = normDigits(passcode).trim();
    return p === '171994' || p === '1711994';
  },

  async lockLicenseForTest(passcode: string): Promise<{ ok: boolean; error?: string }> {
    if (window.mizanAPI) return window.mizanAPI.lockLicenseForTest(passcode);
    const p = normDigits(passcode).trim();
    if (p !== '171994' && p !== '1711994') return { ok: false, error: 'رمز الباسكود غير صحيح!' };
    localStorage.setItem('aurex_mobile_activated', '0');
    return { ok: true };
  },

  async activateLicenseCode(code: string): Promise<{ ok: boolean; error?: string }> {
    if (window.mizanAPI) return window.mizanAPI.activateLicenseCode(code);
    const upper = code.trim().toUpperCase();
    const ok =
      upper === 'ABDELAZIZ01016047775' ||
      /^(?:AUREX|MIZAN|VITACORE)-[A-Z0-9]{2,6}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(upper);
    if (!ok) {
      return { ok: false, error: 'كود التفعيل غير صالح. تواصل عبر واتساب 01016047775.' };
    }
    localStorage.setItem('aurex_mobile_activated', '1');
    localStorage.setItem('aurex_mobile_activated_at', new Date().toISOString());
    return { ok: true };
  },

  getPendingOfflineCount(): number {
    try {
      const txQ = JSON.parse(localStorage.getItem('aurex_offline_tx_queue') || '[]');
      const trQ = JSON.parse(localStorage.getItem('aurex_offline_transfer_queue') || '[]');
      const adjQ = JSON.parse(localStorage.getItem('aurex_offline_balance_queue') || '[]');
      const delQ = JSON.parse(localStorage.getItem('aurex_offline_delete_queue') || '[]');
      return (
        (Array.isArray(txQ) ? txQ.length : 0) +
        (Array.isArray(trQ) ? trQ.length : 0) +
        (Array.isArray(adjQ) ? adjQ.length : 0) +
        (Array.isArray(delQ) ? delQ.length : 0)
      );
    } catch {
      return 0;
    }
  },

  async flushOfflineQueue(baseUrl: string, key: string): Promise<number> {
    try {
      const txQ = JSON.parse(localStorage.getItem('aurex_offline_tx_queue') || '[]');
      const trQ = JSON.parse(localStorage.getItem('aurex_offline_transfer_queue') || '[]');
      const adjQ = JSON.parse(localStorage.getItem('aurex_offline_balance_queue') || '[]');
      const delQ = JSON.parse(localStorage.getItem('aurex_offline_delete_queue') || '[]');
      const total =
        (Array.isArray(txQ) ? txQ.length : 0) +
        (Array.isArray(trQ) ? trQ.length : 0) +
        (Array.isArray(adjQ) ? adjQ.length : 0) +
        (Array.isArray(delQ) ? delQ.length : 0);
      if (total === 0) return 0;
      const res = await fetch(`${baseUrl}/api/lan/sync-push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-aurex-sync-key': key },
        body: JSON.stringify({
          newTransactions: Array.isArray(txQ) ? txQ : [],
          walletTransfers: Array.isArray(trQ) ? trQ : [],
          walletBalanceAdjusts: Array.isArray(adjQ) ? adjQ : [],
          deletedRecords: Array.isArray(delQ) ? delQ : [],
        }),
      });
      if (res.ok) {
        localStorage.removeItem('aurex_offline_tx_queue');
        localStorage.removeItem('aurex_offline_transfer_queue');
        localStorage.removeItem('aurex_offline_balance_queue');
        localStorage.removeItem('aurex_offline_delete_queue');
        return total;
      }
    } catch {
      // keep queued for next sync
    }
    return 0;
  },

  /** Automatic background two-way sync on Mobile when online + passkey already configured. */
  async tryAutoSyncBackground(): Promise<boolean> {
    if (this.isElectron()) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    const savedKey = localStorage.getItem('aurex_mobile_sync_key') || '';
    if (!savedKey) return false;
    const res = await this.mobileSyncWithTailscale(savedKey, resolveMobileServerUrl());
    return res.ok;
  },

  /**
   * Zero-IP Mobile Tailscale Auto-Sync:
   * Pushes offline/family transactions first, then pulls the latest merged state!
   */
  async mobileSyncWithTailscale(
    syncPasskey: string,
    overrideUrl?: string
  ): Promise<{ ok: boolean; message: string; revision?: number }> {
    const defaultUrl = overrideUrl?.trim() || resolveMobileServerUrl();
    const baseUrl = defaultUrl.replace(/\/$/, '');
    const key = syncPasskey.trim();
    if (!key) {
      return { ok: false, message: 'يرجى إدخال باسورد الربط (Tailscale Passkey).' };
    }
    try {
      const pushedCount = await this.flushOfflineQueue(baseUrl, key);
      const res = await fetch(`${baseUrl}/api/lan/sync-pull`, {
        headers: { 'x-aurex-sync-key': key },
      });
      if (res.status === 401 || res.status === 429) {
        return { ok: false, message: 'باسورد الربط غير صحيح أو تم الحظر المؤقت.' };
      }
      if (!res.ok) {
        return { ok: false, message: `تعذر الاتصال بجهاز الكمبيوتر (HTTP ${res.status}). تأكد من تشغيل Aurex و Tailscale.` };
      }
      const data = await res.json();
      localStorage.setItem('aurex_mobile_server_url', baseUrl);
      localStorage.setItem('aurex_mobile_sync_key', key);
      if (data.cloudSnapshotUrl) {
        localStorage.setItem('aurex_mobile_cloud_snapshot_url', data.cloudSnapshotUrl);
      }
      if (data.state) {
        const store = getLocalStore();
        if (Array.isArray(data.state.wallets)) store.wallets = data.state.wallets;
        if (Array.isArray(data.state.transactions)) store.transactions = data.state.transactions;
        if (Array.isArray(data.state.obligations)) store.obligations = data.state.obligations;
        if (Array.isArray(data.state.budgets)) store.budgets = data.state.budgets;
        if (Array.isArray(data.state.savings_goals)) store.goals = data.state.savings_goals;
        if (Array.isArray(data.state.investments)) store.investments = data.state.investments;
        if (Array.isArray(data.state.gameyat)) store.gameyat = data.state.gameyat;
        if (Array.isArray(data.state.personal_debts)) store.personal_debts = data.state.personal_debts;
        if (Array.isArray(data.state.credit_cards)) store.credit_cards = data.state.credit_cards;
        if (Array.isArray(data.state.credit_card_installments))
          store.credit_card_installments = data.state.credit_card_installments;
        if (Array.isArray(data.state.recurring_bills)) store.recurring_bills = data.state.recurring_bills;
        saveLocalStore(store);
      }
      localStorage.setItem('aurex_mobile_last_sync', new Date().toLocaleString('ar-EG'));
      const pushedNote = pushedCount > 0 ? ` (وتم رفع ${pushedCount} حركات مسجلة أوفلاين)` : '';
      return {
        ok: true,
        revision: data.revision || 1,
        message: `تم الربط وسحب أحدث البيانات تلقائياً عبر Tailscale (Rev #${data.revision || 1})${pushedNote}! ✓`,
      };
    } catch {
      return {
        ok: false,
        message: 'تعذر الوصول لجهاز الكمبيوتر عبر Tailscale. تأكد من تفعيل Tailscale على الجهازين.',
      };
    }
  },

  async adminGetUserPermissions(userId: number): Promise<Record<string, boolean>> {
    if (window.mizanAPI) return window.mizanAPI.adminGetUserPermissions(userId);
    return {};
  },

  async adminSaveUserPermissions(
    userId: number,
    perms: Record<string, boolean>,
    allowedModules?: string[]
  ): Promise<{ saved: boolean }> {
    if (window.mizanAPI) return window.mizanAPI.adminSaveUserPermissions(userId, perms, allowedModules);
    return { saved: true };
  },

  async getSyncTopology(): Promise<SyncTopology> {
    if (window.mizanAPI) return window.mizanAPI.getSyncTopology();
    return {
      id: 'local_host',
      install_role: 'main_server',
      master_ip: '127.0.0.1',
      tailscale_ip: '',
      funnel_url: '',
      sync_passkey: 'AUREX-SYNC-2026',
      cloud_snapshot_url: '',
      onedrive_local_dir: '',
      sync_revision: 1,
      updated_at: new Date().toISOString(),
      serverRunning: false,
      serverPort: 4789,
      pairingUri: '',
    };
  },

  async updateSyncTopology(patch: Partial<SyncTopology>): Promise<SyncTopology> {
    if (window.mizanAPI) return window.mizanAPI.updateSyncTopology(patch);
    return this.getSyncTopology();
  },

  async refreshTailscale(): Promise<SyncTopology> {
    if (window.mizanAPI?.refreshTailscale) return window.mizanAPI.refreshTailscale();
    return this.getSyncTopology();
  },

  async probeUrl(url: string): Promise<{ ok: boolean; error?: string; ms?: number }> {
    if (window.mizanAPI?.probeUrl) return window.mizanAPI.probeUrl(url);
    const started = Date.now();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`${url.replace(/\/$/, '')}/api/lan/info`, { signal: ctrl.signal });
      clearTimeout(timer);
      const j = await res.json();
      return j?.app === 'Aurex' ? { ok: true, ms: Date.now() - started } : { ok: false, error: 'الرابط يفتح برنامجاً آخر' };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'تعذر الاتصال' };
    }
  },

  async depositSalaryNow(): Promise<{ ok: boolean; error?: string }> {
    if (window.mizanAPI?.depositSalaryNow) return window.mizanAPI.depositSalaryNow();
    const store = getLocalStore();
    const s = store.settings;
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    if (s.salary_last_deposit === ym) return { ok: false, error: 'تم إيداع مرتب هذا الشهر بالفعل.' };
    if (!(s.monthly_income_goal > 0)) return { ok: false, error: 'حدد قيمة المرتب أولاً.' };
    this.applyLocalSalary(store, ym, now.toISOString().slice(0, 10));
    return { ok: true };
  },

  /** Mobile/local mode: same payday logic as the PC database. */
  async runSalaryCheck(): Promise<number> {
    if (window.mizanAPI?.runSalaryCheck) {
      const r = await window.mizanAPI.runSalaryCheck();
      return r.deposited.length;
    }
    const store = getLocalStore();
    const s = store.settings;
    if (!s.salary_auto_deposit || !(s.monthly_income_goal > 0)) return 0;
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    if (s.salary_last_deposit === ym) return 0;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const day = Math.min(Math.max(1, s.salary_day || 1), lastDay);
    if (now.getDate() < day) return 0;
    this.applyLocalSalary(store, ym, `${ym}-${String(day).padStart(2, '0')}`);
    return 1;
  },

  applyLocalSalary(store: LocalStore, ym: string, date: string) {
    const s = store.settings;
    const wallet =
      store.wallets.find((w) => w.id === s.salary_wallet_id) ||
      store.wallets.find((w) => w.is_default) ||
      store.wallets[0];
    const amount = s.monthly_income_goal;
    store.transactions = [
      {
        id: ++store.nextId,
        user_id: 1,
        wallet_id: wallet?.id ?? null,
        type: 'income',
        amount,
        category: 'salary',
        description: `إيداع المرتب التلقائي — شهر ${ym}`,
        date,
        source: 'salary_auto',
        created_at: new Date().toISOString(),
      } as Transaction,
      ...store.transactions,
    ];
    if (wallet) {
      store.wallets = store.wallets.map((w) => (w.id === wallet.id ? { ...w, balance: w.balance + amount } : w));
    }
    store.settings = { ...s, salary_last_deposit: ym };
    saveLocalStore(store);
  },

  async getSyncDevices(): Promise<SyncDevice[]> {
    if (window.mizanAPI) return window.mizanAPI.getSyncDevices();
    return [];
  },

  async registerSyncDevice(dev: {
    device_name: string;
    platform: 'windows' | 'android' | 'ios_pwa' | 'web';
    ip_address?: string;
  }): Promise<SyncDevice[]> {
    if (window.mizanAPI) return window.mizanAPI.registerSyncDevice(dev);
    return [];
  },

  async deleteSyncDevice(id: string): Promise<SyncDevice[]> {
    if (window.mizanAPI) return window.mizanAPI.deleteSyncDevice(id);
    return [];
  },

  async writeEncryptedSnapshot(customDir?: string): Promise<{ ok: boolean; filePath?: string; error?: string }> {
    if (window.mizanAPI) return window.mizanAPI.writeEncryptedSnapshot(customDir);
    return { ok: false, error: 'متاح في نسخة الديسكتوب فقط.' };
  },

  async getWallets(): Promise<Wallet[]> {
    if (window.mizanAPI) return window.mizanAPI.getWallets();
    return getLocalStore().wallets;
  },

  async addWallet(w: Omit<Wallet, 'id' | 'user_id' | 'is_default'>): Promise<Wallet[]> {
    if (window.mizanAPI) return window.mizanAPI.addWallet(w);
    const store = getLocalStore();
    store.wallets.push({ ...w, id: ++store.nextId, user_id: 1, is_default: 0 });
    saveLocalStore(store);
    return store.wallets;
  },

  async transferWallet(fromId: number, toId: number, amount: number, note?: string): Promise<Wallet[]> {
    if (window.mizanAPI) return window.mizanAPI.transferWallet(fromId, toId, amount, note);
    const store = getLocalStore();
    const fromW = store.wallets.find((w) => w.id === fromId);
    const toW = store.wallets.find((w) => w.id === toId);
    store.wallets = store.wallets.map((w) =>
      w.id === fromId ? { ...w, balance: w.balance - amount } : w.id === toId ? { ...w, balance: w.balance + amount } : w
    );
    const today = new Date().toISOString().slice(0, 10);
    const sync_uid = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    store.transactions = [
      {
        id: ++store.nextId,
        user_id: 1,
        wallet_id: fromId,
        type: 'expense',
        amount,
        category: 'transfer',
        description: note?.trim() || `تحويل من (${fromW?.name || '#' + fromId}) إلى (${toW?.name || '#' + toId})`,
        date: today,
        source: 'transfer',
        created_at: new Date().toISOString(),
      },
      ...store.transactions,
    ];
    saveLocalStore(store);
    try {
      const trQ = JSON.parse(localStorage.getItem('aurex_offline_transfer_queue') || '[]');
      const next = Array.isArray(trQ) ? trQ : [];
      next.push({ sync_uid, fromId, toId, amount, date: today });
      localStorage.setItem('aurex_offline_transfer_queue', JSON.stringify(next));
      const savedKey = localStorage.getItem('aurex_mobile_sync_key') || '';
      if (savedKey) this.flushOfflineQueue(resolveMobileServerUrl(), savedKey).catch(() => undefined);
    } catch {
      // ignore
    }
    return store.wallets;
  },

  async updateWalletBalance(id: number, amount: number, mode: 'set' | 'add'): Promise<Wallet[]> {
    if (window.mizanAPI) return window.mizanAPI.updateWalletBalance(id, amount, mode);
    const store = getLocalStore();
    store.wallets = store.wallets.map((w) =>
      w.id === id ? { ...w, balance: mode === 'add' ? w.balance + amount : amount } : w
    );
    saveLocalStore(store);
    try {
      const adjQ = JSON.parse(localStorage.getItem('aurex_offline_balance_queue') || '[]');
      const next = Array.isArray(adjQ) ? adjQ : [];
      next.push({ sync_uid: `adj_${Date.now()}`, walletId: id, amount, mode });
      localStorage.setItem('aurex_offline_balance_queue', JSON.stringify(next));
      const savedKey = localStorage.getItem('aurex_mobile_sync_key') || '';
      if (savedKey) this.flushOfflineQueue(resolveMobileServerUrl(), savedKey).catch(() => undefined);
    } catch {
      // ignore
    }
    return store.wallets;
  },

  async deleteWallet(id: number): Promise<void> {
    if (window.mizanAPI) {
      await window.mizanAPI.deleteWallet(id);
      return;
    }
    const store = getLocalStore();
    store.wallets = store.wallets.filter((w) => w.id !== id);
    saveLocalStore(store);
  },

  async getObligations(): Promise<Obligation[]> {
    if (window.mizanAPI) return window.mizanAPI.getObligations();
    return getLocalStore().obligations;
  },

  async addObligation(o: Omit<Obligation, 'id' | 'user_id' | 'status'>): Promise<Obligation[]> {
    if (window.mizanAPI) return window.mizanAPI.addObligation(o);
    const store = getLocalStore();
    store.obligations.push({ ...o, id: ++store.nextId, user_id: 1, status: 'pending' });
    saveLocalStore(store);
    return store.obligations;
  },

  async markObligationPaid(id: number): Promise<Obligation[]> {
    if (window.mizanAPI) return window.mizanAPI.markObligationPaid(id);
    const store = getLocalStore();
    store.obligations = store.obligations.map((o) =>
      o.id === id ? { ...o, status: 'paid', remaining_months: 0 } : o
    );
    saveLocalStore(store);
    return store.obligations;
  },

  async deleteObligation(id: number): Promise<void> {
    if (window.mizanAPI) {
      await window.mizanAPI.deleteObligation(id);
      return;
    }
    const store = getLocalStore();
    store.obligations = store.obligations.filter((o) => o.id !== id);
    saveLocalStore(store);
  },

  async getTransactions(): Promise<Transaction[]> {
    if (window.mizanAPI) return window.mizanAPI.getTransactions();
    return getLocalStore().transactions;
  },

  async addTransaction(tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>): Promise<Transaction> {
    if (window.mizanAPI) return window.mizanAPI.addTransaction(tx);
    const store = getLocalStore();
    const item: Transaction = {
      ...tx,
      id: ++store.nextId,
      user_id: 1,
      created_at: new Date().toISOString(),
    };
    store.transactions = [item, ...store.transactions];
    if (item.wallet_id) {
      const delta = item.type === 'income' ? item.amount : -item.amount;
      store.wallets = store.wallets.map((w) => (w.id === item.wallet_id ? { ...w, balance: w.balance + delta } : w));
    }
    saveLocalStore(store);

    // Offline / Family Shared Queue: queue transaction and auto-push if online
    try {
      const curRaw = sessionStorage.getItem('aurex_web_user');
      const curUser: AuthUser | null = curRaw ? JSON.parse(curRaw) : null;
      const q = JSON.parse(localStorage.getItem('aurex_offline_tx_queue') || '[]');
      const nextQ = Array.isArray(q) ? q : [];
      nextQ.push({
        sync_uid: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        user_id: 1,
        actorName: curUser && curUser.role !== 'super_admin' ? curUser.name : undefined,
        wallet_id: item.wallet_id,
        type: item.type,
        amount: item.amount,
        category: item.category,
        description: item.description,
        date: item.date,
        source: item.source,
      });
      localStorage.setItem('aurex_offline_tx_queue', JSON.stringify(nextQ));
      const savedKey = localStorage.getItem('aurex_mobile_sync_key') || '';
      if (savedKey) {
        this.flushOfflineQueue(resolveMobileServerUrl(), savedKey).catch(() => undefined);
      }
    } catch {
      // ignore
    }
    return item;
  },

  async deleteTransaction(id: number): Promise<void> {
    if (window.mizanAPI) {
      await window.mizanAPI.deleteTransaction(id);
      return;
    }
    const store = getLocalStore();
    store.transactions = store.transactions.filter((t) => t.id !== id);
    saveLocalStore(store);
    try {
      const delQ = JSON.parse(localStorage.getItem('aurex_offline_delete_queue') || '[]');
      const next = Array.isArray(delQ) ? delQ : [];
      next.push({ collection_key: 'transactions', record_id: String(id) });
      localStorage.setItem('aurex_offline_delete_queue', JSON.stringify(next));
    } catch {
      // ignore
    }
  },

  async getBudgets(month?: string): Promise<Budget[]> {
    if (window.mizanAPI) return window.mizanAPI.getBudgets(month);
    const all = getLocalStore().budgets;
    return month ? all.filter((b) => b.month === month) : all;
  },

  async upsertBudget(b: Omit<Budget, 'id' | 'user_id'>): Promise<Budget[]> {
    if (window.mizanAPI) return window.mizanAPI.upsertBudget(b);
    const store = getLocalStore();
    const idx = store.budgets.findIndex((x) => x.category === b.category && x.month === b.month);
    if (idx >= 0) store.budgets[idx] = { ...store.budgets[idx], ...b };
    else store.budgets.push({ ...b, id: ++store.nextId, user_id: 1 });
    saveLocalStore(store);
    return store.budgets.filter((x) => x.month === b.month);
  },

  async deleteBudget(id: number): Promise<void> {
    if (window.mizanAPI) {
      await window.mizanAPI.deleteBudget(id);
      return;
    }
    const store = getLocalStore();
    store.budgets = store.budgets.filter((b) => b.id !== id);
    saveLocalStore(store);
  },

  async getGoals(): Promise<SavingsGoal[]> {
    if (window.mizanAPI) return window.mizanAPI.getGoals();
    return getLocalStore().goals;
  },

  async addGoal(g: Omit<SavingsGoal, 'id' | 'user_id'>): Promise<SavingsGoal[]> {
    if (window.mizanAPI) return window.mizanAPI.addGoal(g);
    const store = getLocalStore();
    store.goals.push({ ...g, id: ++store.nextId, user_id: 1 });
    saveLocalStore(store);
    return store.goals;
  },

  async contributeGoal(id: number, amount: number, contributorName?: string): Promise<SavingsGoal[]> {
    if (window.mizanAPI) return window.mizanAPI.contributeGoal(id, amount, contributorName);
    const store = getLocalStore();
    const actor = contributorName?.trim() || store.settings.user_name || 'عضو العائلة';
    store.goals = store.goals.map((g) => {
      if (g.id !== id) return g;
      let list: Array<{ name: string; amount: number; date: string }> = [];
      try {
        list = JSON.parse(g.contributors_json || '[]');
      } catch {
        list = [];
      }
      list.push({ name: actor, amount, date: new Date().toISOString().slice(0, 10) });
      return { ...g, current_amount: g.current_amount + amount, contributors_json: JSON.stringify(list) };
    });
    saveLocalStore(store);
    return store.goals;
  },

  async deleteGoal(id: number): Promise<void> {
    if (window.mizanAPI) {
      await window.mizanAPI.deleteGoal(id);
      return;
    }
    const store = getLocalStore();
    store.goals = store.goals.filter((g) => g.id !== id);
    saveLocalStore(store);
  },

  async getInvestments(): Promise<Investment[]> {
    if (window.mizanAPI) return window.mizanAPI.getInvestments();
    return getLocalStore().investments;
  },

  async addInvestment(inv: Omit<Investment, 'id' | 'user_id' | 'updated_at'>): Promise<Investment[]> {
    if (window.mizanAPI) return window.mizanAPI.addInvestment(inv);
    const store = getLocalStore();
    store.investments.unshift({
      ...inv,
      id: ++store.nextId,
      user_id: 1,
      updated_at: new Date().toISOString(),
    });
    saveLocalStore(store);
    return store.investments;
  },

  async updateInvestmentPrice(id: number, price: number): Promise<Investment[]> {
    if (window.mizanAPI) return window.mizanAPI.updateInvestmentPrice(id, price);
    const store = getLocalStore();
    store.investments = store.investments.map((inv) =>
      inv.id === id ? { ...inv, current_price: price, updated_at: new Date().toISOString() } : inv
    );
    saveLocalStore(store);
    return store.investments;
  },

  async deleteInvestment(id: number): Promise<void> {
    if (window.mizanAPI) {
      await window.mizanAPI.deleteInvestment(id);
      return;
    }
    const store = getLocalStore();
    store.investments = store.investments.filter((i) => i.id !== id);
    saveLocalStore(store);
  },

  async getChatMessages(): Promise<ChatMessage[]> {
    if (window.mizanAPI) return window.mizanAPI.getChatMessages();
    return getLocalStore().chat;
  },

  async addChatMessage(role: 'user' | 'assistant', content: string): Promise<ChatMessage[]> {
    if (window.mizanAPI) return window.mizanAPI.addChatMessage(role, content);
    const store = getLocalStore();
    store.chat.push({ id: ++store.nextId, user_id: 1, role, content, created_at: new Date().toISOString() });
    saveLocalStore(store);
    return store.chat;
  },

  async clearChat(): Promise<ChatMessage[]> {
    if (window.mizanAPI) return window.mizanAPI.clearChat();
    const store = getLocalStore();
    store.chat = [{ id: ++store.nextId, user_id: 1, role: 'assistant', content: 'تم مسح المحادثة.', created_at: new Date().toISOString() }];
    saveLocalStore(store);
    return store.chat;
  },

  async getSettings(): Promise<UserSettings> {
    if (window.mizanAPI) {
      const raw = await window.mizanAPI.getSettings();
      return parseSettings(raw);
    }
    return { ...DEFAULT_SETTINGS, ...getLocalStore().settings };
  },

  async updateSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
    if (window.mizanAPI) {
      const raw = await window.mizanAPI.updateSettings(patch);
      return parseSettings(raw);
    }
    const store = getLocalStore();
    store.settings = { ...store.settings, ...patch };
    saveLocalStore(store);
    return store.settings;
  },

  async resetAllData(): Promise<void> {
    if (window.mizanAPI) {
      await window.mizanAPI.resetAllData();
      return;
    }
    const store = getLocalStore();
    store.transactions = [];
    store.budgets = [];
    store.goals = [];
    store.investments = [];
    store.obligations = [];
    store.wallets = store.wallets.map((w) => ({ ...w, balance: 0 }));
    saveLocalStore(store);
  },

  async getDbPath(): Promise<string> {
    if (window.mizanAPI) return window.mizanAPI.getDbPath();
    return 'متصفح محلي (LocalStorage)';
  },

  async selectFolder(title?: string): Promise<string | null> {
    if (window.mizanAPI) return window.mizanAPI.selectFolder(title);
    return null;
  },

  async performDualBackup(opts: {
    localDir: string;
    oneDriveDir: string;
    retentionDays?: number;
  }): Promise<{ ok: boolean; fileName?: string; localPath?: string; oneDrivePath?: string; snapshotPath?: string }> {
    if (window.mizanAPI) return window.mizanAPI.performDualBackup(opts);
    await this.exportDb();
    return { ok: true, fileName: `aurex-backup-${new Date().toISOString().slice(0, 10)}.json` };
  },

  async restoreBackupDb(): Promise<{ ok: boolean; path?: string; error?: string }> {
    if (window.mizanAPI) return window.mizanAPI.restoreBackupDb();
    return { ok: false, error: 'الاستعادة المباشرة لملف .db متاحة في نسخة الويندوز.' };
  },

  async getGameyat(): Promise<Gameya[]> {
    if (window.mizanAPI?.getGameyat) return window.mizanAPI.getGameyat();
    return getLocalStore().gameyat || [];
  },

  async addGameya(g: Omit<Gameya, 'id' | 'user_id' | 'payout_received' | 'created_at'>): Promise<Gameya[]> {
    if (window.mizanAPI?.addGameya) return window.mizanAPI.addGameya(g);
    const store = getLocalStore();
    const list = store.gameyat || [];
    list.unshift({ ...g, id: ++store.nextId, user_id: 1, payout_received: 0 });
    store.gameyat = list;
    saveLocalStore(store);
    return list;
  },

  async payGameyaMonth(id: number): Promise<Gameya[]> {
    if (window.mizanAPI?.payGameyaMonth) return window.mizanAPI.payGameyaMonth(id);
    const store = getLocalStore();
    const list = store.gameyat || [];
    const item = list.find((x) => x.id === id);
    if (item && item.paid_months < item.total_months) {
      item.paid_months += 1;
      saveLocalStore(store);
      await this.addTransaction({
        wallet_id: item.wallet_id,
        type: 'expense',
        amount: item.monthly_amount,
        category: 'installments',
        description: `قسط جمعية (${item.paid_months}/${item.total_months}): ${item.title}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    return getLocalStore().gameyat || [];
  },

  async receiveGameyaPayout(id: number, wid?: number): Promise<Gameya[]> {
    if (window.mizanAPI?.receiveGameyaPayout) return window.mizanAPI.receiveGameyaPayout(id, wid);
    const store = getLocalStore();
    const list = store.gameyat || [];
    const item = list.find((x) => x.id === id);
    if (item && !item.payout_received) {
      item.payout_received = 1;
      saveLocalStore(store);
      await this.addTransaction({
        wallet_id: wid || item.wallet_id,
        type: 'income',
        amount: item.monthly_amount * item.total_months,
        category: 'other_income',
        description: `قبض جمعية بالكامل: ${item.title}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    return getLocalStore().gameyat || [];
  },

  async deleteGameya(id: number): Promise<void> {
    if (window.mizanAPI?.deleteGameya) {
      await window.mizanAPI.deleteGameya(id);
      return;
    }
    const store = getLocalStore();
    store.gameyat = (store.gameyat || []).filter((x) => x.id !== id);
    saveLocalStore(store);
  },

  async getPersonalDebts(): Promise<PersonalDebt[]> {
    if (window.mizanAPI?.getPersonalDebts) return window.mizanAPI.getPersonalDebts();
    return getLocalStore().personal_debts || [];
  },

  async addPersonalDebt(
    d: Omit<PersonalDebt, 'id' | 'user_id' | 'paid_amount' | 'status' | 'created_at'> & { recordNowInWallet?: boolean }
  ): Promise<PersonalDebt[]> {
    if (window.mizanAPI?.addPersonalDebt) return window.mizanAPI.addPersonalDebt(d);
    const store = getLocalStore();
    const list = store.personal_debts || [];
    const { recordNowInWallet, ...rest } = d;
    list.unshift({ ...rest, id: ++store.nextId, user_id: 1, paid_amount: 0, status: 'open' });
    store.personal_debts = list;
    saveLocalStore(store);
    if (recordNowInWallet && d.total_amount > 0) {
      await this.addTransaction({
        wallet_id: d.wallet_id,
        type: d.direction === 'owed_to_me' ? 'expense' : 'income',
        amount: d.total_amount,
        category: d.direction === 'owed_to_me' ? 'other_expense' : 'other_income',
        description: d.direction === 'owed_to_me' ? `سلّفت: ${d.person_name}` : `استلفت من: ${d.person_name}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'manual',
      });
    }
    return getLocalStore().personal_debts || [];
  },

  async settlePersonalDebt(id: number, amount: number, wid?: number | null): Promise<PersonalDebt[]> {
    if (window.mizanAPI?.settlePersonalDebt) return window.mizanAPI.settlePersonalDebt(id, amount, wid);
    const store = getLocalStore();
    const list = store.personal_debts || [];
    const item = list.find((x) => x.id === id);
    if (item && amount > 0) {
      const pay = Math.min(amount, Math.max(0, item.total_amount - item.paid_amount));
      item.paid_amount += pay;
      if (item.paid_amount >= item.total_amount) item.status = 'settled';
      saveLocalStore(store);
      await this.addTransaction({
        wallet_id: wid ?? item.wallet_id,
        type: item.direction === 'owed_to_me' ? 'income' : 'expense',
        amount: pay,
        category: item.direction === 'owed_to_me' ? 'other_income' : 'installments',
        description:
          item.direction === 'owed_to_me'
            ? `استرداد سلفة من: ${item.person_name}`
            : `سداد سلفة إلى: ${item.person_name}`,
        date: new Date().toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    return getLocalStore().personal_debts || [];
  },

  async deletePersonalDebt(id: number): Promise<void> {
    if (window.mizanAPI?.deletePersonalDebt) {
      await window.mizanAPI.deletePersonalDebt(id);
      return;
    }
    const store = getLocalStore();
    store.personal_debts = (store.personal_debts || []).filter((x) => x.id !== id);
    saveLocalStore(store);
  },

  async getCreditCards(): Promise<CreditCardAccount[]> {
    if (window.mizanAPI?.getCreditCards) return window.mizanAPI.getCreditCards();
    return getLocalStore().credit_cards || [];
  },

  async addCreditCard(c: Omit<CreditCardAccount, 'id' | 'user_id' | 'created_at'>): Promise<CreditCardAccount[]> {
    if (window.mizanAPI?.addCreditCard) return window.mizanAPI.addCreditCard(c);
    const store = getLocalStore();
    const list = store.credit_cards || [];
    list.unshift({ ...c, id: ++store.nextId, user_id: 1 });
    store.credit_cards = list;
    saveLocalStore(store);
    return list;
  },

  async chargeCreditCard(id: number, amount: number, desc: string): Promise<CreditCardAccount[]> {
    if (window.mizanAPI?.chargeCreditCard) return window.mizanAPI.chargeCreditCard(id, amount, desc);
    const store = getLocalStore();
    store.credit_cards = (store.credit_cards || []).map((c) =>
      c.id === id ? { ...c, used_amount: c.used_amount + amount } : c
    );
    saveLocalStore(store);
    await this.addTransaction({
      wallet_id: null,
      type: 'expense',
      amount,
      category: 'shopping',
      description: desc || 'مشتريات بكارت ائتمان',
      date: new Date().toISOString().slice(0, 10),
      source: 'manual',
    });
    return getLocalStore().credit_cards || [];
  },

  async payCreditCard(id: number, amount: number, wid?: number | null): Promise<CreditCardAccount[]> {
    if (window.mizanAPI?.payCreditCard) return window.mizanAPI.payCreditCard(id, amount, wid);
    const store = getLocalStore();
    const card = (store.credit_cards || []).find((c) => c.id === id);
    if (card && amount > 0) {
      const pay = Math.min(amount, card.used_amount);
      card.used_amount = Math.max(0, card.used_amount - pay);
      const targetWallet = wid ?? card.wallet_id;
      if (targetWallet) {
        store.wallets = store.wallets.map((w) => (w.id === targetWallet ? { ...w, balance: w.balance - pay } : w));
      }
      saveLocalStore(store);
    }
    return store.credit_cards || [];
  },

  async deleteCreditCard(id: number): Promise<void> {
    if (window.mizanAPI?.deleteCreditCard) {
      await window.mizanAPI.deleteCreditCard(id);
      return;
    }
    const store = getLocalStore();
    store.credit_cards = (store.credit_cards || []).filter((c) => c.id !== id);
    store.credit_card_installments = (store.credit_card_installments || []).filter((i) => i.card_id !== id);
    saveLocalStore(store);
  },

  async getCardInstallments(): Promise<CreditCardInstallment[]> {
    if (window.mizanAPI?.getCardInstallments) return window.mizanAPI.getCardInstallments();
    return getLocalStore().credit_card_installments || [];
  },

  async addCardInstallment(inst: {
    card_id: number;
    title: string;
    monthly_amount: number;
    total_months: number;
    remaining_months?: number;
    source_wallet_id?: number | null;
    auto_on_payday?: boolean;
  }): Promise<CreditCardInstallment[]> {
    if (window.mizanAPI?.addCardInstallment) return window.mizanAPI.addCardInstallment(inst);
    const store = getLocalStore();
    const list = store.credit_card_installments || [];
    list.unshift({
      id: ++store.nextId,
      user_id: 1,
      card_id: inst.card_id,
      title: inst.title,
      monthly_amount: inst.monthly_amount,
      total_months: inst.total_months,
      remaining_months: inst.remaining_months ?? inst.total_months,
      source_wallet_id: inst.source_wallet_id ?? null,
      auto_on_payday: inst.auto_on_payday === false ? 0 : 1,
      last_paid_ym: '',
      status: 'active',
    });
    store.credit_card_installments = list;
    saveLocalStore(store);
    return list;
  },

  async payCardInstallmentNow(id: number): Promise<CreditCardInstallment[]> {
    if (window.mizanAPI?.payCardInstallmentNow) return window.mizanAPI.payCardInstallmentNow(id);
    const store = getLocalStore();
    const row = (store.credit_card_installments || []).find((i) => i.id === id);
    if (row && row.status === 'active' && row.remaining_months > 0) {
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const card = (store.credit_cards || []).find((c) => c.id === row.card_id);
      const srcWallet = row.source_wallet_id || card?.wallet_id || store.wallets[0]?.id || null;
      if (srcWallet) {
        store.wallets = store.wallets.map((w) =>
          w.id === srcWallet ? { ...w, balance: w.balance - row.monthly_amount } : w
        );
      }
      if (card) {
        card.used_amount = Math.max(0, card.used_amount - row.monthly_amount);
      }
      row.remaining_months = Math.max(0, row.remaining_months - 1);
      row.last_paid_ym = ym;
      if (row.remaining_months === 0) row.status = 'completed';
      saveLocalStore(store);
    }
    return getLocalStore().credit_card_installments || [];
  },

  async deleteCardInstallment(id: number): Promise<void> {
    if (window.mizanAPI?.deleteCardInstallment) {
      await window.mizanAPI.deleteCardInstallment(id);
      return;
    }
    const store = getLocalStore();
    store.credit_card_installments = (store.credit_card_installments || []).filter((i) => i.id !== id);
    saveLocalStore(store);
  },

  async getRecurringBills(): Promise<RecurringBill[]> {
    if (window.mizanAPI?.getRecurringBills) return window.mizanAPI.getRecurringBills();
    return getLocalStore().recurring_bills || [];
  },

  async addRecurringBill(
    b: Omit<RecurringBill, 'id' | 'user_id' | 'is_active' | 'last_paid_ym' | 'created_at'>
  ): Promise<RecurringBill[]> {
    if (window.mizanAPI?.addRecurringBill) return window.mizanAPI.addRecurringBill(b);
    const store = getLocalStore();
    const list = store.recurring_bills || [];
    list.push({ ...b, id: ++store.nextId, user_id: 1, is_active: 1, last_paid_ym: '' });
    store.recurring_bills = list;
    saveLocalStore(store);
    return list;
  },

  async toggleRecurringBill(id: number, isActive: boolean): Promise<RecurringBill[]> {
    if (window.mizanAPI?.toggleRecurringBill) return window.mizanAPI.toggleRecurringBill(id, isActive);
    const store = getLocalStore();
    store.recurring_bills = (store.recurring_bills || []).map((b) =>
      b.id === id ? { ...b, is_active: isActive ? 1 : 0 } : b
    );
    saveLocalStore(store);
    return store.recurring_bills;
  },

  async payRecurringBillNow(id: number): Promise<RecurringBill[]> {
    if (window.mizanAPI?.payRecurringBillNow) return window.mizanAPI.payRecurringBillNow(id);
    const store = getLocalStore();
    const bill = (store.recurring_bills || []).find((b) => b.id === id);
    if (bill) {
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      bill.last_paid_ym = ym;
      saveLocalStore(store);
      await this.addTransaction({
        wallet_id: bill.wallet_id,
        type: 'expense',
        amount: bill.amount,
        category: bill.category || 'bills',
        description: `سداد فاتورة/اشتراك متكرر: ${bill.title}`,
        date: now.toISOString().slice(0, 10),
        source: 'obligation',
      });
    }
    return getLocalStore().recurring_bills || [];
  },

  async deleteRecurringBill(id: number): Promise<void> {
    if (window.mizanAPI?.deleteRecurringBill) {
      await window.mizanAPI.deleteRecurringBill(id);
      return;
    }
    const store = getLocalStore();
    store.recurring_bills = (store.recurring_bills || []).filter((b) => b.id !== id);
    saveLocalStore(store);
  },

  async getVersionInfo(): Promise<{ version: string; platform: string; arch: string }> {
    if (window.mizanAPI) return window.mizanAPI.getVersionInfo();
    return { version: '3.0.1', platform: 'mobile', arch: 'arm64' };
  },

  async checkGithubUpdate(
    repoUrl = 'https://github.com/Ezzeldeenr/Aurex.git',
    currentVersion = '3.0.1'
  ): Promise<{
    success: boolean;
    hasUpdate: boolean;
    currentVersion: string;
    latestVersion: string;
    releaseName?: string;
    releaseNotes?: string;
    downloadUrl?: string;
    assetName?: string;
    assetSize?: number;
    publishedAt?: string;
    message?: string;
    error?: string;
  }> {
    if (window.mizanAPI?.checkGithubUpdate) {
      return window.mizanAPI.checkGithubUpdate(repoUrl);
    }
    // Mobile / Browser mode: check GitHub Releases API directly for .apk asset!
    const m = repoUrl.match(/github\.com[/:]([^/]+)\/([^/.]+)/i);
    const owner = m ? m[1] : 'Ezzeldeenr';
    const repo = m ? m[2].replace(/\.git$/i, '') : 'Aurex';
    const cmpSemver = (v1: string, v2: string) => {
      const p1 = (v1.match(/(\d+\.\d+(?:\.\d+)?)/)?.[1] || '').split('.').map(Number);
      const p2 = (v2.match(/(\d+\.\d+(?:\.\d+)?)/)?.[1] || '1.0.0').split('.').map(Number);
      for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
        if ((p1[i] || 0) > (p2[i] || 0)) return true;
        if ((p1[i] || 0) < (p2[i] || 0)) return false;
      }
      return false;
    };

    try {
      const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, {
        headers: { Accept: 'application/vnd.github.v3+json' },
      });
      if (res.ok) {
        const rel = await res.json();
        const tag = String(rel.tag_name || rel.name || '');
        const remoteVer = tag.match(/(\d+\.\d+(?:\.\d+)?)/)?.[1] || tag.replace(/^[vV]/, '');
        if (remoteVer && cmpSemver(remoteVer, currentVersion)) {
          const assets: Array<{ name: string; browser_download_url: string; size: number }> = Array.isArray(rel.assets)
            ? rel.assets
            : [];
          const apk = assets.find((a) => /\.apk$/i.test(a.name || '')) || assets[0];
          return {
            success: true,
            hasUpdate: true,
            currentVersion,
            latestVersion: remoteVer,
            releaseName: rel.name || `Aurex v${remoteVer}`,
            releaseNotes: rel.body || 'تحديث جديد متاح على مستودع GitHub',
            downloadUrl: apk?.browser_download_url || rel.html_url,
            assetName: apk?.name || `Aurex_v${remoteVer}.apk`,
            assetSize: apk?.size || 0,
            publishedAt: rel.published_at ? String(rel.published_at).slice(0, 10) : '',
          };
        }
      }
    } catch {
      // fallback to PC LAN/Tailscale OTA below
    }

    const ota = await this.checkOtaUpdate(currentVersion);
    if (ota.hasUpdate) {
      return {
        success: true,
        hasUpdate: true,
        currentVersion,
        latestVersion: ota.latestVersion,
        releaseNotes: ota.notes,
        downloadUrl: ota.downloadUrl,
      };
    }

    return {
      success: true,
      hasUpdate: false,
      currentVersion,
      latestVersion: currentVersion,
      message: 'أنت تستخدم أحدث إصدار مستقر حالياً (لا توجد إصدارات أحدث على GitHub).',
    };
  },

  async checkOtaUpdate(currentVersion = '3.0.1'): Promise<{
    hasUpdate: boolean;
    latestVersion: string;
    downloadUrl?: string;
    notes?: string;
  }> {
    const base = resolveMobileServerUrl().replace(/\/$/, '');
    try {
      const res = await fetch(`${base}/api/mobile/apk-version`);
      if (res.ok) {
        const data = await res.json();
        const latest = String(data.version || currentVersion);
        const isNewer = latest !== currentVersion && latest > currentVersion;
        return {
          hasUpdate: Boolean(data.available && isNewer),
          latestVersion: latest,
          downloadUrl: `${base}${data.downloadPath || '/api/mobile/apk-download'}`,
          notes: data.releaseNotes || '',
        };
      }
    } catch {
      // offline
    }
    return { hasUpdate: false, latestVersion: currentVersion };
  },

  async exportDb(): Promise<{ exported: boolean; path?: string }> {
    if (window.mizanAPI) return window.mizanAPI.exportDb();
    const data = localStorage.getItem(LS_KEY) || '{}';
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mizan-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return { exported: true, path: a.download };
  },

  async exportPdf(): Promise<{ exported: boolean; path?: string }> {
    if (window.mizanAPI) return window.mizanAPI.exportPdf();
    window.print();
    return { exported: true };
  },
};
