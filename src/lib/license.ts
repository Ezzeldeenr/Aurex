/**
 * Aurex Pro Monthly/Quarterly/Semi-Annual/Annual Subscription Key Engine (Freemium v2.8).
 * - App itself is 100% FREE forever with no lock screen.
 * - Device-bound Pro keys (locked to client's Device ID AX-XXXX).
 * - Used Keys Lock prevents re-entering the same key twice.
 * - 7-Day Free Trial (once per Device ID).
 */
function computeChecksum(part: string): string {
  const clean = part.toUpperCase();
  let hash = 7919;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i) * 17) % 1679616;
  }
  return hash.toString(36).toUpperCase().padStart(4, '0').slice(-4);
}

export const OWNER_WHATSAPP_NUMBER = '201016047775';
export const OWNER_PAYMENT_NUMBER = '01016047775';

const DEVICE_ID_STORAGE_KEY = 'aurex_device_id_v1';
const USED_KEYS_STORAGE_KEY = 'aurex_used_pro_keys_v1';
const TRIAL_USED_STORAGE_KEY = 'aurex_pro_trial_used_v1';

export type ProPlanTierId = '1M' | '3M' | '6M' | '12M';

export interface ProPlanOption {
  id: ProPlanTierId;
  months: 1 | 3 | 6 | 12;
  title: string;
  subtitle: string;
  monthlyPrice: number;
  totalPrice: number;
  originalPrice: number;
  discountPct: number;
  savings: number;
  badge?: string;
}

// Base monthly = 70 EGP, progressive 5% discount per higher tier (0% -> 5% -> 10% -> 15%)
export const PRO_PLANS: ProPlanOption[] = [
  {
    id: '1M',
    months: 1,
    title: 'باقة شهرية',
    subtitle: 'شهر واحد (30 يوماً)',
    monthlyPrice: 70,
    totalPrice: 70,
    originalPrice: 70,
    discountPct: 0,
    savings: 0,
  },
  {
    id: '3M',
    months: 3,
    title: 'ربع سنوية',
    subtitle: '3 شهور متتالية',
    monthlyPrice: 66.5,
    totalPrice: 200,
    originalPrice: 210,
    discountPct: 5,
    savings: 10,
    badge: 'وفر 5%',
  },
  {
    id: '6M',
    months: 6,
    title: 'نصف سنوية',
    subtitle: '6 شهور متتالية',
    monthlyPrice: 63,
    totalPrice: 378,
    originalPrice: 420,
    discountPct: 10,
    savings: 42,
    badge: 'وفر 10%',
  },
  {
    id: '12M',
    months: 12,
    title: 'باقة سنوية',
    subtitle: '12 شهراً كاملاً',
    monthlyPrice: 59.5,
    totalPrice: 714,
    originalPrice: 840,
    discountPct: 15,
    savings: 126,
    badge: 'وفر 15% • الأكثر توفيراً',
  },
];

export function normalizeDeviceId(raw: string): string {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!clean) return '';
  if (clean.startsWith('AX') && clean.length >= 6) {
    return `AX-${clean.slice(2, 6)}`;
  }
  return `AX-${clean.slice(0, 4)}`;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^AX-[A-Z0-9]{4}$/.test(existing)) {
      return existing;
    }
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    const id = `AX-${code}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, id);
    return id;
  } catch {
    return 'AX-0001';
  }
}

export function getUsedLicenseKeys(): string[] {
  try {
    const raw = localStorage.getItem(USED_KEYS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function markLicenseKeyUsed(key: string): void {
  try {
    const clean = key.trim().toUpperCase();
    if (!clean || clean === 'ABDELAZIZ01016047775') return;
    const existing = getUsedLicenseKeys();
    if (!existing.includes(clean)) {
      existing.push(clean);
      localStorage.setItem(USED_KEYS_STORAGE_KEY, JSON.stringify(existing.slice(-200)));
    }
  } catch {
    // ignore
  }
}

export function hasUsedProTrial(deviceId?: string): boolean {
  try {
    const id = normalizeDeviceId(deviceId || getOrCreateDeviceId());
    const stored = localStorage.getItem(TRIAL_USED_STORAGE_KEY) || '';
    if (!stored) return false;
    return stored === '1' || stored === computeChecksum(`TRIAL:${id}`);
  } catch {
    return false;
  }
}

export function markProTrialUsed(deviceId?: string): void {
  try {
    const id = normalizeDeviceId(deviceId || getOrCreateDeviceId());
    localStorage.setItem(TRIAL_USED_STORAGE_KEY, computeChecksum(`TRIAL:${id}`));
  } catch {
    // ignore
  }
}

export function computeTrialExpiryIso(): string {
  const d = new Date(Date.now() + 7 * 86400000);
  return d.toISOString().slice(0, 10);
}

export function buildWhatsAppProUrl(
  userName?: string,
  deviceIdOrOptions?:
    | string
    | {
        deviceId?: string;
        planId?: ProPlanTierId;
        phone?: string;
        isRenewal?: boolean;
      }
): string {
  const opts =
    typeof deviceIdOrOptions === 'string'
      ? { deviceId: deviceIdOrOptions }
      : deviceIdOrOptions || {};
  const devId = normalizeDeviceId(opts.deviceId || getOrCreateDeviceId());
  const plan = PRO_PLANS.find((p) => p.id === opts.planId) || PRO_PLANS[0];
  const actionText = opts.isRenewal
    ? 'أرغب في تجديد اشتراك باقة Aurex Pro'
    : 'أرغب في الاشتراك وتفعيل باقة Aurex Pro';

  const lines = [
    `السلام عليكم، ${actionText}.`,
    `الاسم: ${userName || 'مستخدم Aurex'}`,
    opts.phone ? `رقم التليفون: ${opts.phone}` : '',
    `الباقة المختارة: ${plan.title} (${plan.subtitle}) - ${plan.totalPrice} ج.م${
      plan.discountPct > 0 ? ` (خصم ${plan.discountPct}%)` : ''
    }`,
    `كود الجهاز: ${devId}`,
  ].filter(Boolean);

  return `https://wa.me/${OWNER_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export interface ParsedProKey {
  valid: boolean;
  months: number;
  perpetual: boolean;
  label: string;
  deviceBound?: boolean;
  alreadyUsed?: boolean;
  errorReason?: string;
}

