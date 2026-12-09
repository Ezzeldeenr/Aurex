import React, { useEffect, useState } from 'react';
import {
  Database,
  Download,
  RotateCcw,
  Crown,
  Check,
  Bot,
  Save,
  Smartphone,
  KeyRound,
  MessageCircle,
  Fingerprint,
  Clock,
  FileDown,
  Copy,
  Gift,
  Camera,
  Globe,
  Sun,
  Moon,
  Trash2,
} from 'lucide-react';
import { compressAvatarFile, getUserAvatar, saveUserAvatar } from '../lib/avatarHelper';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../lib/theme';
import { AiProvider, AuthUser, UserSettings } from '../types';
import { dataService } from '../lib/dataService';
import {
  buildWhatsAppProUrl,
  computeProExpiryIso,
  computeTrialExpiryIso,
  getOrCreateDeviceId,
  getProStatus,
  hasUsedProTrial,
  markLicenseKeyUsed,
  markProTrialUsed,
  OWNER_PAYMENT_NUMBER,
  parseAurexProKey,
  PRO_PLANS,
  ProPlanTierId,
} from '../lib/license';
import { getStoredPrivacyPin, setStoredPrivacyPin } from './PinLockScreen';
import {
  clearBiometricEnrollment,
  enrollBiometric,
  hasEnrolledBiometric,
} from '../lib/biometricAuth';

