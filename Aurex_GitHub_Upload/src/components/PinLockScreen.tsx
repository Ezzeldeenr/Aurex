import React, { useEffect, useState } from 'react';
import { Lock, Delete, Fingerprint, ShieldAlert } from 'lucide-react';
import { hasEnrolledBiometric, verifyBiometric } from '../lib/biometricAuth';

const PIN_LS_KEY = 'aurex_privacy_pin_v1';
const PIN_FAILS_KEY = 'aurex_pin_fails_v1';
const PIN_LOCK_UNTIL_KEY = 'aurex_pin_lock_until_v1';
const MAX_PIN_ATTEMPTS = 5;
const PIN_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes lockout after 5 wrong attempts

export function getStoredPrivacyPin(): string {
  try {
    return localStorage.getItem(PIN_LS_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredPrivacyPin(pin: string): void {
  try {
    if (!pin) {
      localStorage.removeItem(PIN_LS_KEY);
    } else {
      localStorage.setItem(PIN_LS_KEY, pin);
    }
  } catch {
    // ignore
  }
}

interface PinLockScreenProps {
  onUnlocked: () => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({ onUnlocked }) => {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [lockUntil, setLockUntil] = useState<number>(() => Number(localStorage.getItem(PIN_LOCK_UNTIL_KEY) || 0));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expected = getStoredPrivacyPin();
  const hasBio = Boolean(hasEnrolledBiometric());
  const isLockedOut = lockUntil > nowMs;
  const remainingSec = Math.max(0, Math.ceil((lockUntil - nowMs) / 1000));

  useEffect(() => {
    if (!isLockedOut) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [isLockedOut]);

  const handleDigit = (d: string) => {
    if (isLockedOut) return;
    setError('');
    const next = (digits + d).slice(0, 4);
    setDigits(next);
    if (next.length === 4) {
      if (next === expected) {
        localStorage.removeItem(PIN_FAILS_KEY);
        localStorage.removeItem(PIN_LOCK_UNTIL_KEY);
        onUnlocked();
      } else {
        const fails = Number(localStorage.getItem(PIN_FAILS_KEY) || 0) + 1;
        localStorage.setItem(PIN_FAILS_KEY, String(fails));
        if (fails >= MAX_PIN_ATTEMPTS) {
          const until = Date.now() + PIN_COOLDOWN_MS;
          localStorage.setItem(PIN_LOCK_UNTIL_KEY, String(until));
          localStorage.setItem(PIN_FAILS_KEY, '0');
          setLockUntil(until);
          setNowMs(Date.now());
          setError('تم قفل التطبيق لمدة 5 دقائق بعد 5 محاولات خاطئة للحماية!');
        } else {
          setError(`الرقم السري غير صحيح (متبقي ${MAX_PIN_ATTEMPTS - fails} محاولات)`);
        }
        setTimeout(() => setDigits(''), 350);
      }
    }
  };

  const handleBiometric = async () => {
    const ok = await verifyBiometric();
    if (ok) {
      onUnlocked();
    } else {
      setError('تعذر التحقق بالبصمة — أدخل الرقم السري');
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950 flex flex-col items-center justify-center p-6 select-none">
      <div className="w-full max-w-xs space-y-6 text-center">
        <div className="space-y-2">
          <img
            src="./aurex-logo.png"
            alt="Aurex"
            className="w-16 h-16 rounded-2xl mx-auto border border-amber-500/40 shadow-lg"
          />
          <h2 className="text-lg font-extrabold text-white flex items-center justify-center gap-1.5">
            <Lock className="w-4 h-4 text-amber-400" />
            <span>قفل خصوصية Aurex</span>
          </h2>
          <p className="text-xs text-slate-400">أدخل رمز الـ PIN المكون من 4 أرقام</p>
        </div>

        <div className="flex items-center justify-center gap-3.5" dir="ltr">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`w-4 h-4 rounded-full border-2 transition-all ${
                digits.length > i
                  ? 'bg-amber-400 border-amber-400 scale-110'
                  : 'border-slate-600 bg-transparent'
              }`}
            />
          ))}
        </div>

        {isLockedOut && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-bold text-rose-300 flex items-center justify-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              مقفول أمنياً — حاول بعد {Math.floor(remainingSec / 60)}:{String(remainingSec % 60).padStart(2, '0')}
            </span>
          </div>
        )}
        {error && !isLockedOut && <p className="text-xs font-bold text-rose-400">{error}</p>}

        <div className="grid grid-cols-3 gap-3" dir="ltr">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => handleDigit(n)}
              className="h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-xl font-extrabold text-white transition"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={!hasBio}
            onClick={handleBiometric}
            className="h-14 rounded-2xl bg-slate-900/60 hover:bg-slate-800 disabled:opacity-30 border border-slate-800 text-emerald-400 flex items-center justify-center transition"
            aria-label="البصمة"
          >
            <Fingerprint className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 border border-slate-800 text-xl font-extrabold text-white transition"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setDigits((d) => d.slice(0, -1))}
            className="h-14 rounded-2xl bg-slate-900/60 hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center transition"
            aria-label="مسح"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
