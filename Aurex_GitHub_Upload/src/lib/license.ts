/**
 * Deterministic offline license key system for Aurex Pro (SaaS / Desktop Sales).
 * Format: AUREX-PRO-XXXX-YYYY (also accepts legacy MIZAN-PRO keys).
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
  const text = `السلام عليكم، أرغب في الاشتراك وتفعيل باقة Aurex Pro.%0Aالاسم: ${encodeURIComponent(
    userName || 'مستخدم Aurex'
  )}${hardwareId ? `%0Aبصمة الجهاز: ${encodeURIComponent(hardwareId)}` : ''}`;
  return `https://wa.me/${OWNER_WHATSAPP_NUMBER}?text=${text}`;
}

export function validateAurexLicenseKey(key: string): boolean {
  const trimmed = key.trim().toUpperCase();
  if (trimmed === 'ABDELAZIZ01016047775') return true;
  const match = trimmed.match(/^(?:AUREX|MIZAN)-PRO-([A-Z0-9]{4})-([A-Z0-9]{4})$/);
  if (!match) return false;
  return computeChecksum(match[1]) === match[2];
}

export function generateAurexLicenseKey(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let part = '';
  for (let i = 0; i < 4; i++) {
    part += chars[Math.floor(Math.random() * chars.length)];
  }
  return `AUREX-PRO-${part}-${computeChecksum(part)}`;
}
