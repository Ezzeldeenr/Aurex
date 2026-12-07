import React, { useState } from 'react';
import { Sparkles, User, Banknote, Smartphone, CheckCircle2, ArrowLeft, X } from 'lucide-react';

interface FirstRunWizardModalProps {
  isOpen: boolean;
  defaultName: string;
  defaultSalary: number;
  defaultCurrency: string;
  onClose: () => void;
  onSaveSetup: (data: { user_name: string; currency: string; monthly_income_goal: number }) => Promise<void>;
}

export const FirstRunWizardModal: React.FC<FirstRunWizardModalProps> = ({
  isOpen,
  defaultName,
  defaultSalary,
  defaultCurrency,
  onClose,
  onSaveSetup,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState(defaultName);
  const [currency, setCurrency] = useState(defaultCurrency || 'ج.م');
  const [salary, setSalary] = useState(String(defaultSalary || 20000));

  if (!isOpen) return null;

  const handleFinish = async () => {
    await onSaveSetup({
      user_name: name.trim() || defaultName,
      currency,
      monthly_income_goal: parseFloat(salary) || 0,
    });
    localStorage.setItem('aurex_first_run_done', '1');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-slate-900 border border-amber-500/35 rounded-3xl overflow-hidden shadow-2xl">
        <div className="bg-gradient-to-l from-amber-600/25 via-slate-900 to-slate-900 p-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="./aurex-logo.png" alt="Aurex" className="w-11 h-11 rounded-2xl border border-amber-500/35" />
            <div>
              <h3 className="font-extrabold text-base text-white">معالج الإعداد الأول وتعليمات الدخول — Aurex</h3>
              <p className="text-xs text-amber-400">الخطوة {step} من 3 — تهيئة سريعة للبدء الفوري</p>
            </div>
          </div>
          <button
            onClick={() => {
              localStorage.setItem('aurex_first_run_done', '1');
              onClose();
            }}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-amber-400 text-sm font-bold">
                <User className="w-4 h-4" />
                <span>1. بياناتك الأساسية والعملة</span>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">الاسم المعروض</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">العملة الأساسية</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white outline-none"
                >
                  <option value="ج.م">جنيه مصري (ج.م)</option>
                  <option value="ر.س">ريال سعودي (ر.س)</option>
                  <option value="د.إ">درهم إماراتي (د.إ)</option>
                  <option value="$">دولار أمريكي ($)</option>
                </select>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-400 text-sm font-bold">
                <Banknote className="w-4 h-4" />
                <span>2. المرتب / الدخل الشهري الثابت</span>
              </div>
              <p className="text-xs text-slate-400">
                أدخل مرتبك الشهري الثابت عشان المساعد الذكي يبنيلك خطط الإنفاق والادخار تلقائياً، وتقدر تعدله في أي وقت من الداشبورد.
              </p>
              <input
                type="number"
                value={salary}
                onChange={(e) => setSalary(e.target.value)}
                placeholder="مثال: 20000"
                className="w-full bg-slate-950 border border-emerald-500/50 rounded-xl px-4 py-3 text-lg font-extrabold text-white outline-none"
              />
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <div className="flex items-center gap-2 text-amber-400 text-sm font-bold">
                <Smartphone className="w-4 h-4" />
                <span>3. تعليمات تسجيل الدخول والربط بالموبايل (Android & iPhone)</span>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <p>
                  <strong className="text-white">• تسجيل الدخول:</strong> يمكنك إنشاء مستخدمين من <strong>المستخدمون و RLS</strong> باسم مستخدم وكلمة مرور حتى لو رقم واحد أو حرف واحد + صورة شخصية.
                </p>
                <p>
                  <strong className="text-white">• ربط الأندرويد والآيفون (QR أو Passkey):</strong> امسح <strong>QR Code</strong> من شاشة الدخول أو تبويب <strong>الربط والمزامنة</strong> بكاميرا الموبايل، أو ثبت <code className="text-amber-300">Aurex_v2.6.0.apk</code> واكتب باسورد الربط فقط.
                </p>
                <p>
                  <strong className="text-white">• ربط الآيفون (Safari PWA):</strong> افتح رابط Tailscale Funnel في Safari ← <strong>Share ← Add to Home Screen</strong>.
                </p>
                <p>
                  <strong className="text-white">• النسخ الاحتياطي المزدوج:</strong> من تاب <strong>النسخ الاحتياطي والتحديثات</strong> لحفظ نسخة محلية + OneDrive مشفرة بـ AES-256-GCM.
                </p>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-800">
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Aurex v2.6.0
            </span>
            <div className="flex gap-2">
              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => setStep((step + 1) as 2 | 3)}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
                >
                  <span>التالي</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinish}
                  className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>ابدأ استخدام Aurex الآن</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
