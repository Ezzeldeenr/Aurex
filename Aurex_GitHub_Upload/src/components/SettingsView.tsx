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
} from 'lucide-react';
import { AiProvider, AuthUser, UserSettings } from '../types';
import { dataService } from '../lib/dataService';
import {
  buildWhatsAppProUrl,
  validateAurexLicenseKey,
} from '../lib/license';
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
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentUser,
  settings,
  onUpdate,
  onResetData,
}) => {
  const [form, setForm] = useState<UserSettings>(settings);
  const [dbPath, setDbPath] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [licenseInput, setLicenseInput] = useState(settings.license_key || '');
  const [licenseStatus, setLicenseStatus] = useState('');
  const [bioEnrolled, setBioEnrolled] = useState(() => Boolean(hasEnrolledBiometric()));
  const [bioMsg, setBioMsg] = useState('');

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
        <h3 className="text-base font-bold text-white">الملف الشخصي والعملة</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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

      {/* SaaS Subscription Architecture Preview */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Crown className="w-5 h-5 text-amber-400" />
            <span>نظام الباقات والاشتراكات (جاهز للبيع SaaS)</span>
          </h3>
          <span className="text-xs text-slate-400">يمكنك التبديل للمعاينة والتجربة</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div
            className={`p-5 rounded-2xl border ${
              settings.plan === 'free'
                ? 'border-emerald-500 bg-emerald-500/5'
                : 'border-slate-800 bg-slate-950/60'
            }`}
          >
            <div className="flex justify-between items-center mb-3">
              <span className="font-extrabold text-white">الباقة المجانية (Personal)</span>
              <span className="text-sm font-bold text-emerald-400">0 ج.م / شهرياً</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-300 mb-4">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400" />
                قاعدة بيانات SQLite محلية كاملة
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400" />
                إدخال بالكلام الطبيعي + قارئ فواتير OCR
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400" />
                المساعد الذكي المحلي + الميزانية والأهداف
              </li>
            </ul>
            <button
              type="button"
              onClick={() => onUpdate({ plan: 'free' })}
              className={`w-full py-2 rounded-xl text-xs font-bold ${
                settings.plan === 'free'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {settings.plan === 'free' ? 'الباقة الحالية' : 'التحويل للمجانية'}
            </button>
          </div>

          <div
            className={`p-5 rounded-2xl border ${
              settings.plan === 'pro'
                ? 'border-amber-400 bg-amber-500/5'
                : 'border-slate-800 bg-slate-950/60'
            }`}
          >
            <div className="flex justify-between items-center mb-3">
              <span className="font-extrabold text-white">باقة المحترفين (Aurex Pro)</span>
              <span className="text-sm font-bold text-amber-400">99 ج.م / شهرياً</span>
            </div>
            <ul className="space-y-2 text-xs text-slate-300 mb-4">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-400" />
                كل مميزات الباقة المجانية + مزامنة سحابية (Cloud Sync)
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-400" />
                ربط الموبايل (Android APK + iOS) بنفس الحساب
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-400" />
                تقارير استثمار متقدمة وحسابات عائلية متعددة
              </li>
            </ul>
            <div className="space-y-2">
              <a
                href={buildWhatsAppProUrl(settings.user_name)}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-600/20"
              >
                <MessageCircle className="w-4 h-4" />
                <span>اشترك الآن في Aurex Pro عبر واتساب (01016047775)</span>
              </a>
              {settings.plan === 'pro' && (
                <p className="text-center text-[11px] font-bold text-amber-300">
                  باقة Aurex Pro مفعّلة على حسابك حالياً ✓
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Activation Code Input (No public generator!) */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
          <p className="text-xs font-bold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" />
            <span>تفعيل كود ترخيص Aurex Pro</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              autoComplete="off"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
              placeholder="أدخل كود التفعيل المعتمد (مُخفى للأمان)..."
              dir="ltr"
              className="flex-1 min-w-[220px] bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white font-mono tracking-widest outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                if (validateAurexLicenseKey(licenseInput)) {
                  await onUpdate({ plan: 'pro', license_key: licenseInput.trim().toUpperCase() });
                  setLicenseStatus('تم تفعيل باقة Aurex Pro بنجاح بكود ترخيص سليم! ✓');
                } else {
                  setLicenseStatus('كود الترخيص غير صحيح — تواصل عبر واتساب (01016047775) للحصول على كود معتمد.');
                }
              }}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
            >
              تفعيل الكود
            </button>
          </div>
          {licenseStatus && <p className="text-xs font-bold text-amber-300">{licenseStatus}</p>}
        </div>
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
