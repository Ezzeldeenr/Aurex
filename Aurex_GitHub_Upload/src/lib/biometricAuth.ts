import { AuthUser } from '../types';

const BIO_CRED_KEY = 'aurex_biometric_cred_v1';

interface SavedBioCredential {
  rawIdB64: string;
  user: AuthUser;
  loginIdentifier: string;
  enrolledAt: string;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function isBiometricSupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export function hasEnrolledBiometric(): SavedBioCredential | null {
  try {
    const raw = localStorage.getItem(BIO_CRED_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearBiometricEnrollment(): void {
  localStorage.removeItem(BIO_CRED_KEY);
}

export async function enrollBiometric(user: AuthUser): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!(await isBiometricSupported())) {
      return { ok: false, error: 'جهازك الحالي أو المتصفح لا يدعم البصمة / التعرف على الوجه (WebAuthn).' };
    }
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = new TextEncoder().encode(String(user.id || 1));

    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'Aurex Wealth & Finance' },
        user: {
          id: userId,
          name: user.username || user.email || String(user.id),
          displayName: user.name,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!cred) return { ok: false, error: 'تم إلغاء تسجيل البصمة.' };

    const saved: SavedBioCredential = {
      rawIdB64: toBase64(cred.rawId),
      user,
      loginIdentifier: user.username || user.email || '1',
      enrolledAt: new Date().toISOString(),
    };
    localStorage.setItem(BIO_CRED_KEY, JSON.stringify(saved));
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'تعذر تسجيل البصمة. تأكد من فتح البرنامج عبر HTTPS أو تطبيق الأندرويد.',
    };
  }
}

export async function verifyBiometric(): Promise<{ ok: boolean; user?: AuthUser; error?: string }> {
  const saved = hasEnrolledBiometric();
  if (!saved) return { ok: false, error: 'لم يتم تفعيل البصمة بعد. سجل الدخول أولاً وفعلها من الإعدادات.' };
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const rawIdBytes = fromBase64(saved.rawIdB64);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ id: rawIdBytes.buffer as ArrayBuffer, type: 'public-key' }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (!assertion) return { ok: false, error: 'تم إلغاء التحقق بالبصمة.' };
    sessionStorage.setItem('aurex_web_user', JSON.stringify(saved.user));
    return { ok: true, user: saved.user };
  } catch {
    return { ok: false, error: 'فشل التحقق من البصمة أو بصمة الوجه.' };
  }
}
