import React, { useState } from 'react';
import {
  Crown,
  KeyRound,
  MessageCircle,
  CheckCircle2,
  Sparkles,
  Copy,
  Gift,
  Smartphone,
  CreditCard,
} from 'lucide-react';
import {
  buildWhatsAppProUrl,
  computeProExpiryIso,
  computeTrialExpiryIso,
  getOrCreateDeviceId,
  hasUsedProTrial,
  markLicenseKeyUsed,
  markProTrialUsed,
  OWNER_PAYMENT_NUMBER,
  parseAurexProKey,
  PRO_PLANS,
  ProPlanTierId,
} from '../lib/license';

interface ProGateProps {
  featureTitle: string;
  featureDescription: string;
  userName?: string;
  userPhone?: string;
  currentExpiry?: string;
  onActivated: (patch: { plan: 'pro'; license_key: string; pro_expires_at: string }) => Promise<void>;
}

export const ProGate: React.FC<ProGateProps> = ({
  featureTitle,
  featureDescription,
  userName,
  userPhone,
  currentExpiry,
  onActivated,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<ProPlanTierId>('12M');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedLabel, setCopiedLabel] = useState('');

  const deviceId = getOrCreateDeviceId();
  const trialAlreadyUsed = hasUsedProTrial(deviceId);
  const activePlanObj = PRO_PLANS.find((p) => p.id === selectedPlan) || PRO_PLANS[0];

  const handleCopy = (val: string, label: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedLabel(label);
    setTimeout(() => setCopiedLabel(''), 2200);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    const parsed = parseAurexProKey(code, deviceId);
    if (!parsed.valid) {
      setErr(
        parsed.errorReason ||
          'كود التفعيل غير صحيح — تواصل عبر واتساب (01016047775) للحصول على كود جهازك.'
      );
      return;
    }
    setBusy(true);
    try {
      const expiresAt = computeProExpiryIso(parsed.months, parsed.perpetual, currentExpiry);
      markLicenseKeyUsed(code);
      await onActivated({
        plan: 'pro',
        license_key: code.trim().toUpperCase(),
        pro_expires_at: expiresAt,
      });
      setMsg(`تم تفعيل باقة Aurex Pro بنجاح (${parsed.label})! ✓`);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const handleStartTrial = async () => {
    if (trialAlreadyUsed) return;
    setBusy(true);
    setErr('');
    try {
      markProTrialUsed(deviceId);
      await onActivated({
        plan: 'pro',
        license_key: `TRIAL-7D-${deviceId}`,
        pro_expires_at: computeTrialExpiryIso(),
      });
      setMsg('تم تفعيل التجربة المجانية لـ Aurex Pro لمدة 7 أيام بنجاح! استمتع بكل المميزات 🎉');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto my-4 bg-gradient-to-b from-slate-900 to-slate-950 border border-amber-500/35 rounded-3xl p-5 sm:p-7 shadow-2xl space-y-5 text-center">
      <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mx-auto">
        <Crown className="w-7 h-7 text-amber-400" />
      </div>

      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-extrabold">
          <Sparkles className="w-3.5 h-3.5" />
          ميزة حصرية لباقة Aurex Pro
        </span>
        <h2 className="text-xl font-extrabold text-white">{featureTitle}</h2>
        <p className="text-xs text-slate-400 leading-relaxed">{featureDescription}</p>
      </div>

      {/* 7-Day Free Trial Banner (1 time per Device ID) */}
      {!trialAlreadyUsed && (
        <div className="p-4 rounded-2xl bg-gradient-to-l from-emerald-950/60 to-slate-900 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3 text-right">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-white">جرّب Aurex Pro مجاناً لمدة 7 أيام!</p>
              <p className="text-[11px] text-emerald-300">
                بدون دفع وبدون بيانات بطاقة — متاحة مرة واحدة لهذا الجهاز ({deviceId})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleStartTrial}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition shadow-lg shadow-emerald-500/20"
          >
            ابدأ التجربة المجانية الآن
          </button>
        </div>
      )}

      {/* 4 Progressive Discount Pricing Tiers */}
      <div className="space-y-2.5 text-right">
        <p className="text-xs font-extrabold text-amber-300">اختر باقة الاشتراك المناسبة (خصم تصاعدي 5% لكل باقة أعلى):</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {PRO_PLANS.map((plan) => {
            const isSelected = selectedPlan === plan.id;
            return (
              <button
                key={plan.id}
                type="button"
                onClick={() => setSelectedPlan(plan.id)}
                className={`relative p-3 rounded-2xl border text-right transition flex flex-col justify-between ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-400 shadow-lg shadow-amber-500/10'
                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                }`}
              >
                {plan.badge && (
                  <span className="inline-block self-start px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold mb-1.5">
                    {plan.badge}
                  </span>
                )}
                <div>
                  <p className="text-xs font-extrabold text-white">{plan.title}</p>
                  <p className="text-[10px] text-slate-400">{plan.subtitle}</p>
                </div>
                <div className="mt-2 pt-2 border-t border-slate-800/80">
                  <p className="text-base font-extrabold text-amber-400">{plan.totalPrice} ج.م</p>
                  <p className="text-[10px] text-slate-400">
                    {plan.monthlyPrice} ج/شهر
                    {plan.savings > 0 && (
                      <span className="text-emerald-400 font-bold"> • وفر {plan.savings} ج</span>
                    )}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pro Features List */}
      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 text-right space-y-2 text-xs text-slate-300">
        <p className="font-extrabold text-amber-300 mb-1">ماذا تفتح باقة Aurex Pro؟</p>
        {[
          'تقرير تقفيل اليوم المالي الاحترافي PDF + واتساب (رصيد أول/آخر اليوم، الحركات، الأسقف)',
          'المساعد المالي الذكي AI وخطط توزيع المرتب',
          'قراءة الفواتير بالكاميرا (OCR) + رسائل البنوك وإنستا باي',
          'أسعار الذهب والدولار اللحظية + محفظة الاستثمار + الزكاة والرادار',
          'كروت المشتريات وتقسيطها التلقائي يوم المرتب + التقارير المتقدمة ومزامنة Tailscale',
        ].map((item) => (
          <div key={item} className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{item}</span>
          </div>
        ))}
      </div>

      {/* Egyptian Payment Methods (InstaPay + Vodafone Cash) + Device ID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-right">
        <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold text-emerald-300 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5" />
              الدفع عبر إنستا باي / فودافون كاش
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 bg-slate-900 rounded-xl px-3 py-2 border border-slate-800">
            <code className="text-xs font-mono font-extrabold text-white" dir="ltr">
              {OWNER_PAYMENT_NUMBER}
            </code>
            <button
              type="button"
              onClick={() => handleCopy(OWNER_PAYMENT_NUMBER, 'تم نسخ رقم التحويل ✓')}
              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[10px] font-extrabold flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              نسخ الرقم
            </button>
          </div>
          <p className="text-[10px] text-slate-400">
            حوّل <strong>{activePlanObj.totalPrice} ج.م</strong> ثم اضغط زر واتساب وأرسل صورة التحويل.
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
          <span className="text-[11px] font-extrabold text-amber-300 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5" />
            كود جهازك الحصري (Device ID)
          </span>
          <div className="flex items-center justify-between gap-2 bg-slate-900 rounded-xl px-3 py-2 border border-slate-800">
            <code className="text-sm font-mono font-extrabold text-amber-300 tracking-wider" dir="ltr">
              {deviceId}
            </code>
            <button
              type="button"
              onClick={() => handleCopy(deviceId, 'تم نسخ كود الجهاز ✓')}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[10px] font-extrabold flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              نسخ الكود
            </button>
          </div>
          <p className="text-[10px] text-slate-400">
            يُرسل تلقائياً في رسالة الواتساب لإصدار كود تفعيل مخصص لجهازك فقط.
          </p>
        </div>
      </div>

      {copiedLabel && <p className="text-xs font-bold text-emerald-400">{copiedLabel}</p>}

      <a
        href={buildWhatsAppProUrl(userName, {
          deviceId,
          planId: selectedPlan,
          phone: userPhone,
        })}
        target="_blank"
        rel="noreferrer"
        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-600/20"
      >
        <MessageCircle className="w-4 h-4" />
        <span>
          اشترك في {activePlanObj.title} ({activePlanObj.totalPrice} ج.م) عبر واتساب
        </span>
      </a>

      {/* Device-Bound Masked Activation Code Form */}
      <form onSubmit={handleActivate} className="space-y-2.5 text-right pt-2 border-t border-slate-800">
        <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-amber-400" />
          <span>استلمت كود التفعيل الخاص بجهازك؟ أدخله هنا:</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            type="password"
            autoComplete="off"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="أدخل كود اشتراك Pro (مُخفى للأمان)..."
            dir="ltr"
            className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-xs text-white font-mono tracking-widest outline-none"
          />
          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold transition"
          >
            {busy ? 'جاري التفعيل...' : 'تفعيل Pro'}
          </button>
        </div>
        {err && <p className="text-xs font-bold text-rose-400">{err}</p>}
        {msg && <p className="text-xs font-bold text-emerald-400">{msg}</p>}
      </form>

      <p className="text-[11px] text-slate-500">
        النسخة المجانية مفتوحة بالكامل مدى الحياة (المحافظ، المعاملات، الصوت، الميزانيات، الأقساط، والأوفلاين).
      </p>
    </div>
  );
};