export function parseAurexProKey(key: string, currentDeviceId?: string): ParsedProKey {
  const trimmed = key.trim().toUpperCase();
  if (!trimmed) {
    return { valid: false, months: 0, perpetual: false, label: '', errorReason: 'يرجى إدخال كود التفعيل.' };
  }
  if (trimmed === 'ABDELAZIZ01016047775') {
    return { valid: true, months: 0, perpetual: true, label: 'تفعيل Pro دائم (Master)', deviceBound: false };
  }

  // Used Keys Lock
  if (getUsedLicenseKeys().includes(trimmed)) {
    return {
      valid: false,
      months: 0,
      perpetual: false,
      label: '',
      alreadyUsed: true,
      errorReason: 'تم استخدام هذا الكود مسبقاً على هذا الجهاز — يرجى الحصول على كود تجديد جديد.',
    };
  }

  // Format: AUREX-(1M|3M|6M|12M|PRO)-XXXX-YYYY
  const match = trimmed.match(/^(?:AUREX|MIZAN)-(1M|3M|6M|12M|PRO)-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
  if (!match) {
    return {
      valid: false,
      months: 0,
      perpetual: false,
      label: '',
      errorReason: 'صيغة الكود غير صحيحة — تواصل عبر واتساب (01016047775) للحصول على كود جهازك.',
    };
  }

  const tier = match[1];
  const part = match[2];
  const chk = match[3];
  const devId = normalizeDeviceId(currentDeviceId || getOrCreateDeviceId());

  // 1) Device-bound checksum (strict per-device protection!)
  const devChecksum = computeChecksum(`DEV:${devId}:${tier}:${part}`);
  const isDeviceMatch = devChecksum === chk;

  // 2) Legacy unbound checksum (only for older keys starting with PRO or when no device bound)
  const isLegacyUnbound =
    tier === 'PRO' && (computeChecksum(part) === chk || computeChecksum(`${tier}${part}`) === chk);

  if (!isDeviceMatch && !isLegacyUnbound) {
    return {
      valid: false,
      months: 0,
      perpetual: false,
      label: '',
      errorReason: `هذا الكود غير صحيح أو مخصص لجهاز آخر غير جهازك (${devId}).`,
    };
  }

  const months = tier === '12M' ? 12 : tier === '6M' ? 6 : tier === '3M' ? 3 : 1;
  const label =
    months === 12
      ? 'اشتراك سنوي (12 شهراً)'
      : months === 6
      ? 'اشتراك نصف سنوي (6 شهور)'
      : months === 3
      ? 'اشتراك ربع سنوي (3 شهور)'
      : 'اشتراك شهري (30 يوماً)';
  return { valid: true, months, perpetual: false, label, deviceBound: isDeviceMatch };
}

export function validateAurexLicenseKey(key: string, currentDeviceId?: string): boolean {
  return parseAurexProKey(key, currentDeviceId).valid;
}

export function generateAurexLicenseKey(months: 1 | 3 | 6 | 12 = 1, targetDeviceId?: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 4; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  const tier = `${months}M`;
  const devId = normalizeDeviceId(targetDeviceId || '');
  if (!devId) {
    throw new Error('يرجى إدخال كود جهاز العميل (مثال: AX-7F3K)');
  }
  const chk = computeChecksum(`DEV:${devId}:${tier}:${part}`);
  return `AUREX-${tier}-${part}-${chk}`;
}

export function computeProExpiryIso(months: number, perpetual: boolean, existingExpiry?: string): string {
  if (perpetual) return 'perpetual';
  const now = Date.now();
  const baseMs =
    existingExpiry && existingExpiry !== 'perpetual'
      ? Math.max(now, new Date(`${existingExpiry}T23:59:59`).getTime())
      : now;
  const d = new Date(baseMs + Math.max(1, months) * 30 * 86400000);
  return d.toISOString().slice(0, 10);
}

export function getProStatus(
  plan: 'free' | 'pro',
  proExpiresAt?: string,
  userRole?: string
): { active: boolean; perpetual: boolean; daysLeft: number | null; expiresAt: string } {
  // Super Admin always has Pro unlocked
  if (userRole === 'super_admin' || userRole === 'admin') {
    return { active: true, perpetual: true, daysLeft: null, expiresAt: 'perpetual' };
  }
  if (plan !== 'pro') {
    return { active: false, perpetual: false, daysLeft: 0, expiresAt: '' };
  }
  if (!proExpiresAt || proExpiresAt === 'perpetual') {
    return { active: true, perpetual: true, daysLeft: null, expiresAt: 'perpetual' };
  }
  const endMs = new Date(`${proExpiresAt}T23:59:59`).getTime();
  if (isNaN(endMs)) {
    return { active: false, perpetual: false, daysLeft: 0, expiresAt: '' };
  }
  const diffDays = Math.ceil((endMs - Date.now()) / 86400000);
  if (diffDays <= 0) {
    return { active: false, perpetual: false, daysLeft: 0, expiresAt: proExpiresAt };
  }
  return { active: true, perpetual: false, daysLeft: diffDays, expiresAt: proExpiresAt };
}
