import React, { useMemo, useState } from 'react';
import { FileDown, BarChart3, Award, CheckCircle2, Share2, FileSpreadsheet } from 'lucide-react';
import { exportTransactionsToExcel } from '../lib/excelExport';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Investment, Transaction, EXPENSE_CATEGORIES, formatMoney, getCategoryMeta } from '../types';
import { ConsumptionAnalytics } from '../lib/alertsEngine';
import { dataService } from '../lib/dataService';
import { saveRealDailyClosingPdf } from '../lib/dailyClosingPdf';

interface ReportsViewProps {
  transactions: Transaction[];
  wallets?: Array<{ id: number; name: string }>;
  investments: Investment[];
  analytics: ConsumptionAnalytics;
  currency: string;
  userName: string;
  onTriggerDailyClosing?: () => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  transactions,
  wallets = [],
  investments,
  analytics,
  currency,
  userName,
  onTriggerDailyClosing,
}) => {
  const [exportMsg, setExportMsg] = useState('');

  // Compare Any 2 Months Side-by-Side (Pro)
  const availableMonths = useMemo(() => {
    const set = new Set<string>([analytics.month]);
    for (const t of transactions) {
      if (t.date && t.date.length >= 7) set.add(t.date.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [transactions, analytics.month]);

  const [monthA, setMonthA] = useState(() => analytics.month);
  const [monthB, setMonthB] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  const compareData = useMemo(() => {
    const summarize = (ym: string) => {
      const mTx = transactions.filter((t) => t.date.startsWith(ym) && t.source !== 'transfer');
      const inc = mTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const exp = mTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      return { inc, exp, net: inc - exp, count: mTx.length };
    };
    const a = summarize(monthA);
    const b = summarize(monthB);
    return {
      a,
      b,
      diffInc: a.inc - b.inc,
      diffExp: a.exp - b.exp,
      diffNet: a.net - b.net,
    };
  }, [transactions, monthA, monthB]);

  // Focused Mini-Statement PDF (Single Wallet or Single Category)
  const [focusType, setFocusType] = useState<'category' | 'wallet'>('category');
  const [focusValue, setFocusValue] = useState<string>('food');

  const handleExportFocusedPdf = async () => {
    const filtered = transactions.filter((t) =>
      focusType === 'category'
        ? t.category === focusValue
        : String(t.wallet_id || '') === focusValue
    );
    const focusLabel =
      focusType === 'category'
        ? getCategoryMeta(focusValue).label
        : wallets.find((w) => String(w.id) === focusValue)?.name || 'محفظة';

    const inc = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const exp = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

    const res = await saveRealDailyClosingPdf({
      date: `${analytics.month}-${focusLabel}`,
      generatedAt: new Date().toLocaleString('ar-EG'),
      userName: `${userName} — كشف مخصص (${focusLabel})`,
      currency,
      openingBalance: 0,
      todayIncome: inc,
      todayExpense: exp,
      todayNet: inc - exp,
      closingBalance: inc - exp,
      todayTransactions: filtered.slice(0, 60),
      wallets: [],
      budgetCaps: [],
    });
    setExportMsg(res.message);
    setTimeout(() => setExportMsg(''), 3500);
  };

  // Build last 6 months comparison
  const monthlySeries = useMemo(() => {
    const now = new Date();
    const months: Array<{ ym: string; label: string; income: number; expense: number; savings: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('ar-EG', { month: 'short', year: '2-digit' });
      const mTx = transactions.filter((t) => t.date.startsWith(ym) && t.source !== 'transfer');
      const inc = mTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const exp = mTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      months.push({ ym, label, income: inc, expense: exp, savings: Math.max(0, inc - exp) });
    }
    return months;
  }, [transactions]);

  // Financial Health Score (0-100)
  const healthScore = useMemo(() => {
    let score = 50;
    if (analytics.savingsRate >= 25) score += 25;
    else if (analytics.savingsRate >= 15) score += 15;
    else if (analytics.savingsRate < 0) score -= 25;

    const overBudgets = analytics.categories.filter((c) => c.status === 'danger').length;
    score -= overBudgets * 10;

    if (investments.length > 0) score += 15;
    if (analytics.totalIncome > 0 && analytics.projectedMonthExpense <= analytics.totalIncome) score += 10;

    return Math.max(10, Math.min(100, Math.round(score)));
  }, [analytics, investments]);

  const handleExportPdf = async () => {
    const res = await dataService.exportPdf();
    if (res.exported) {
      setExportMsg('تم تصدير التقرير المالي بنجاح كملف PDF!');
      setTimeout(() => setExportMsg(''), 3500);
    }
  };

  const handleShareWhatsApp = () => {
    const topCats = analytics.categories
      .slice(0, 3)
      .map((c) => `• ${c.label}: ${formatMoney(c.spent, currency)}`)
      .join('\n');
    const summary = [
      `📊 *تقرير Aurex المالي الشهري — ${userName}*`,
      `📅 الشهر: ${analytics.month}`,
      `💰 إجمالي الدخل: ${formatMoney(analytics.totalIncome, currency)}`,
      `💸 إجمالي المصروفات: ${formatMoney(analytics.totalExpense, currency)}`,
      `✨ الصافي / الادخار: ${formatMoney(analytics.netBalance, currency)} (${analytics.savingsRate.toFixed(1)}%)`,
      `🏆 مؤشر الصحة المالية: ${healthScore}/100`,
      topCats ? `\n📌 أعلى بنود الصرف:\n${topCats}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-400" />
            <span>التقارير المالية ومقارنة الشهور</span>
          </h2>
          <p className="text-sm text-slate-400">
            تحليل الأداء المالي لآخر 6 شهور ومؤشر الصحة المالية وتصدير PDF ومشاركة واتساب
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {onTriggerDailyClosing && (
            <button
              type="button"
              onClick={onTriggerDailyClosing}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center gap-2 transition shadow-lg shadow-amber-500/20"
            >
              <FileDown className="w-4 h-4" />
              <span>تقفيل اليوم PDF + واتساب</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              exportTransactionsToExcel(transactions, wallets as never[], currency, userName);
              setExportMsg('تم تصدير كشف الحساب بصيغة Excel (عربي UTF-8) بنجاح ✓');
              setTimeout(() => setExportMsg(''), 3500);
            }}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 font-extrabold text-sm flex items-center gap-2 transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-extrabold text-sm flex items-center gap-2 transition"
          >
            <Share2 className="w-4 h-4" />
            <span>إرسال الملخص عبر واتساب</span>
          </button>
          <button
            onClick={handleExportPdf}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center gap-2 transition shadow-lg shadow-emerald-500/20"
          >
            <FileDown className="w-4 h-4" />
            <span>تصدير تقرير PDF احترافي</span>
          </button>
        </div>
      </div>

      {exportMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{exportMsg}</span>
        </div>
      )}

      {/* Printable Report Header */}
      <div className="bg-gradient-to-l from-emerald-950/50 via-slate-900 to-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <img src="./aurex-logo.png" alt="Aurex" className="w-14 h-14 rounded-2xl shadow-lg" />
          <div>
            <h3 className="text-lg font-extrabold text-white">التقرير المالي الشامل — {userName}</h3>
            <p className="text-xs text-slate-400">الفترة: {analytics.month} • العملة: {currency}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 bg-slate-950/80 border border-slate-800 rounded-2xl px-5 py-3">
          <Award className="w-8 h-8 text-amber-400" />
          <div>
            <p className="text-[11px] text-slate-400">مؤشر الصحة المالية</p>
            <p className="text-2xl font-extrabold text-emerald-400">{healthScore} / 100</p>
          </div>
        </div>
      </div>

      {/* 6-Month Trend Area Chart */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <h3 className="text-base font-bold text-white mb-4">مقارنة الدخل والمصاريف والادخار (آخر 6 شهور)</h3>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthlySeries}>
              <defs>
                <linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#94a3b8" fontSize={12} />
              <YAxis stroke="#94a3b8" fontSize={12} />
              <Tooltip
                formatter={(value: number) => formatMoney(value, currency)}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: '12px',
                  color: '#fff',
                }}
              />
              <Legend />
              <Area type="monotone" dataKey="income" name="الدخل" stroke="#10b981" fill="url(#incGrad)" strokeWidth={2.5} />
              <Area type="monotone" dataKey="expense" name="المصاريف" stroke="#f43f5e" fill="url(#expGrad)" strokeWidth={2.5} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category Breakdown Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
        <h3 className="text-base font-bold text-white mb-4">ملخص بنود الصرف لشهر {analytics.month}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-950/80 text-slate-400 text-xs">
              <tr>
                <th className="py-3 px-4">البند</th>
                <th className="py-3 px-4">عدد المعاملات</th>
                <th className="py-3 px-4">إجمالي المصروف</th>
                <th className="py-3 px-4">النسبة من المصاريف</th>
                <th className="py-3 px-4">المتوسط اليومي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {analytics.categories.map((c) => {
                const meta = getCategoryMeta(c.categoryId);
                return (
                  <tr key={c.categoryId}>
                    <td className="py-3 px-4 font-bold text-white flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: meta.color }} />
                      {c.label}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{c.count}</td>
                    <td className="py-3 px-4 font-extrabold text-rose-400">
                      {formatMoney(c.spent, currency)}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{c.sharePct.toFixed(1)}%</td>
                    <td className="py-3 px-4 text-slate-300">{formatMoney(c.dailyAverage, currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pro: Compare Any 2 Months Side-by-Side */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">مقارنة أي شهرين جنباً إلى جنب (Pro)</h3>
            <p className="text-xs text-slate-400">اعرف فين صرفت أكتر وفين وفّرت بين أي شهرين بضغطة واحدة</p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <select
              value={monthA}
              onChange={(e) => setMonthA(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-bold outline-none"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <span className="text-slate-400 font-bold">مقابل</span>
            <select
              value={monthB}
              onChange={(e) => setMonthB(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-bold outline-none"
            >
              {Array.from(new Set([...availableMonths, monthB])).sort().reverse().map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          {[
            { label: 'إجمالي الدخل', a: compareData.a.inc, b: compareData.b.inc, diff: compareData.diffInc, positiveGood: true },
            { label: 'إجمالي المصروفات', a: compareData.a.exp, b: compareData.b.exp, diff: compareData.diffExp, positiveGood: false },
            { label: 'صافي الادخار', a: compareData.a.net, b: compareData.b.net, diff: compareData.diffNet, positiveGood: true },
          ].map((row) => {
            const isGood = row.positiveGood ? row.diff >= 0 : row.diff <= 0;
            return (
              <div key={row.label} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <p className="text-slate-400 font-bold">{row.label}</p>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{monthA}:</span>
                  <span className="font-extrabold text-white">{formatMoney(row.a, currency)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{monthB}:</span>
                  <span className="font-bold text-slate-300">{formatMoney(row.b, currency)}</span>
                </div>
                <div className="pt-1.5 border-t border-slate-800 flex items-center justify-between">
                  <span className="text-slate-400">الفرق:</span>
                  <span className={`font-extrabold ${isGood ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {row.diff >= 0 ? '+' : ''}{formatMoney(row.diff, currency)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pro: Focused Mini-Statement PDF (Single Wallet or Single Category) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-white">كشف حساب PDF مخصص لبند واحد أو محفظة واحدة (Pro)</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            اختر بند صرف معين أو محفظة واحدة لتصدير كشف حساب PDF مستقل جاهز للمراجعة أو الواتساب
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={focusType}
            onChange={(e) => {
              const next = e.target.value as 'category' | 'wallet';
              setFocusType(next);
              setFocusValue(next === 'category' ? 'food' : String(wallets[0]?.id || ''));
            }}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
          >
            <option value="category">حسب بند الصرف</option>
            <option value="wallet">حسب المحفظة</option>
          </select>
          <select
            value={focusValue}
            onChange={(e) => setFocusValue(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none"
          >
            {focusType === 'category'
              ? EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))
              : wallets.map((w) => (
                  <option key={w.id} value={String(w.id)}>{w.name}</option>
                ))}
          </select>
          <button
            type="button"
            onClick={handleExportFocusedPdf}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition"
          >
            <FileDown className="w-4 h-4" />
            <span>تصدير الكشف المخصص PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
