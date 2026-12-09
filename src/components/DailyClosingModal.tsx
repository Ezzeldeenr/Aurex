import React, { useEffect, useState } from 'react';
import { X, ArrowRight, FileDown, MessageCircle, Wallet, Receipt, Target, Copy, CheckCircle2 } from 'lucide-react';
import {
  buildDailyClosingWhatsAppText,
  DailyClosingData,
  saveRealDailyClosingPdf,
  shareDailyClosingPdfToWhatsApp,
} from '../lib/dailyClosingPdf';
import { formatMoney, getCategoryMeta } from '../types';

interface DailyClosingModalProps {
  data: DailyClosingData | null;
  userPhone?: string;
  onClose: () => void;
}

export const DailyClosingModal: React.FC<DailyClosingModalProps> = ({ data, userPhone, onClose }) => {
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setStatusMsg('');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  if (!data) return null;
  const c = data.currency;
  const walletMap = new Map(data.wallets.map((w) => [w.id, w.name]));

  const handleSendPdfWhatsApp = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await shareDailyClosingPdfToWhatsApp(data, userPhone);
      setStatusMsg(res.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSavePdf = async () => {
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await saveRealDailyClosingPdf(data);
      setStatusMsg(res.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] bg-slate-900 border border-amber-500/40 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Top Header with prominent Back/Close + Print PDF + WhatsApp */}
        <div className="shrink-0 bg-slate-950 border-b border-slate-800 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-extrabold flex items-center gap-1.5 transition"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع / إغلاق</span>
            </button>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-amber-400">
                تقرير تقفيل اليوم المالي — {data.date}
              </h2>
              <p className="text-[11px] text-slate-400">
                {data.userName} • وقت الإصدار: {data.generatedAt}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSavePdf}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition"
            >
              <FileDown className="w-4 h-4" />
              <span>حفظ ملف PDF</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSendPdfWhatsApp}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{busy ? 'جاري التجهيز...' : 'إرسال ملف PDF على واتساب'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(buildDailyClosingWhatsAppText(data));
                setStatusMsg('تم نسخ ملخص التقرير النصي ✓');
              }}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>نسخ</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="shrink-0 bg-emerald-500/15 border-b border-emerald-500/35 px-4 py-2.5 text-xs font-extrabold text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Scrollable Report Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* 4 Main Daily Closing KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
              <p className="text-[11px] text-slate-400">رصيد أول اليوم</p>
              <p className="text-base sm:text-lg font-extrabold text-white mt-1">
                {formatMoney(data.openingBalance, c)}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-emerald-500/30">
              <p className="text-[11px] text-emerald-300">إجمالي الوارد اليوم</p>
              <p className="text-base sm:text-lg font-extrabold text-emerald-400 mt-1">
                +{formatMoney(data.todayIncome, c)}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-950 border border-rose-500/30">
              <p className="text-[11px] text-rose-300">إجمالي المنصرف اليوم</p>
              <p className="text-base sm:text-lg font-extrabold text-rose-400 mt-1">
                -{formatMoney(data.todayExpense, c)}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/45">
              <p className="text-[11px] text-amber-300 font-bold">رصيد آخر اليوم</p>
              <p className="text-base sm:text-lg font-extrabold text-amber-400 mt-1">
                {formatMoney(data.closingBalance, c)}
              </p>
            </div>
          </div>

          {/* Wallets Breakdown */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-amber-400" />
              <span>أرصدة الحسابات والمحافظ وحركة اليوم</span>
            </h3>
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-900 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">المحفظة</th>
                    <th className="py-2.5 px-3">أول اليوم</th>
                    <th className="py-2.5 px-3">وارد</th>
                    <th className="py-2.5 px-3">منصرف</th>
                    <th className="py-2.5 px-3">آخر اليوم</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {data.wallets.map((w) => (
                    <tr key={w.id}>
                      <td className="py-2.5 px-3 font-bold text-white">{w.name}</td>
                      <td className="py-2.5 px-3 text-slate-300">{formatMoney(w.openingBalance, c)}</td>
                      <td className="py-2.5 px-3 text-emerald-400">+{formatMoney(w.todayIn, c)}</td>
                      <td className="py-2.5 px-3 text-rose-400">-{formatMoney(w.todayOut, c)}</td>
                      <td className="py-2.5 px-3 font-extrabold text-amber-300">
                        {formatMoney(w.closingBalance, c)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Today's Transactions */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-emerald-400" />
              <span>حركات اليوم ({data.todayTransactions.length} حركة)</span>
            </h3>
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-900 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">الوصف</th>
                    <th className="py-2.5 px-3">التصنيف</th>
                    <th className="py-2.5 px-3">المحفظة</th>
                    <th className="py-2.5 px-3">المبلغ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {data.todayTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500">
                        لا توجد حركات مالية مسجلة اليوم
                      </td>
                    </tr>
                  ) : (
                    data.todayTransactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 px-3 text-white font-semibold">
                          {t.description || getCategoryMeta(t.category).label}
                        </td>
                        <td className="py-2.5 px-3 text-slate-400">{getCategoryMeta(t.category).label}</td>
                        <td className="py-2.5 px-3 text-slate-400">
                          {t.wallet_id ? walletMap.get(t.wallet_id) || '—' : '—'}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-extrabold ${
                            t.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {t.type === 'income' ? '+' : '-'}
                          {formatMoney(t.amount, c)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Monthly Budgets / Caps */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold text-white flex items-center gap-1.5">
              <Target className="w-4 h-4 text-purple-400" />
              <span>الأسقف والميزانيات الشهرية</span>
            </h3>
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-900 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">البند</th>
                    <th className="py-2.5 px-3">السقف</th>
                    <th className="py-2.5 px-3">المصروف</th>
                    <th className="py-2.5 px-3">المتبقي</th>
                    <th className="py-2.5 px-3">النسبة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {data.budgetCaps.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-5 text-center text-slate-500">
                        لم يتم تحديد أسقف ميزانية شهرية بعد
                      </td>
                    </tr>
                  ) : (
                    data.budgetCaps.map((b) => (
                      <tr key={b.category}>
                        <td className="py-2.5 px-3 font-bold text-white">{b.label}</td>
                        <td className="py-2.5 px-3 text-slate-300">{formatMoney(b.limit, c)}</td>
                        <td className="py-2.5 px-3 text-slate-300">{formatMoney(b.spent, c)}</td>
                        <td
                          className={`py-2.5 px-3 font-bold ${
                            b.remaining < 0 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {formatMoney(b.remaining, c)}
                        </td>
                        <td
                          className={`py-2.5 px-3 font-extrabold ${
                            b.status === 'exceeded'
                              ? 'text-rose-400'
                              : b.status === 'warning'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }`}
                        >
                          {b.percent}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Bar with prominent WhatsApp PDF Send + Easy Exit */}
        <div className="shrink-0 bg-slate-950 border-t border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleSendPdfWhatsApp}
            className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-600/20"
          >
            <MessageCircle className="w-4 h-4" />
            <span>إرسال التقرير PDF على واتساب الآن</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold transition"
          >
            إغلاق والعودة للبرنامج
          </button>
        </div>
      </div>
    </div>
  );
};
