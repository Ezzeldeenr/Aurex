import React, { useMemo, useState } from 'react';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  AlertTriangle,
  Sparkles,
  Bell,
  ChevronLeft,
  Flame,
  Banknote,
  Pencil,
  Wifi,
  CheckCircle2,
  CalendarClock,
  Users,
  CloudOff,
  Eye,
  EyeOff,
  ChevronDown,
  RefreshCw,
  Crown,
  FileDown,
  MessageCircle,
  TrendingDown,
} from 'lucide-react';
import { dataService, parsePairingPayload, resolveMobileServerUrl } from '../lib/dataService';
import { buildWhatsAppProUrl, getOrCreateDeviceId } from '../lib/license';
import { loadCachedMarketRates } from '../lib/marketWatcher';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import {
  Investment,
  Obligation,
  SavingsGoal,
  Transaction,
  UserSettings,
  Wallet as WalletModel,
  formatMoney,
  getCategoryMeta,
} from '../types';
import { ConsumptionAnalytics } from '../lib/alertsEngine';
import { DrawerPayload } from './DetailDrawer';
import { QuickAddBar } from './QuickAddBar';

interface DashboardProps {
  analytics: ConsumptionAnalytics;
  wallets: WalletModel[];
  obligations: Obligation[];
  transactions: Transaction[];
  goals: SavingsGoal[];
  investments: Investment[];
  currency: string;
  settings: UserSettings;
  monthlySalary: number;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onUpdateMonthlySalary: (salary: number) => Promise<void>;
  onDepositSalaryNow: () => Promise<{ ok: boolean; error?: string }>;
  onAutoDistributeSalary: () => Promise<void>;
  onMobileSyncComplete?: () => Promise<void>;
  onAddTransaction: (tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
  onTransfer?: (fromId: number, toId: number, amount: number, note?: string) => Promise<void>;
  onNavigate: (tab: 'transactions' | 'chat' | 'budgets' | 'investments' | 'obligations' | 'wealth_tools') => void;
  onInspect: (payload: DrawerPayload) => void;
  privacyMode: boolean;
  onTogglePrivacy: () => void;
  proStatus?: { active: boolean; perpetual: boolean; daysLeft: number | null; expiresAt: string };
  userPhone?: string;
  onTriggerDailyClosing?: () => void;
  onOpenProUpgrade?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  analytics,
  wallets,
  obligations,
  transactions,
  goals,
  investments,
  currency,
  settings,
  monthlySalary,
  onUpdateSettings,
  onUpdateMonthlySalary,
  onDepositSalaryNow,
  onAutoDistributeSalary,
  onMobileSyncComplete,
  onAddTransaction,
  onTransfer,
  onNavigate,
  onInspect,
  privacyMode,
  onTogglePrivacy,
  proStatus,
  userPhone,
  onTriggerDailyClosing,
  onOpenProUpgrade,
}) => {
  const [editingSalary, setEditingSalary] = useState(false);
  const [salaryDraft, setSalaryDraft] = useState(String(monthlySalary || ''));
  const [salarySaved, setSalarySaved] = useState(false);
  const [salaryActionMsg, setSalaryActionMsg] = useState('');

  // Zero-IP Mobile Tailscale Auto-Sync state
  const [mobilePasskey, setMobilePasskey] = useState(
    () => localStorage.getItem('aurex_mobile_sync_key') || ''
  );
  const [syncingMobile, setSyncingMobile] = useState(false);
  const [mobileSyncMsg, setMobileSyncMsg] = useState('');
  const [showSyncSettings, setShowSyncSettings] = useState(false);
  const [showSalarySchedule, setShowSalarySchedule] = useState(false);
  const isMobileMode = !dataService.isElectron();
  const offlineCount = isMobileMode ? dataService.getPendingOfflineCount() : 0;

  const dueSoonObligations = useMemo(() => {
    const now = Date.now();
    return obligations.filter((o) => {
      if (o.status === 'paid') return false;
      const diffDays = Math.ceil((new Date(o.due_date).getTime() - now) / 86400000);
      return diffDays <= 5;
    });
  }, [obligations]);

  const familyBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type !== 'expense' || !tx.date.startsWith(analytics.month)) continue;
      const m = tx.description.match(/^\[([^\]]+)\]/);
      if (m) {
        map.set(m[1], (map.get(m[1]) || 0) + tx.amount);
      }
    }
    return Array.from(map.entries()).map(([member, spent]) => ({ member, spent }));
  }, [transactions, analytics.month]);
  const stats = useMemo(() => {
    const invTotal = investments.reduce((s, i) => s + i.quantity * i.current_price, 0);
    const invCost = investments.reduce((s, i) => s + i.quantity * i.buy_price, 0);

    const pieData = analytics.categories
      .filter((c) => c.spent > 0)
      .map((c) => ({
        categoryId: c.categoryId,
        name: c.label,
        value: c.spent,
        color: c.color,
      }));

    const barData = [
      { metric: 'income' as const, name: 'الدخل', value: analytics.totalIncome, fill: '#10b981' },
      { metric: 'expense' as const, name: 'المصاريف', value: analytics.totalExpense, fill: '#f43f5e' },
      { metric: 'net' as const, name: 'الصافي', value: Math.max(0, analytics.netBalance), fill: '#3b82f6' },
    ];

    const urgentAlerts = analytics.alerts.filter(
      (a) => a.severity === 'critical' || a.severity === 'warning'
    );

    // 1. Safe-to-Spend Daily Budget until next Salary Payday
    const totalWalletBal = wallets.reduce((s, w) => s + w.balance, 0);
    const unpaidObligationsTotal = obligations
      .filter((o) => o.status !== 'paid')
      .reduce((s, o) => s + o.amount, 0);
    const now = new Date();
    const payDay = Math.min(28, Math.max(1, settings.salary_day || 1));
    const nextPay = new Date(now.getFullYear(), now.getMonth(), payDay);
    if (nextPay.getTime() <= now.getTime()) {
      nextPay.setMonth(nextPay.getMonth() + 1);
    }
    const daysToPayday = Math.max(1, Math.ceil((nextPay.getTime() - now.getTime()) / 86400000));
    const safePool = Math.max(0, totalWalletBal - unpaidObligationsTotal);
    const safeToSpendToday = Math.round(safePool / daysToPayday);

    // 2. Month-over-Month Expense Comparison (▲ / ▼ %)
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const prevMonthExpense = transactions
      .filter((t) => t.type === 'expense' && t.source !== 'transfer' && t.date.startsWith(prevYm))
      .reduce((s, t) => s + t.amount, 0);
    const momPct =
      prevMonthExpense > 0
        ? Math.round(((analytics.totalExpense - prevMonthExpense) / prevMonthExpense) * 100)
        : null;

    // 3. Spending Leak Detector (biggest category jump vs last month)
    const prevCatMap: Record<string, number> = {};
    for (const t of transactions) {
      if (t.type === 'expense' && t.source !== 'transfer' && t.date.startsWith(prevYm)) {
        prevCatMap[t.category] = (prevCatMap[t.category] || 0) + t.amount;
      }
    }
    let spendingLeak: { categoryId: string; label: string; diff: number; pct: number; current: number } | null = null;
    for (const c of analytics.categories) {
      const prevAmt = prevCatMap[c.categoryId] || 0;
      const diff = c.spent - prevAmt;
      if (prevAmt > 0 && diff >= 100) {
        const pct = Math.round((diff / prevAmt) * 100);
        if (pct >= 20 && (!spendingLeak || diff > spendingLeak.diff)) {
          spendingLeak = { categoryId: c.categoryId, label: c.label, diff, pct, current: c.spent };
        }
      }
    }

    // 4. Daily Logging Streak 🔥 & Financial Health Score (0-100)
    const txDates = new Set(transactions.map((t) => t.date));
    let dailyStreak = 0;
    const cursor = new Date();
    for (let i = 0; i < 60; i++) {
      const ds = cursor.toISOString().slice(0, 10);
      if (txDates.has(ds)) {
        dailyStreak += 1;
      } else if (i > 0) {
        break;
      }
      cursor.setDate(cursor.getDate() - 1);
    }
    const healthScore = Math.min(
      100,
      Math.max(
        25,
        Math.round(
          50 +
            Math.min(25, Math.max(-20, analytics.savingsRate * 0.8)) +
            (urgentAlerts.length === 0 ? 15 : -urgentAlerts.length * 4) +
            (totalWalletBal > 0 ? 10 : 0)
        )
      )
    );
    const liveTicker = loadCachedMarketRates();

    // 5. End-of-Month Survival Guard (Free): activates when liquid pool < 20% of monthly income or < 1500
    const eomThreshold = Math.max(1500, (monthlySalary || analytics.totalIncome || 0) * 0.2);
    const eomSurvivalAlert =
      totalWalletBal > 0 && daysToPayday >= 2 && safePool < eomThreshold
        ? { daysLeft: daysToPayday, dailyAllowance: safeToSpendToday, safePool }
        : null;

    // 6. Smart Cashflow Forecast (Pro): projected end-of-month surplus/deficit
    const daysElapsed = Math.max(1, now.getDate());
    const avgDailySpend = analytics.totalExpense / daysElapsed;
    const projectedSpendRemaining = Math.round(avgDailySpend * daysToPayday);
    const projectedEndBalance = Math.round(totalWalletBal - unpaidObligationsTotal - projectedSpendRemaining);

    // 7. Duplicate & Anomaly Spike Guard (Pro): same-day identical amount+category OR 30%+ spike over category avg
    const dupMap = new Map<string, number>();
    let duplicateWarning: { amount: number; description: string; date: string } | null = null;
    for (const t of transactions) {
      if (t.type !== 'expense' || !t.date.startsWith(analytics.month)) continue;
      const k = `${t.date}|${t.category}|${t.amount}`;
      const count = (dupMap.get(k) || 0) + 1;
      dupMap.set(k, count);
      if (count >= 2 && !duplicateWarning) {
        duplicateWarning = { amount: t.amount, description: t.description || getCategoryMeta(t.category).label, date: t.date };
      }
    }

    return {
      invTotal,
      invProfit: invTotal - invCost,
      pieData,
      barData,
      urgentAlerts,
      safeToSpendToday,
      daysToPayday,
      totalWalletBal,
      momPct,
      spendingLeak,
      dailyStreak,
      healthScore,
      liveTicker,
      eomSurvivalAlert,
      projectedEndBalance,
      avgDailySpend: Math.round(avgDailySpend),
      duplicateWarning,
    };
  }, [analytics, investments, wallets, obligations, settings.salary_day, transactions]);

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Desktop Header (hidden on mobile since Mobile Top Bar already shows title, search, privacy & alerts) */}
      <div className="hidden lg:flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white">لوحة التحكم التفاعلية</h2>
          <p className="text-sm text-slate-400 mt-0.5">
            اضغط على أي كارت أو بند أو رسم بياني لعرض كل تفاصيله فوراً • شهر {analytics.month}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePrivacy}
            className={`px-4 py-2.5 rounded-xl border text-sm font-extrabold flex items-center gap-2 transition ${
              privacyMode
                ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/50 text-rose-300'
                : 'bg-slate-900 hover:bg-slate-800 border-amber-500/40 text-amber-300'
            }`}
          >
            {privacyMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>{privacyMode ? 'إظهار الأرصدة' : 'إخفاء الأرصدة'}</span>
          </button>
          <button
            onClick={() => onInspect({ kind: 'alerts' })}
            className="px-4 py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-sm font-bold text-amber-300 flex items-center gap-2 transition"
          >
            <Bell className="w-4 h-4" />
            <span>التنبيهات ({analytics.alerts.length})</span>
          </button>
          <button
            onClick={() => onNavigate('chat')}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sm font-bold text-emerald-400 flex items-center gap-2 transition"
          >
            <Sparkles className="w-4 h-4" />
            <span>اسأل المساعد الذكي</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (proStatus?.active && onTriggerDailyClosing) {
                onTriggerDailyClosing();
              } else if (onOpenProUpgrade) {
                onOpenProUpgrade();
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-sm font-extrabold text-emerald-300 flex items-center gap-2 transition"
          >
            <FileDown className="w-4 h-4" />
            <span>تقفيل اليوم PDF + واتساب</span>
            {!proStatus?.active && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">Pro</span>
            )}
          </button>
        </div>
      </div>

      {/* Zero-Clutter 1-Line Compact Pulse Bar: Live Gold/USD Ticker + Daily Streak + Financial Health */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-slate-900/90 border border-slate-800 text-[11px]">
        <button
          type="button"
          onClick={() => onNavigate('wealth_tools')}
          className="flex flex-wrap items-center gap-2.5 text-slate-300 hover:text-amber-300 transition font-bold"
        >
          <span className="inline-flex items-center gap-1 text-amber-400 font-extrabold">
            <span>عيار 21:</span>
            <span>{stats.liveTicker.gold21Egp.toLocaleString('ar-EG')} ج.م</span>
          </span>
          <span className="text-slate-600">•</span>
          <span className="inline-flex items-center gap-1 text-emerald-400 font-extrabold">
            <span>الدولار:</span>
            <span>{stats.liveTicker.usdToEgp} ج.م</span>
          </span>
        </button>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-300 font-extrabold">
            <Flame className="w-3.5 h-3.5" />
            <span>{stats.dailyStreak} أيام التزام</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-extrabold">
            <span>الصحة المالية: {stats.healthScore}/100</span>
          </span>
        </div>
      </div>

      {/* 5-Day Pro Expiry Reminder Banner */}
      {proStatus?.active && !proStatus.perpetual && proStatus.daysLeft !== null && proStatus.daysLeft <= 5 && (
        <div className="p-3.5 rounded-2xl bg-gradient-to-l from-amber-500/20 via-amber-500/10 to-slate-900 border border-amber-500/45 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="text-xs">
              <p className="font-extrabold text-amber-300">
                متبقي {proStatus.daysLeft} {proStatus.daysLeft === 1 ? 'يوم واحد' : 'أيام'} على انتهاء اشتراك Aurex Pro (ينتهي {proStatus.expiresAt})
              </p>
              <p className="text-slate-300 text-[11px]">
                جدّد الآن بخصم يصل إلى 15% للحفاظ على المساعد الذكي وتقرير تقفيل اليوم بدون انقطاع.
              </p>
            </div>
          </div>
          <a
            href={buildWhatsAppProUrl(settings.user_name, {
              deviceId: getOrCreateDeviceId(),
              planId: '12M',
              phone: userPhone,
              isRenewal: true,
            })}
            target="_blank"
            rel="noreferrer"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>تجديد الاشتراك الآن</span>
          </a>
        </div>
      )}

      {/* End-of-Month Survival Guard (Free) */}
      {stats.eomSurvivalAlert && (
        <div className="p-3.5 rounded-2xl bg-slate-900 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <p className="text-slate-200 font-bold">
              إنذار آخر الشهر: باقي <strong className="text-amber-300">{stats.eomSurvivalAlert.daysLeft} أيام</strong> على المرتب —
              المتاح لصرفك اليومي <strong className="text-white">{privacyMode ? '••••' : formatMoney(stats.eomSurvivalAlert.dailyAllowance, currency)}</strong> فقط لتفادي أي عجز.
            </p>
          </div>
        </div>
      )}

      {/* Pro Intelligence Strip: End-of-Month Cashflow Forecast + Duplicate Guard */}
      {proStatus?.active && (stats.avgDailySpend > 0 || stats.duplicateWarning) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {stats.avgDailySpend > 0 && (
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="text-[11px] text-slate-400 font-bold">التوقع الذكي لرصيدك آخر الشهر (Pro)</p>
                <p className="text-sm font-extrabold mt-0.5 text-white">
                  {stats.projectedEndBalance >= 0 ? 'فائض متوقع: ' : 'عجز متوقع: '}
                  <span className={stats.projectedEndBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {privacyMode
                      ? '••••'
                      : `${stats.projectedEndBalance >= 0 ? '+' : ''}${formatMoney(stats.projectedEndBalance, currency)}`}
                  </span>
                </p>
              </div>
              <span className="text-[11px] text-slate-400 shrink-0">
                متوسط الصرف: {privacyMode ? '••••' : formatMoney(stats.avgDailySpend, currency)}/يوم
              </span>
            </div>
          )}

          {stats.duplicateWarning && (
            <div className="p-3.5 rounded-2xl bg-slate-900 border border-rose-500/35 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="text-[11px] text-rose-400 font-extrabold">تنبيه معاملة مكررة محتملة (Pro)</p>
                <p className="text-slate-200 font-semibold mt-0.5">
                  «{stats.duplicateWarning.description}» بقيمة{' '}
                  {privacyMode ? '••••' : formatMoney(stats.duplicateWarning.amount, currency)} تكررت يوم{' '}
                  {stats.duplicateWarning.date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('transactions')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold shrink-0"
              >
                مراجعة
              </button>
            </div>
          )}
        </div>
      )}

      {/* Spending Leak Detection Card */}
      {stats.spendingLeak && (
        <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/35 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <TrendingDown className="w-5 h-5 text-rose-400 shrink-0" />
            <div className="text-xs">
              <p className="font-extrabold text-rose-300">
                كشف التسريب المالي: بند «{stats.spendingLeak.label}» زاد بنسبة {stats.spendingLeak.pct}% عن الشهر الماضي!
              </p>
              <p className="text-slate-300 text-[11px]">
                زيادة قدرها +{privacyMode ? '••••' : formatMoney(stats.spendingLeak.diff, currency)} (الإجمالي هذا الشهر:{' '}
                {privacyMode ? '••••' : formatMoney(stats.spendingLeak.current, currency)})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onInspect({ kind: 'category', categoryId: stats.spendingLeak!.categoryId })}
            className="px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-extrabold shrink-0"
          >
            مراجعة البند
          </button>
        </div>
      )}

      {/* Mobile Quick Daily Closing Bar */}
      <div className="flex lg:hidden items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (proStatus?.active && onTriggerDailyClosing) {
              onTriggerDailyClosing();
            } else if (onOpenProUpgrade) {
              onOpenProUpgrade();
            }
          }}
          className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-xs font-extrabold text-emerald-300 flex items-center justify-center gap-2 transition"
        >
          <FileDown className="w-4 h-4" />
          <span>تقرير تقفيل اليوم المالي (PDF + واتساب)</span>
          {!proStatus?.active && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">Pro</span>
          )}
        </button>
      </div>

      {/* Compact 1-Line Mobile Sync Pill (expandable only when setting passkey) */}
      {isMobileMode && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl px-3.5 py-2.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSyncSettings((v) => !v)}
              className="flex items-center gap-2 text-xs font-bold text-slate-200 min-w-0"
            >
              {offlineCount > 0 ? (
                <CloudOff className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Wifi className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span className="truncate">
                {offlineCount > 0
                  ? `أوفلاين • ${offlineCount} حركة في انتظار المزامنة`
                  : mobilePasskey
                  ? 'مزامنة تلقائية مفعّلة مع الكمبيوتر ✓'
                  : 'اضغط لربط الموبايل بالكمبيوتر (Tailscale)'}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform shrink-0 ${
                  showSyncSettings ? 'rotate-180' : ''
                }`}
              />
            </button>
            <button
              type="button"
              disabled={syncingMobile}
              onClick={async () => {
                if (!mobilePasskey.trim()) {
                  setShowSyncSettings(true);
                  return;
                }
                setSyncingMobile(true);
                setMobileSyncMsg('');
                try {
                  const res = await dataService.mobileSyncWithTailscale(mobilePasskey, resolveMobileServerUrl());
                  setMobileSyncMsg(res.message);
                  if (res.ok && onMobileSyncComplete) await onMobileSyncComplete();
                } finally {
                  setSyncingMobile(false);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-extrabold text-[11px] flex items-center gap-1.5 transition shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingMobile ? 'animate-spin' : ''}`} />
              <span>{syncingMobile ? 'جاري...' : 'مزامنة'}</span>
            </button>
          </div>

          {showSyncSettings && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap gap-2">
              <input
                type="password"
                value={mobilePasskey}
                onChange={(e) => {
                  const v = e.target.value;
                  const parsed = parsePairingPayload(v);
                  if (parsed) {
                    localStorage.setItem('aurex_mobile_server_url', parsed.server);
                    if (parsed.key) setMobilePasskey(parsed.key);
                    setMobileSyncMsg(`تم التقاط عنوان الكمبيوتر (${parsed.server}) تلقائياً! اضغط مزامنة الآن.`);
                  } else {
                    setMobilePasskey(v);
                  }
                }}
                placeholder="باسورد الربط (Passkey) أو كود AUREX://..."
                dir="ltr"
                className="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                disabled={syncingMobile}
                onClick={async () => {
                  setSyncingMobile(true);
                  setMobileSyncMsg('');
                  try {
                    const res = await dataService.mobileSyncWithTailscale(mobilePasskey, resolveMobileServerUrl());
                    setMobileSyncMsg(res.message);
                    if (res.ok) {
                      setShowSyncSettings(false);
                      if (onMobileSyncComplete) await onMobileSyncComplete();
                    }
                  } finally {
                    setSyncingMobile(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition shrink-0"
              >
                {syncingMobile ? 'جاري الربط...' : 'حفظ ومزامنة'}
              </button>
            </div>
          )}
          {mobileSyncMsg && <p className="text-[11px] font-bold text-emerald-300">{mobileSyncMsg}</p>}
        </div>
      )}

      {/* Upcoming Installments / Obligations Alert Banner */}
      {dueSoonObligations.length > 0 && (
        <div className="bg-gradient-to-l from-rose-950/50 via-slate-900 to-slate-900 border border-rose-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-extrabold text-rose-300">
                تنبيه مواعيد الأقساط والالتزامات ({dueSoonObligations.length} مستحقة خلال 5 أيام أو متأخرة)
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                {dueSoonObligations
                  .slice(0, 2)
                  .map((o) => `${o.title} (${formatMoney(o.amount, currency)} — ${o.due_date})`)
                  .join(' • ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('obligations')}
            className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 text-xs font-extrabold transition"
          >
            مراجعة وسداد الأقساط
          </button>
        </div>
      )}

      {/* Fixed Monthly Salary + Auto-Deposit Schedule & Wallet Selector */}
      <div className="bg-gradient-to-l from-emerald-950/50 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Banknote className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs text-slate-400 font-semibold">المرتب / الدخل الشهري الثابت</p>
                {settings.salary_last_deposit === analytics.month && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-[10px] font-extrabold text-emerald-300">
                    تم إيداع مرتب هذا الشهر ✓
                  </span>
                )}
              </div>
              {!editingSalary ? (
                <p className="text-xl font-extrabold text-white">
                  {formatMoney(monthlySalary, currency)}
                </p>
              ) : (
                <div className="flex items-center gap-2 mt-1">
                  <input
                    type="number"
                    autoFocus
                    value={salaryDraft}
                    onChange={(e) => setSalaryDraft(e.target.value)}
                    placeholder="أدخل المرتب الشهري..."
                    className="w-40 bg-slate-950 border border-emerald-500 rounded-xl px-3 py-1.5 text-sm font-bold text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const val = parseFloat(salaryDraft);
                      if (isNaN(val) || val < 0) return;
                      await onUpdateMonthlySalary(val);
                      setEditingSalary(false);
                      setSalarySaved(true);
                      setTimeout(() => setSalarySaved(false), 2500);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold"
                  >
                    حفظ المرتب
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSalary(false)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {salarySaved && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                تم حفظ المرتب!
              </span>
            )}
            {!editingSalary && (
              <button
                type="button"
                onClick={() => {
                  setSalaryDraft(String(monthlySalary || ''));
                  setEditingSalary(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-emerald-300 flex items-center gap-1.5 transition"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>تعديل المرتب</span>
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                const res = await onDepositSalaryNow();
                setSalaryActionMsg(res.ok ? 'تم إيداع المرتب في المحفظة المختارة بنجاح! ✓' : res.error || '');
                setTimeout(() => setSalaryActionMsg(''), 4000);
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition"
            >
              إيداع المرتب الآن
            </button>
            <button
              type="button"
              onClick={async () => {
                await onAutoDistributeSalary();
                setSalaryActionMsg('تم توزيع المرتب تلقائياً على الميزانيات وصندوق الادخار بنجاح! ✓');
                setTimeout(() => setSalaryActionMsg(''), 4000);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-extrabold flex items-center gap-1.5 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>توزيع المرتب تلقائياً</span>
            </button>
          </div>
        </div>

        {/* Collapsible Auto-Deposit Payday Date + Destination Wallet Controls */}
        <div className="pt-2.5 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setShowSalarySchedule((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-300 hover:text-emerald-300 transition py-1"
          >
            <span className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-emerald-400" />
              <span>
                جدولة المرتب التلقائي • يوم {settings.salary_day || 1} ({settings.salary_auto_deposit ? 'مفعّل' : 'متوقف'})
              </span>
            </span>
            <ChevronDown className={`w-4 h-4 transition-transform ${showSalarySchedule ? 'rotate-180' : ''}`} />
          </button>

          {showSalarySchedule && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <label className="flex items-center gap-2.5 cursor-pointer bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={Boolean(settings.salary_auto_deposit)}
                  onChange={(e) => onUpdateSettings({ salary_auto_deposit: e.target.checked })}
                  className="w-4 h-4 accent-emerald-500 rounded"
                />
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4 text-emerald-400" />
                  <span>تسميع المرتب تلقائياً كل شهر</span>
                </span>
              </label>

              <div className="flex items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2">
                <span className="text-xs text-slate-400 shrink-0">ميعاد القبض (يوم):</span>
                <select
                  value={settings.salary_day || 1}
                  onChange={(e) => onUpdateSettings({ salary_day: Number(e.target.value) })}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-white outline-none"
                >
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                    <option key={day} value={day}>
                      يوم {day} في الشهر
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2">
                <span className="text-xs text-slate-400 shrink-0">يسمع في حساب:</span>
                <select
                  value={settings.salary_wallet_id || wallets[0]?.id || 0}
                  onChange={(e) => onUpdateSettings({ salary_wallet_id: Number(e.target.value) })}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-emerald-300 outline-none"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatMoney(w.balance, currency)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>

        {salaryActionMsg && <p className="text-xs font-bold text-emerald-300">{salaryActionMsg}</p>}
      </div>

      {/* Family Shared Expenses Aggregation (when family members sync from their phones) */}
      {familyBreakdown.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <h3 className="text-xs font-extrabold text-amber-300 flex items-center gap-2">
            <Users className="w-4 h-4" />
            <span>مصاريف العائلة المشتركة المجمّعة هذا الشهر</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {familyBreakdown.map((item) => (
              <div key={item.member} className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-xs font-bold text-slate-300">{item.member}</p>
                <p className="text-sm font-extrabold text-rose-400 mt-0.5">
                  {formatMoney(item.spent, currency)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Safe-to-Spend Daily Budget Pill (Clean 1-row financial compass) */}
      <div className="bg-gradient-to-l from-amber-950/35 via-slate-900 to-slate-900 border border-amber-500/30 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-300 shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] text-slate-400 font-semibold">
              مسموح لك تصرف النهارده بأمان (متبقي {stats.daysToPayday} يوم على المرتب)
            </p>
            <p className="text-base sm:text-lg font-extrabold text-amber-300">
              {formatMoney(stats.safeToSpendToday, currency)} <span className="text-[11px] font-normal text-slate-400">/ يوم</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {stats.momPct !== null && (
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${
                stats.momPct <= 0
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
              }`}
            >
              {stats.momPct <= 0
                ? `▼ أقل ${Math.abs(stats.momPct)}% من الشهر الماضي`
                : `▲ أعلى ${stats.momPct}% من الشهر الماضي`}
            </span>
          )}
        </div>
      </div>

      {/* Natural Language & Voice Quick Add + One-Tap Quick Chips + Transfers */}
      <QuickAddBar
        currency={currency}
        wallets={wallets}
        recentTransactions={transactions}
        onAdd={onAddTransaction}
        onTransfer={onTransfer}
      />

      {/* Smart Consumption Alerts Strip */}
      {analytics.alerts.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-400" />
              <span>تنبيهات الاستهلاك والمصروفات الذكية</span>
            </h3>
            <button
              onClick={() => onInspect({ kind: 'alerts' })}
              className="text-xs text-amber-400 hover:underline font-bold flex items-center gap-1"
            >
              <span>عرض كل التنبيهات ({analytics.alerts.length})</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {analytics.alerts.slice(0, 3).map((al) => {
              const cls =
                al.severity === 'critical'
                  ? 'bg-rose-500/10 border-rose-500/35 hover:border-rose-400'
                  : al.severity === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/35 hover:border-amber-400'
                  : al.severity === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 hover:border-emerald-400'
                  : 'bg-blue-500/10 border-blue-500/30 hover:border-blue-400';
              return (
                <button
                  key={al.id}
                  onClick={() => {
                    if (al.categoryId) {
                      onInspect({ kind: 'category', categoryId: al.categoryId });
                    } else if (al.transactionId) {
                      const tx = transactions.find((t) => t.id === al.transactionId);
                      if (tx) onInspect({ kind: 'transaction', transaction: tx });
                      else onInspect({ kind: 'alerts' });
                    } else {
                      onInspect({ kind: 'alerts' });
                    }
                  }}
                  className={`text-right p-3.5 rounded-xl border transition ${cls}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-extrabold text-white truncate">{al.title}</span>
                    {al.metric && (
                      <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-slate-950/60 text-white shrink-0">
                        {al.metric}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 line-clamp-2">{al.message}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          onClick={() => onInspect({ kind: 'kpi', metric: 'net' })}
          className="text-right bg-slate-900 border border-slate-800 hover:border-blue-500/50 hover:bg-slate-900/80 rounded-2xl p-5 transition group"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold mb-3">
            <span>صافي الرصيد الشهري</span>
            <div className="p-2 rounded-xl bg-blue-500/15 text-blue-400">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p
            className={`text-2xl font-extrabold ${
              analytics.netBalance >= 0 ? 'text-white' : 'text-rose-400'
            }`}
          >
            {formatMoney(analytics.netBalance, currency)}
          </p>
          <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-between">
            <span>
              ادخار:{' '}
              <strong className="text-emerald-400">{analytics.savingsRate.toFixed(1)}%</strong>
            </span>
            <span className="text-[11px] text-blue-400 opacity-0 group-hover:opacity-100 transition">
              تفاصيل ←
            </span>
          </p>
        </button>

        <button
          onClick={() => onInspect({ kind: 'kpi', metric: 'income' })}
          className="text-right bg-slate-900 border border-slate-800 hover:border-emerald-500/50 rounded-2xl p-5 transition group"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold mb-3">
            <span>إجمالي الدخل</span>
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-emerald-400">
            {formatMoney(analytics.totalIncome, currency)}
          </p>
          <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-between">
            <span>اضغط لعرض مصادر الدخل</span>
            <span className="text-[11px] text-emerald-400 opacity-0 group-hover:opacity-100 transition">
              تفاصيل ←
            </span>
          </p>
        </button>

        <button
          onClick={() => onInspect({ kind: 'kpi', metric: 'expense' })}
          className="text-right bg-slate-900 border border-slate-800 hover:border-rose-500/50 rounded-2xl p-5 transition group"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold mb-3">
            <span>إجمالي المصاريف</span>
            <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-rose-400">
            {formatMoney(analytics.totalExpense, currency)}
          </p>
          <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-between">
            <span>معدل يومي: {formatMoney(analytics.dailyBurnRate, currency)}</span>
            <span className="text-[11px] text-rose-400 opacity-0 group-hover:opacity-100 transition">
              تفاصيل ←
            </span>
          </p>
        </button>

        <button
          onClick={() => onNavigate('investments')}
          className="text-right bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-5 transition group"
        >
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold mb-3">
            <span>محفظة الاستثمار</span>
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-white">
            {formatMoney(stats.invTotal, currency)}
          </p>
          <p
            className={`text-xs font-bold mt-1.5 flex items-center justify-between ${
              stats.invProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            <span>
              {stats.invProfit >= 0 ? '+' : ''}
              {formatMoney(stats.invProfit, currency)} صافي عائد
            </span>
            <span className="text-[11px] text-amber-400 opacity-0 group-hover:opacity-100 transition">
              المحفظة ←
            </span>
          </p>
        </button>
      </div>

      {/* Interactive Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Category Pie Chart */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-white">توزيع المصاريف حسب البند</h3>
            <span className="text-[11px] text-slate-400">اضغط على أي بند لعرض معاملاته</span>
          </div>
          {stats.pieData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-slate-500 text-sm">
              أضف مصاريف لهذا الشهر لعرض الرسم البياني
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                      className="cursor-pointer"
                      onClick={(entry) => {
                        if (entry?.categoryId) {
                          onInspect({ kind: 'category', categoryId: entry.categoryId });
                        }
                      }}
                    >
                      {stats.pieData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number) => formatMoney(value, currency)}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        borderColor: '#334155',
                        borderRadius: '12px',
                        color: '#fff',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pl-1">
                {stats.pieData.map((item) => (
                  <button
                    key={item.categoryId}
                    onClick={() => onInspect({ kind: 'category', categoryId: item.categoryId })}
                    className="w-full flex items-center justify-between text-xs p-2 rounded-lg hover:bg-slate-800 transition"
                  >
                    <span className="flex items-center gap-2 text-slate-200 font-semibold">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </span>
                    <span className="font-bold text-white">{formatMoney(item.value, currency)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Income vs Expense Bar Chart */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-white">مقارنة الدخل والمصاريف الشهرية</h3>
            <span className="text-[11px] text-slate-400">اضغط على أي عمود للتفاصيل</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.barData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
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
                <Bar
                  dataKey="value"
                  radius={[10, 10, 0, 0]}
                  barSize={46}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    if (entry?.metric) {
                      onInspect({ kind: 'kpi', metric: entry.metric });
                    }
                  }}
                >
                  {stats.barData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Detailed Consumption Categories Grid (بنود الاستهلاك والمصروفات) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">بنود الاستهلاك والمصروفات التفصيلية</h3>
            <p className="text-xs text-slate-400">
              اضغط على أي بند لمعرفة كل معاملاته، المتاح يومياً، أو تعديل سقفه الشهري
            </p>
          </div>
          <button
            onClick={() => onNavigate('budgets')}
            className="text-xs text-emerald-400 hover:underline font-bold"
          >
            ضبط السقوف والميزانية
          </button>
        </div>

        {analytics.categories.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">لا توجد بنود استهلاك مسجلة هذا الشهر.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {analytics.categories.map((cat) => (
              <button
                key={cat.categoryId}
                onClick={() => onInspect({ kind: 'category', categoryId: cat.categoryId })}
                className={`text-right p-4 rounded-xl bg-slate-950/70 border transition hover:bg-slate-950 ${
                  cat.status === 'danger'
                    ? 'border-rose-500/50 hover:border-rose-400'
                    : cat.status === 'warning'
                    ? 'border-amber-500/40 hover:border-amber-400'
                    : 'border-slate-800 hover:border-emerald-500/40'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-white">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />
                    {cat.label}
                  </span>
                  {cat.status !== 'safe' ? (
                    <AlertTriangle
                      className={`w-4 h-4 ${
                        cat.status === 'danger' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-slate-400">
                      {cat.sharePct.toFixed(0)}%
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-between mb-2">
                  <span className="text-lg font-extrabold text-white">
                    {formatMoney(cat.spent, currency)}
                  </span>
                  <span className="text-[11px] text-slate-400">{cat.count} معاملات</span>
                </div>

                {cat.budgetLimit !== null && cat.budgetUsedPct !== null ? (
                  <>
                    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mb-1">
                      <div
                        className={`h-full rounded-full ${
                          cat.status === 'danger'
                            ? 'bg-rose-500'
                            : cat.status === 'warning'
                            ? 'bg-amber-400'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.min(100, cat.budgetUsedPct)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 flex justify-between">
                      <span>السقف: {formatMoney(cat.budgetLimit, currency)}</span>
                      <span>{cat.budgetUsedPct.toFixed(0)}%</span>
                    </p>
                  </>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    متوسط يومي: {formatMoney(cat.dailyAverage, currency)} • اضغط لتحديد سقف
                  </p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Row: Recent Transactions + Savings Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Transactions */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-white">أحدث المعاملات (اضغط للتفاصيل)</h3>
            <button
              onClick={() => onNavigate('transactions')}
              className="text-xs text-emerald-400 hover:underline font-semibold"
            >
              عرض الكل
            </button>
          </div>
          {transactions.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">لا توجد معاملات مسجلة بعد.</p>
          ) : (
            <div className="space-y-2.5">
              {transactions.slice(0, 6).map((tx) => {
                const meta = getCategoryMeta(tx.category);
                return (
                  <button
                    key={tx.id}
                    onClick={() => onInspect({ kind: 'transaction', transaction: tx })}
                    className="w-full text-right flex items-center justify-between p-3 rounded-xl bg-slate-950/60 hover:bg-slate-800/80 border border-slate-800/80 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-2.5 h-8 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">
                          {tx.description || meta.label}
                        </p>
                        <p className="text-xs text-slate-400">
                          {meta.label} • {tx.date}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-sm font-extrabold shrink-0 ${
                        tx.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatMoney(tx.amount, currency)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Savings Goals */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-white">أهداف الادخار (اضغط للإيداع والتفاصيل)</h3>
            <button
              onClick={() => onNavigate('budgets')}
              className="text-xs text-emerald-400 hover:underline font-semibold"
            >
              إدارة الأهداف
            </button>
          </div>
          {goals.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">لا توجد أهداف ادخار مضافة بعد.</p>
          ) : (
            <div className="space-y-3">
              {goals.slice(0, 4).map((g) => {
                const pct =
                  g.target_amount > 0 ? Math.min(100, (g.current_amount / g.target_amount) * 100) : 0;
                return (
                  <button
                    key={g.id}
                    onClick={() => onInspect({ kind: 'goal', goal: g })}
                    className="w-full text-right p-4 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 transition"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-bold text-white truncate">{g.title}</span>
                      <span className="text-xs font-extrabold text-emerald-400">{pct.toFixed(0)}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mb-2">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: g.color || '#10b981' }}
                      />
                    </div>
                    <p className="text-xs text-slate-400">
                      {formatMoney(g.current_amount, currency)} من {formatMoney(g.target_amount, currency)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
