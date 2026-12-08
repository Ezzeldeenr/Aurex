import React, { useState } from 'react';
import { Crown, KeyRound, MessageCircle, CheckCircle2, Sparkles } from 'lucide-react';
import { buildWhatsAppProUrl, computeProExpiryIso, parseAurexProKey } from '../lib/license';

interface ProGateProps {
  featureTitle: string;
  featureDescription: string;
  userName?: string;
  currentExpiry?: string;
  onActivated: (patch: { plan: 'pro'; license_key: string; pro_expires_at: string }) => Promise<void>;
}

export const ProGate: React.FC<ProGateProps> = ({
  featureTitle,
  featureDescription,
  userName,
  currentExpiry,
  onActivated,
}) => {
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    const parsed = parseAurexProKey(code);
    if (!parsed.valid) {
      setErr('كود التفعيل غير صحيح — تواصل عبر واتساب (01016047775) للحصول على كود اشتراك شهري.');
      return;
    }
    setBusy(true);
    try {
      const expiresAt = computeProExpiryIso(parsed.months, parsed.perpetual, currentExpiry);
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

  return (
    <div className="max-w-xl mx-auto my-6 bg-gradient-to-b from-slate-900 to-slate-950 border border-amber-500/35 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5 text-center">
      <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mx-auto">
        <Crown className="w-8 h-8 text-amber-400" />
      </div>

      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 text-[11px] font-extrabold">
          <Sparkles className="w-3.5 h-3.5" />
          ميزة حصرية لباقة Aurex Pro
        </span>
        <h2 className="text-xl font-extrabold text-white">{featureTitle}</h2>
        <p className="text-xs text-slate-400 leading-relaxed">{featureDescription}</p>
      </div>

      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 text-right space-y-2 text-xs text-slate-300">
        <p className="font-extrabold text-amber-300 mb-1">ماذا تفتح باقة Aurex Pro الشهرية؟</p>
        {[
          'المساعد المالي الذكي AI وخطط توزيع المرتب',
          'قراءة الفواتير بالكاميرا (OCR) + رسائل البنوك وإنستا باي',
          'أسعار الذهب والدولار اللحظية + محفظة الاستثمار + الزكاة والرادار',
          'كروت المشتريات وتقسيطها التلقائي يوم المرتب + الاشتراكات',
          'التقارير المتقدمة وتصدير PDF و Excel + مزامنة Tailscale',
        ].map((item) => (
          <div key={item} className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{item}</span>
          </div>
        ))}
      </div>

      <form onSubmit={handleActivate} className="space-y-2.5 text-right">
        <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-amber-400" />
          <span>لديك كود تفعيل Pro؟ أدخله هنا:</span>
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

      <a
        href={buildWhatsAppProUrl(userName)}
        target="_blank"
        rel="noreferrer"
        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-600/20"
      >
        <MessageCircle className="w-4 h-4" />
        <span>اشترك شهرياً في Aurex Pro عبر واتساب (01016047775)</span>
      </a>

      <p className="text-[11px] text-slate-500">
        النسخة المجانية مفتوحة بالكامل مدى الحياة (المحافظ، المعاملات، الصوت، الميزانيات، الأقساط، والأوفلاين).
      </p>
    </div>
  );
};
