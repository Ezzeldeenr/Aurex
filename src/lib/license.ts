/**
 * Aurex Pro Monthly Subscription Key Engine (Freemium).
 * App itself is 100% FREE forever with no lock screen.
 * Activation keys unlock Aurex Pro features for a chosen duration (1M / 3M / 6M / 12M / Master Perpetual).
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

export function buildWhatsAppProUrl(userName?: string, hardwareId?: string): string {
  const text = `السلام عليكم، أرغب في الاشتراك الشهري وتفعيل باقة Aurex Pro.%0Aالاسم: ${encodeURIComponent(
    userName || 'مستخدم Aurex'
  )}${hardwareId ? `%0Aمعرف الجهاز: ${encodeURIComponent(hardwareId)}` : ''}`;
  return `https://wa.me/${OWNER_WHATSAPP_NUMBER}?text=${text}`;
}

export interface ParsedProKey {
  valid: boolean;
  months: number;
  perpetual: boolean;
  label: string;
}

export function parseAurexProKey(key: string): ParsedProKey {
  const trimmed = key.trim().toUpperCase();
  if (trimmed === 'ABDELAZIZ01016047775') {
    return { valid: true, months: 0, perpetual: true, label: 'تفعيل Pro دائم (Master)' };
  }
  // Duration-encoded keys: AUREX-1M-XXXX-YYYY, AUREX-3M-XXXX-YYYY, AUREX-6M-XXXX-YYYY, AUREX-12M-XXXX-YYYY, AUREX-PRO-XXXX-YYYY
  const match = trimmed.match(/^(?:AUREX|MIZAN)-(1M|3M|6M|12M|PRO)-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
  if (!match) {
    return { valid: false, months: 0, perpetual: false, label: '' };
  }
  const tier = match[1];
  const seed = tier === 'PRO' ? match[2] : `${tier}${match[2]}`;
  // Accept checksum over raw 4-char part OR tier+part for backward compatibility
  const ok = computeChecksum(match[2]) === match[3] || computeChecksum(seed) === match[3];
  if (!ok) {
    return { valid: false, months: 0, perpetual: false, label: '' };
  }
  const months = tier === '12M' ? 12 : tier === '6M' ? 6 : tier === '3M' ? 3 : 1;
  const label =
    months === 12
      ? 'اشتراك سنوي (12 شهراً)'
      : months === 6
      ? 'اشتراك 6 شهور'
      : months === 3
      ? 'اشتراك 3 شهور'
      : 'اشتراك شهري (30 يوماً)';
  return { valid: true, months, perpetual: false, label };
}

export function validateAurexLicenseKey(key: string): boolean {
  return parseAurexProKey(key).valid;
}

export function generateAurexLicenseKey(months: 1 | 3 | 6 | 12 = 1): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 4; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  const tier = `${months}M`;
  return `AUREX-${tier}-${part}-${computeChecksum(`${tier}${part}`)}`;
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