interface SettingsViewProps {
  currentUser: AuthUser;
  settings: UserSettings;
  onUpdate: (patch: Partial<UserSettings>) => Promise<void>;
  onResetData: () => Promise<void>;
  onTriggerDailyClosing?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  settings,
  onUpdate,
  onResetData,
  onTriggerDailyClosing,
}) => {
  const [form, setForm] = useState<UserSettings>(settings);
  const [dbPath, setDbPath] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [licenseInput, setLicenseInput] = useState('');
  const [licenseStatus, setLicenseStatus] = useState('');
  const [selectedTier, setSelectedTier] = useState<ProPlanTierId>('12M');
  const [bioEnrolled, setBioEnrolled] = useState(() => Boolean(hasEnrolledBiometric()));
  const [bioMsg, setBioMsg] = useState('');
  const [pinEnabled, setPinEnabled] = useState(() => Boolean(getStoredPrivacyPin()));
  const [pinDraft, setPinDraft] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(() => getUserAvatar(currentUser.id) || currentUser.avatar_url || '');
  const { lang, toggleLang } = useI18n();
  const { isLight, toggleTheme } = useAppTheme();
  const deviceId = getOrCreateDeviceId();
  const trialUsed = hasUsedProTrial(deviceId);
  const activeTierObj = PRO_PLANS.find((p) => p.id === selectedTier) || PRO_PLANS[0];
  const proStatus = getProStatus(settings.plan, settings.pro_expires_at, currentUser.role);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    dataService.getDbPath().then(setDbPath);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdate(form);
    setSavedMsg('تم حفظ الإعدادات بنجاح!');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-extrabold text-white">الإعدادات ونظام الاشتراكات</h2>
        <p className="text-sm text-slate-400">
          تخصيص العملة، قاعدة البيانات المحلية، الذكاء الاصطناعي، وباقات الاشتراك (SaaS Ready)
        </p>
      </div>

      {/* General & AI Settings */}
      <form
        onSubmit={handleSave}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-base font-bold text-white">الملف الشخصي واللغة والمظهر</h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleLang}
              className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-extrabold text-amber-300 flex items-center gap-1.5 transition"
            >
              <Globe className="w-4 h-4" />
              <span>{lang === 'ar' ? 'التبديل للإنجليزية (English)' : 'التبديل للعربية (العربية)'}</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-extrabold text-slate-200 flex items-center gap-1.5 transition"
            >
              {isLight ? <Moon className="w-4 h-4 text-indigo-400" /> : <Sun className="w-4 h-4 text-amber-400" />}
              <span>{isLight ? 'الوضع الليلي الفاخر' : 'الوضع النهاري النظيف'}</span>
            </button>
          </div>
        </div>

        {/* User Profile Avatar Upload */}
        <div className="flex flex-wrap items-center gap-4 p-4 rounded-2xl bg-slate-950/70 border border-slate-800">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={form.user_name}
              className="w-16 h-16 rounded-2xl object-cover border-2 border-amber-500/60 shadow-lg"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-2xl font-extrabold text-amber-400">
              {(form.user_name || 'A').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="space-y-1.5">
            <p className="text-xs font-extrabold text-white">الصورة الشخصية للحساب</p>
            <p className="text-[11px] text-slate-400">تُضغط تلقائياً بحجم خفيف وتظهر في القائمة الجانبية والملف الشخصي.</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition">
                <Camera className="w-3.5 h-3.5" />
                <span>إرفاق / تغيير الصورة</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const compressed = await compressAvatarFile(file);
                      saveUserAvatar(currentUser.id, compressed);
                      setAvatarUrl(compressed);
                      setSavedMsg('تم حفظ الصورة الشخصية بنجاح ✓');
                      setTimeout(() => setSavedMsg(''), 2500);
                    } catch {
                      setSavedMsg('تعذر قراءة ملف الصورة.');
                    }
                  }}
                />
              </label>
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    saveUserAvatar(currentUser.id, '');
                    setAvatarUrl('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف</span>
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">الاسم</label>
            <input
              type="text"
              value={form.user_name}
              onChange={(e) => setForm({ ...form, user_name: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">رقم التليفون / الواتساب</label>
            <input
              type="tel"
              value={form.user_phone || currentUser.phone || ''}
              onChange={(e) => setForm({ ...form, user_phone: e.target.value })}
              placeholder="010xxxxxxxx"
              dir="ltr"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">العملة الافتراضية</label>
            <select
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            >
              <option value="ج.م">جنيه مصري (ج.م)</option>
              <option value="ر.س">ريال سعودي (ر.س)</option>
              <option value="د.إ">درهم إماراتي (د.إ)</option>
              <option value="$">دولار أمريكي ($)</option>
              <option value="€">يورو (€)</option>
            </select>
          </div>
        </div>

        {/* Daily Closing PDF + WhatsApp Schedule (Pro) */}
        <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-extrabold text-white">
                تقرير تقفيل اليوم الاحترافي (PDF + واتساب)
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-extrabold">
                Pro
              </span>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.daily_closing_enabled !== false}
                onChange={(e) => setForm({ ...form, daily_closing_enabled: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
              <span>تفعيل تذكير التقفيل اليومي</span>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-400">ساعة تقفيل اليوم:</label>
              <input
                type="time"
                value={form.daily_closing_time || '22:00'}
                onChange={(e) => setForm({ ...form, daily_closing_time: e.target.value })}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono outline-none"
              />
            </div>
            {onTriggerDailyClosing && proStatus.active && (
              <button
                type="button"
                onClick={onTriggerDailyClosing}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 transition"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>إصدار تقفيل اليوم PDF + واتساب الآن</span>
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                const bridge = (
                  window as unknown as {
                    AurexNativeWidget?: { showInstantNotification?: (id: number, t: string, b: string) => void };
                  }
                ).AurexNativeWidget;
                if (bridge?.showInstantNotification) {
                  bridge.showInstantNotification(
                    99901,
                    'إشعارات Aurex مفعّلة بنجاح',
                    'ستصلك تنبيهات أسعار الذهب والدولار والأقساط وتقفيل اليوم فوراً.'
                  );
                  setSavedMsg('تم إرسال إشعار تجريبي على الأندرويد بنجاح ✓');
                  return;
                }
                if ('Notification' in window) {
                  const perm = await Notification.requestPermission();
                  if (perm === 'granted') {
                    if ('serviceWorker' in navigator) {
                      const reg = await navigator.serviceWorker.ready.catch(() => null);
                      if (reg) {
                        reg.showNotification('إشعارات Aurex مفعّلة بنجاح', {
                          body: 'ستصلك تنبيهات أسعار الذهب والدولار والأقساط فور تغيرها.',
                          icon: './aurex-logo.png',
                        });
                      } else {
                        new Notification('إشعارات Aurex مفعّلة بنجاح', {
                          body: 'ستصلك تنبيهات أسعار الذهب والدولار والأقساط فور تغيرها.',
                        });
                      }
                    } else {
                      new Notification('إشعارات Aurex مفعّلة بنجاح', {
                        body: 'ستصلك تنبيهات أسعار الذهب والدولار والأقساط فور تغيرها.',
                      });
                    }
                    setSavedMsg('تم تفعيل الإشعارات وإرسال إشعار تجريبي ✓');
                  } else {
                    setSavedMsg('يرجى السماح بالإشعارات من إعدادات الجهاز (وعلى الآيفون ثبته على الشاشة الرئيسية أولاً).');
                  }
                } else {
                  setSavedMsg('المتصفح الحالي لا يدعم إشعارات الويب — على الآيفون أضفه للشاشة الرئيسية (Add to Home Screen).');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-extrabold transition"
            >
              تفعيل واختبار الإشعارات الفورية
            </button>
          </div>
        </div>

        <hr className="border-slate-800" />

        <div className="space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-400" />
            <span>محرك الذكاء الاصطناعي</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(
              [
                {
                  id: 'local',
                  title: 'محلي مدمج (مجاني 100%)',
                  desc: 'يعمل فوراً بدون إنترنت أو API أو أي تكلفة.',
                },
                {
                  id: 'ollama',
                  title: 'Ollama محلي (مجاني)',
                  desc: 'تشغيل موديل LLM كامل على جهازك مجاناً.',
                },
                {
                  id: 'gemini',
                  title: 'Gemini API (اختياري)',
                  desc: 'اربط مفتاح Gemini الخاص بك لو حبيت مستقبلاً.',
                },
              ] as Array<{ id: AiProvider; title: string; desc: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setForm({ ...form, ai_provider: opt.id })}
                className={`text-right p-4 rounded-xl border transition ${
                  form.ai_provider === opt.id
                    ? 'bg-emerald-500/10 border-emerald-500 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                <p className="font-bold text-sm">{opt.title}</p>
                <p className="text-xs text-slate-400 mt-1">{opt.desc}</p>
              </button>
            ))}
          </div>

          {form.ai_provider === 'ollama' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">رابط Ollama المحلي</label>
                <input
                  type="text"
                  value={form.ollama_url}
                  onChange={(e) => setForm({ ...form, ollama_url: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">اسم الموديل</label>
                <input
                  type="text"
                  value={form.ollama_model}
                  onChange={(e) => setForm({ ...form, ollama_model: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
            </div>
          )}

          {form.ai_provider === 'gemini' && (
            <div className="pt-2">
              <label className="block text-xs text-slate-400 mb-1.5">Gemini API Key</label>
              <input
                type="password"
                value={form.gemini_api_key}
                onChange={(e) => setForm({ ...form, gemini_api_key: e.target.value })}
                placeholder="AIza..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-emerald-400 font-bold">{savedMsg}</span>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center gap-2 transition"
          >
            <Save className="w-4 h-4" />
            <span>حفظ الإعدادات</span>
          </button>
        </div>
      </form>

      {/* Freemium Monthly Pro Subscription Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-400" />
            <span>باقة Aurex Pro الشهرية</span>
          </h3>
          <span
            className={`px-3 py-1 rounded-full text-xs font-extrabold ${
              proStatus.active
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
            }`}
          >
            {proStatus.active
              ? proStatus.perpetual
                ? 'Aurex Pro مفعّل (دائم) ✓'
                : `Aurex Pro مفعّل • متبقي ${proStatus.daysLeft} يوم (حتى ${proStatus.expiresAt})`
              : 'النسخة المجانية (مفتوحة مدى الحياة)'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            className={`p-5 rounded-2xl border ${
              !proStatus.active
                ? 'border-emerald-500 bg-emerald-500/5'
                : 'border-slate-800 bg-slate-950/60'
            }`}
          >
            <div className="flex justify-between items-center mb-3">
              <span className="font-extrabold text-white">النسخة المجانية (Free)</span>
              <span className="text-sm font-bold text-emerald-400">مجاناً مدى الحياة</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-300">
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> لوحة التحكم + المحافظ والتحويلات</li>
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> تسجيل المعاملات اليدوي والصوتي الفوري</li>
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> الميزانية والأهداف والأقساط + الأوفلاين</li>
            </ul>
          </div>

          <div
            className={`p-5 rounded-2xl border ${
              proStatus.active
                ? 'border-amber-400 bg-amber-500/5'
                : 'border-slate-800 bg-slate-950/60'
            }`}
          >
            <div className="flex justify-between items-center mb-3">
              <span className="font-extrabold text-white">النسخة الاحترافية (Aurex Pro)</span>
              <span className="text-sm font-bold text-amber-400">اشتراك شهري</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-300 mb-4">
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-amber-400" /> تقرير تقفيل اليوم PDF + واتساب (الأرصدة والأسقف)</li>
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-amber-400" /> المساعد الذكي AI + قراءة الفواتير OCR و SMS</li>
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-amber-400" /> أسعار الذهب والدولار + الاستثمار + الزكاة والرادار</li>
              <li className="flex items-center gap-2"><Check className="w-4 h-4 text-amber-400" /> كروت المشتريات والتقسيط + تقارير PDF + Tailscale</li>
            </ul>

            <div className="grid grid-cols-2 gap-2 mb-3">
              {PRO_PLANS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedTier(p.id)}
                  className={`p-2 rounded-xl border text-right transition ${
                    selectedTier === p.id
                      ? 'bg-amber-500/15 border-amber-400'
                      : 'bg-slate-900 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-extrabold text-white">{p.title}</span>
                    {p.discountPct > 0 && (
                      <span className="text-[9px] font-extrabold text-emerald-300">-{p.discountPct}%</span>
                    )}
                  </div>
                  <p className="text-xs font-extrabold text-amber-400 mt-0.5">{p.totalPrice} ج.م</p>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800 mb-3 text-[11px]">
              <span className="text-slate-300">
                فودافون كاش / إنستا باي: <strong className="font-mono text-white" dir="ltr">{OWNER_PAYMENT_NUMBER}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(OWNER_PAYMENT_NUMBER);
                  setLicenseStatus('تم نسخ رقم التحويل (01016047775) ✓');
                }}
                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> نسخ
              </button>
            </div>

            <a
              href={buildWhatsAppProUrl(settings.user_name, {
                deviceId,
                planId: selectedTier,
                phone: form.user_phone || currentUser.phone,
                isRenewal: proStatus.active,
              })}
              target="_blank"
              rel="noreferrer"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-600/20"
            >
              <MessageCircle className="w-4 h-4" />
              <span>
                {proStatus.active ? 'تجديد' : 'اشترك في'} {activeTierObj.title} ({activeTierObj.totalPrice} ج.م) عبر واتساب
              </span>
            </a>

            {!proStatus.active && !trialUsed && (
              <button
                type="button"
                onClick={async () => {
                  markProTrialUsed(deviceId);
                  await onUpdate({
                    plan: 'pro',
                    license_key: `TRIAL-7D-${deviceId}`,
                    pro_expires_at: computeTrialExpiryIso(),
                  });
                  setLicenseStatus('تم تفعيل التجربة المجانية 7 أيام بنجاح! 🎉');
                }}
                className="w-full mt-2 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                <Gift className="w-3.5 h-3.5" />
                <span>جرّب Aurex Pro مجاناً لمدة 7 أيام</span>
              </button>
            )}
          </div>
        </div>

        {/* Masked Device-Bound Pro Subscription Activation Code Input */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-400" />
              <span>تفعيل أو تجديد كود اشتراك Aurex Pro</span>
            </p>
            <div className="flex items-center gap-1.5 text-[11px] bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1">
              <span className="text-slate-400">كود جهازك:</span>
              <code className="font-mono font-extrabold text-amber-300" dir="ltr">{deviceId}</code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(deviceId);
                  setLicenseStatus(`تم نسخ كود الجهاز (${deviceId}) ✓`);
                }}
                className="text-slate-400 hover:text-white"
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              autoComplete="off"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              placeholder="أدخل كود اشتراك Pro الخاص بجهازك (مُخفى للأمان)..."
              dir="ltr"
              className="flex-1 min-w-[220px] bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white font-mono tracking-widest outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                const parsed = parseAurexProKey(licenseInput, deviceId);
                if (parsed.valid) {
                  const expiresAt = computeProExpiryIso(parsed.months, parsed.perpetual, settings.pro_expires_at);
                  markLicenseKeyUsed(licenseInput);
                  await onUpdate({
                    plan: 'pro',
                    license_key: licenseInput.trim().toUpperCase(),
                    pro_expires_at: expiresAt,
                  });
                  setLicenseStatus(`تم تفعيل باقة Aurex Pro بنجاح (${parsed.label})! ✓`);
                  setLicenseInput('');
                } else {
                  setLicenseStatus(
                    parsed.errorReason ||
                      'كود الاشتراك غير صحيح — تواصل عبر واتساب (01016047775) للحصول على كود جهازك.'
                  );
                }
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
            >
              تفعيل الاشتراك
            </button>
          </div>
          {licenseStatus && <p className="text-xs font-bold text-amber-300">{licenseStatus}</p>}
        </div>
      </div>

      {/* 4-Digit Quick Privacy PIN Lock */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-amber-400" />
              <span>قفل الخصوصية السريع (رقم سري PIN من 4 أرقام)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              يقفل التطبيق برقم سري سريع عند الفتح عشان محدش يشوف أرصدتك لو مسك تليفونك.
            </p>
          </div>
          {pinEnabled && (
            <button
              type="button"
              onClick={() => {
                setStoredPrivacyPin('');
                setPinEnabled(false);
                setPinMsg('تم إلغاء قفل الـ PIN.');
              }}
              className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold"
            >
              إلغاء القفل
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={pinDraft}
            onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder={pinEnabled ? 'أدخل 4 أرقام جديدة لتغيير الـ PIN' : 'أدخل 4 أرقام لتفعيل قفل الـ PIN'}
            dir="ltr"
            className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white font-mono tracking-[0.4em] text-center outline-none"
          />
          <button
            type="button"
            disabled={pinDraft.length !== 4}
            onClick={() => {
              setStoredPrivacyPin(pinDraft);
              setPinEnabled(true);
              setPinDraft('');
              setPinMsg('تم تفعيل قفل الـ PIN بنجاح! ✓');
            }}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold"
          >
            {pinEnabled ? 'تحديث الـ PIN' : 'تفعيل الـ PIN'}
          </button>
        </div>
        {pinMsg && <p className="text-xs font-bold text-emerald-400">{pinMsg}</p>}
      </div>

      {/* Biometric Fingerprint / Face ID Quick Unlock */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Fingerprint className="w-5 h-5 text-emerald-400" />
              <span>قفل ودخول سريع بالبصمة أو التعرف على الوجه (Biometric)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              فعّل البصمة أو Face ID على الموبايل / Windows Hello للدخول المباشر لحسابك بدون كتابة كلمة المرور في كل مرة.
            </p>
          </div>
          {bioEnrolled ? (
            <button
              type="button"
              onClick={() => {
                clearBiometricEnrollment();
                setBioEnrolled(false);
                setBioMsg('تم إلغاء البصمة من هذا الجهاز.');
              }}
              className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-extrabold"
            >
              إلغاء البصمة المفعّلة
            </button>
          ) : (
            <button
              type="button"
              onClick={async () => {
                setBioMsg('');
                const res = await enrollBiometric(currentUser);
                if (res.ok) {
                  setBioEnrolled(true);
                  setBioMsg('تم تفعيل الدخول بالبصمة / الوجه على هذا الجهاز بنجاح! ✓');
                } else {
                  setBioMsg(res.error || 'تعذر تفعيل البصمة.');
                }
              }}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
            >
              <Fingerprint className="w-4 h-4" />
              <span>تفعيل البصمة الآن</span>
            </button>
          )}
        </div>
        {bioMsg && <p className="text-xs font-bold text-amber-300">{bioMsg}</p>}
      </div>

      {/* Database & Mobile Readiness */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Database className="w-5 h-5 text-emerald-400" />
          <span>قاعدة البيانات المحلية (SQLite) والنسخ الاحتياطي</span>
        </h3>
        <p className="text-xs text-slate-400 bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono break-all">
          مسار قاعدة البيانات: {dbPath}
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={async () => {
              const res = await dataService.exportDb();
              if (res.exported) {
                setSavedMsg('تم حفظ النسخة الاحتياطية بنجاح!');
                setTimeout(() => setSavedMsg(''), 3000);
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-2 transition"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>تحميل نسخة احتياطية (.db)</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (window.confirm('هل أنت متأكد من تصفير جميع البيانات التجريبية والبدء من الصفر؟')) {
                await onResetData();
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-2 transition"
          >
            <RotateCcw className="w-4 h-4" />
            <span>تصفير البيانات والبدء من الصفر</span>
          </button>
        </div>

        <div className="mt-3 p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-200 flex items-center gap-2.5">
          <Smartphone className="w-5 h-5 text-blue-400 shrink-0" />
          <span>
            <strong>جاهز للموبايل (APK / iOS):</strong> الواجهة مبنية بـ React + Vite وتعمل عبر طبقة بيانات منفصلة، مما يسمح بتغليفها مباشرة بـ Capacitor لتصدير نسخة Android APK و iOS بدون إعادة كتابة الكود.
          </span>
        </div>
      </div>
    </div>
  );
};
