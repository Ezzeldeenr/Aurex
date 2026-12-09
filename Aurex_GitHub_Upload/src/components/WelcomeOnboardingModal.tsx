import React, { useState } from 'react';
import { Sparkles, ShieldCheck, Mic, Crown, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { hapticSuccess, hapticTap } from '../lib/haptics';

interface WelcomeOnboardingModalProps {
  isOpen: boolean;
  userName?: string;
  onFinish: () => void;
}

export const WelcomeOnboardingModal: React.FC<WelcomeOnboardingModalProps> = ({
  isOpen,
  userName,
  onFinish,
}) => {
  const { lang } = useI18n();
  const [step, setStep] = useState(0);

  if (!isOpen) return null;
  const isAr = lang === 'ar';

  const slides = [
    {
      icon: <Mic className="w-8 h-8 text-amber-400" />,
      badge: isAr ? 'تعرّف على Aurex' : 'Meet Aurex',
      title: isAr ? 'مساعدك المالي الذكي لإدارة ثروتك' : 'Your Smart Personal Finance & Wealth Assistant',
      desc: isAr
        ? 'سجّل مصاريفك ودخلك في ثانية بالصوت أو الكتابة، وتابع محافظك وأقساطك وميزانيتك الشهرية بذكاء ودقة.'
        : 'Record expenses and income in seconds by voice or text, and track wallets, installments, and monthly budgets effortlessly.',
      bullets: isAr
        ? [
            'تسجيل فوري بالصوت والكتابة بالعربي والإنجليزي',
            'حساب «المتاح للصرف اليوم» تلقائياً حتى يوم المرتب',
            'يعمل أوفلاين 100% على الويندوز والأندرويد والآيفون',
          ]
        : [
            'Instant voice & quick-chip expense logging',
            'Automatic Safe-to-Spend daily budget until payday',
            '100% offline-first across Windows, Android & iPhone',
          ],
    },
    {
      icon: <ShieldCheck className="w-8 h-8 text-emerald-400" />,
      badge: isAr ? 'قوة Pro وأمان البنوك' : 'Pro Power & Bank-Grade Security',
      title: isAr ? 'بياناتك مشفّرة بالكامل وتقاريرك جاهزة بضغطة زر' : 'Fully Encrypted Vault & Instant Pro Reports',
      desc: isAr
        ? 'حماية بنكية بتشفير AES-256-GCM لقاعدة البيانات والأرصدة، مع أسعار الذهب والدولار الحية وتقرير تقفيل اليوم PDF.'
        : 'Bank-grade AES-256-GCM database encryption, live Gold & FX prices, AI advisor, and real Daily Closing PDF reports.',
      bullets: isAr
        ? [
            'تشفير كامل لقاعدة البيانات ومنع لقطات الشاشة على الموبايل',
            'أسعار الذهب والدولار اللحظية + حاسبة الزكاة والاستثمار',
            'تقرير تقفيل اليوم PDF احترافي جاهز للإرسال على واتساب',
          ]
        : [
            'Full AES-256-GCM encryption + screenshot protection',
            'Live Gold & FX spot prices + Zakat & Investments',
            'Luxury Daily Closing PDF ready to share on WhatsApp',
          ],
    },
    {
      icon: <Crown className="w-9 h-9 text-amber-400" />,
      badge: isAr ? 'جاهز للانطلاق' : 'Ready to Begin',
      title: isAr
        ? `أهلاً بيك في عالم أوراكس${userName ? ` يا ${userName}` : ''} ✨`
        : `Welcome to the World of Aurex${userName ? `, ${userName}` : ''} ✨`,
      desc: isAr
        ? 'كل أدوات التحكم في فلوسك ومستقبلك المالي بقت بين إيديك — ابدأ الآن وسجّل أول رصيد أو مصروف في ثانية!'
        : 'Every tool to master your cashflow and grow your wealth is now in your hands — start your journey now!',
      bullets: [],
    },
  ];

  const current = slides[step];
  const isLast = step === slides.length - 1;

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-gradient-to-b from-slate-900 to-slate-950 border border-amber-500/40 rounded-3xl p-6 sm:p-8 shadow-2xl text-center space-y-5 relative overflow-hidden">
        {/* Subtle gold glow */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-64 bg-amber-500/15 blur-3xl rounded-full pointer-events-none" />

        <div className="relative space-y-3">
          <img
            src="./aurex-logo.png"
            alt="Aurex"
            className="w-16 h-16 rounded-2xl mx-auto shadow-xl shadow-amber-500/20 border border-amber-500/40"
          />
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-extrabold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{current.badge}</span>
          </div>
          <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mx-auto">
            {current.icon}
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-snug">{current.title}</h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{current.desc}</p>
        </div>

        {current.bullets.length > 0 && (
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 text-right space-y-2.5 text-xs text-slate-200">
            {current.bullets.map((b) => (
              <div key={b} className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{b}</span>
              </div>
            ))}
          </div>
        )}

        {/* Step Dots */}
        <div className="flex items-center justify-center gap-2 pt-1">
          {slides.map((_, idx) => (
            <span
              key={idx}
              className={`h-2 rounded-full transition-all ${
                idx === step ? 'w-7 bg-amber-400' : 'w-2 bg-slate-700'
              }`}
            />
          ))}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between gap-3 pt-1">
          {!isLast ? (
            <button
              type="button"
              onClick={() => {
                hapticTap();
                onFinish();
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition"
            >
              {isAr ? 'تخطي' : 'Skip'}
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={() => {
              if (isLast) {
                hapticSuccess();
                onFinish();
              } else {
                hapticTap();
                setStep((s) => s + 1);
              }
            }}
            className="flex-1 py-3 px-5 rounded-xl bg-gradient-to-l from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-amber-500/20"
          >
            <span>
              {isLast
                ? isAr
                  ? 'ابدأ رحلتك المالية الآن'
                  : 'Start Your Financial Journey'
                : isAr
                ? 'التالي'
                : 'Next'}
            </span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
