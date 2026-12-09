import React, { useState } from 'react';
import {
  X,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Info,
  PiggyBank,
  RefreshCw,
  Calendar,
  Tag,
  TrendingUp,
  Bell,
  ArrowRight,
} from 'lucide-react';
import {
  ASSET_TYPE_LABELS,
  Investment,
  SavingsGoal,
  Transaction,
  formatMoney,
  getCategoryMeta,
} from '../types';
import { CategoryConsumption, ConsumptionAlert, ConsumptionAnalytics } from '../lib/alertsEngine';
import { generateAndShareReceiptCard } from '../lib/receiptCard';

export type DrawerPayload =
  | { kind: 'kpi'; metric: 'net' | 'income' | 'expense' }
  | { kind: 'category'; categoryId: string }
  | { kind: 'transaction'; transaction: Transaction }
  | { kind: 'goal'; goal: SavingsGoal }
  | { kind: 'investment'; investment: Investment }
  | { kind: 'alerts' };

interface DetailDrawerProps {
  payload: DrawerPayload | null;
  onClose: () => void;
  analytics: ConsumptionAnalytics;
  transactions: Transaction[];
  currency: string;
  onSelectPayload: (next: DrawerPayload) => void;
  onDeleteTransaction: (id: number) => Promise<void>;
  onUpsertBudget: (catId: string, limit: number) => Promise<void>;
  onContributeGoal: (id: number, amount: number) => Promise<void>;
  onUpdateInvestmentPrice: (id: number, price: number) => Promise<void>;
}

export const DetailDrawer: React.FC<DetailDrawerProps> = ({
  payload,
  onClose,
  analytics,
  transactions,
  currency,
  onSelectPayload,
  onDeleteTransaction,
  onUpsertBudget,
  onContributeGoal,
  onUpdateInvestmentPrice,
}) => {
  const [quickInput, setQuickInput] = useState('');
  if (!payload) return null;

  const renderSeverityIcon = (sev: ConsumptionAlert['severity']) => {
    if (sev === 'critical') return <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />;
    if (sev === 'warning') return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />;
    if (sev === 'success') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
    return <Info className="w-4 h-4 text-blue-400 shrink-0" />;
  };

  const severityClasses: Record<ConsumptionAlert['severity'], string> = {
    critical: 'bg-rose-500/10 border-rose-500/35 text-rose-200',
    warning: 'bg-amber-500/10 border-amber-500/35 text-amber-200',
    success: 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200',
    info: 'bg-blue-500/10 border-blue-500/35 text-blue-200',
  };

  let headerTitle = 'التفاصيل';
  let content: React.ReactNode = null;

  if (payload.kind === 'alerts') {
    headerTitle = `مركز تنبيهات الاستهلاك (${analytics.alerts.length})`;
    content = (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-[11px] text-slate-400">معدل الصرف اليومي</p>
            <p className="text-lg font-extrabold text-white mt-0.5">
              {formatMoney(analytics.dailyBurnRate, currency)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-[11px] text-slate-400">التوقع لنهاية الشهر</p>
            <p className="text-lg font-extrabold text-amber-400 mt-0.5">
              {formatMoney(analytics.projectedMonthExpense, currency)}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {analytics.alerts.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">
              لا توجد تنبيهات حالياً — وضعك المالي مستقر!
            </p>
          ) : (
            analytics.alerts.map((al) => (
              <div
                key={al.id}
                onClick={() => {
                  if (al.categoryId) {
                    onSelectPayload({ kind: 'category', categoryId: al.categoryId });
                  } else if (al.transactionId) {
                    const tx = transactions.find((t) => t.id === al.transactionId);
                    if (tx) onSelectPayload({ kind: 'transaction', transaction: tx });
                  }
                }}
                className={`p-4 rounded-2xl border transition ${severityClasses[al.severity]} ${
                  al.categoryId || al.transactionId ? 'cursor-pointer hover:brightness-110' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="font-bold text-sm flex items-center gap-2">
                    {renderSeverityIcon(al.severity)}
                    {al.title}
                  </span>
                  {al.metric && (
                    <span className="text-xs font-extrabold px-2 py-0.5 rounded-lg bg-slate-950/60 shrink-0">
                      {al.metric}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-relaxed opacity-90">{al.message}</p>
                {(al.categoryId || al.transactionId) && (
                  <p className="text-[11px] mt-2 font-bold underline opacity-80">
                    اضغط لعرض التفاصيل الكاملة ←
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    );
  } else if (payload.kind === 'kpi') {
    const monthTx = transactions.filter((t) => t.date.startsWith(analytics.month));
    const list =
      payload.metric === 'income'
        ? monthTx.filter((t) => t.type === 'income')
        : payload.metric === 'expense'
        ? monthTx.filter((t) => t.type === 'expense')
        : monthTx;

    headerTitle =
      payload.metric === 'income'
        ? 'تفاصيل الدخل الشهري'
        : payload.metric === 'expense'
        ? 'تفاصيل المصاريف الشهرية'
        : 'تفاصيل صافي الرصيد الشهري';

    content = (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs text-slate-400">الإجمالي</p>
            <p
              className={`text-xl font-extrabold mt-1 ${
                payload.metric === 'income'
                  ? 'text-emerald-400'
                  : payload.metric === 'expense'
                  ? 'text-rose-400'
                  : 'text-white'
              }`}
            >
              {formatMoney(
                payload.metric === 'income'
                  ? analytics.totalIncome
                  : payload.metric === 'expense'
                  ? analytics.totalExpense
                  : analytics.netBalance,
                currency
              )}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs text-slate-400">عدد المعاملات</p>
            <p className="text-xl font-extrabold text-white mt-1">{list.length} معاملة</p>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-400">المعاملات المسجلة (اضغط على أي معاملة للتفاصيل):</h4>
          {list.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">لا توجد معاملات هذا الشهر.</p>
          ) : (
            list.map((tx) => {
              const meta = getCategoryMeta(tx.category);
              return (
                <button
                  key={tx.id}
                  onClick={() => onSelectPayload({ kind: 'transaction', transaction: tx })}
                  className="w-full text-right flex items-center justify-between p-3 rounded-xl bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 transition"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{tx.description}</p>
                    <p className="text-xs text-slate-400">
                      {meta.label} • {tx.date}
                    </p>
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
            })
          )}
        </div>
      </div>
    );
  } else if (payload.kind === 'category') {
    const cat: CategoryConsumption | undefined = analytics.categories.find(
      (c) => c.categoryId === payload.categoryId
    );
    const meta = getCategoryMeta(payload.categoryId);
    headerTitle = `تفاصيل بند: ${meta.label}`;
    const spent = cat?.spent ?? 0;
    const limit = cat?.budgetLimit ?? null;
    const dailyAllowance =
      limit !== null && analytics.daysRemaining > 0
        ? Math.max(0, (limit - spent) / analytics.daysRemaining)
        : null;

    content = (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs text-slate-400">المصروف هذا الشهر</p>
            <p className="text-xl font-extrabold text-rose-400 mt-1">
              {formatMoney(spent, currency)}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {(cat?.sharePct ?? 0).toFixed(1)}% من إجمالي المصاريف
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs text-slate-400">المتاح يومياً لآخر الشهر</p>
            <p className="text-xl font-extrabold text-emerald-400 mt-1">
              {dailyAllowance !== null ? formatMoney(dailyAllowance, currency) : 'غير محدد'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              متبقي {analytics.daysRemaining} يوم في الشهر
            </p>
          </div>
        </div>

        {/* Quick Budget Limit Editor */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
          <p className="text-xs font-bold text-slate-300">
            السقف الشهري لهذا البند: {limit !== null ? formatMoney(limit, currency) : 'غير محدد بعد'}
          </p>
          <div className="flex gap-2">
            <input
              type="number"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder="تعديل أو تحديد السقف الشهري..."
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
            />
            <button
              onClick={async () => {
                const v = parseFloat(quickInput);
                if (!v || v <= 0) return;
                await onUpsertBudget(payload.categoryId, v);
                setQuickInput('');
              }}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
            >
              حفظ السقف
            </button>
          </div>
        </div>

        {/* Category Transactions */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-400">
            المعاملات داخل "{meta.label}" ({cat?.transactions.length ?? 0}):
          </h4>
          {!cat || cat.transactions.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">لا توجد معاملات مسجلة في هذا البند.</p>
          ) : (
            cat.transactions.map((tx) => (
              <button
                key={tx.id}
                onClick={() => onSelectPayload({ kind: 'transaction', transaction: tx })}
                className="w-full text-right flex items-center justify-between p-3 rounded-xl bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 transition"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{tx.description}</p>
                  <p className="text-xs text-slate-400">{tx.date}</p>
                </div>
                <span className="text-sm font-extrabold text-rose-400 shrink-0">
                  -{formatMoney(tx.amount, currency)}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    );
  } else if (payload.kind === 'transaction') {
    const tx = payload.transaction;
    const meta = getCategoryMeta(tx.category);
    const pctOfMonth =
      tx.type === 'expense' && analytics.totalExpense > 0
        ? (tx.amount / analytics.totalExpense) * 100
        : 0;
    headerTitle = 'تفاصيل المعاملة';
    content = (
      <div className="space-y-5">
        <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 text-center">
          <span
            className="inline-block text-xs font-bold px-3 py-1 rounded-full mb-2"
            style={{ backgroundColor: `${meta.color}22`, color: meta.color }}
          >
            {meta.label}
          </span>
          <p
            className={`text-3xl font-extrabold ${
              tx.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {tx.type === 'income' ? '+' : '-'}
            {formatMoney(tx.amount, currency)}
          </p>
          <p className="text-sm text-slate-200 font-semibold mt-2">{tx.description}</p>
        </div>

        <div className="space-y-2.5 text-sm">
          <div className="flex justify-between p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 flex items-center gap-2">
              <Calendar className="w-4 h-4" /> التاريخ
            </span>
            <span className="font-bold text-white">{tx.date}</span>
          </div>
          <div className="flex justify-between p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-slate-400 flex items-center gap-2">
              <Tag className="w-4 h-4" /> مصدر التسجيل
            </span>
            <span className="font-bold text-white">
              {tx.source === 'nlp'
                ? 'كلام طبيعي ذكي'
                : tx.source === 'ocr'
                ? 'قراءة فاتورة (OCR)'
                : 'إدخال يدوي'}
            </span>
          </div>
          {tx.type === 'expense' && (
            <div className="flex justify-between p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <span className="text-slate-400">نسبتها من مصاريف الشهر</span>
              <span className="font-bold text-amber-400">{pctOfMonth.toFixed(1)}%</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => generateAndShareReceiptCard({ tx, currency })}
            className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
          >
            إصدار إيصال رقمي للواتساب (صورة PNG)
          </button>
          {tx.type === 'expense' && (
            <button
              onClick={() => onSelectPayload({ kind: 'category', categoryId: tx.category })}
              className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition"
            >
              عرض كل بند "{meta.label}"
            </button>
          )}
          <button
            onClick={async () => {
              await onDeleteTransaction(tx.id);
              onClose();
            }}
            className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5 transition"
          >
            <Trash2 className="w-4 h-4" />
            <span>حذف</span>
          </button>
        </div>
      </div>
    );
  } else if (payload.kind === 'goal') {
    const g = payload.goal;
    const pct = g.target_amount > 0 ? Math.min(100, (g.current_amount / g.target_amount) * 100) : 0;
    const remaining = Math.max(0, g.target_amount - g.current_amount);
    const monthsLeft = Math.max(
      1,
      Math.ceil((new Date(g.deadline).getTime() - Date.now()) / (1000 * 60 * 60 * 24 * 30))
    );
    const neededPerMonth = remaining / monthsLeft;

    headerTitle = `تفاصيل هدف: ${g.title}`;
    content = (
      <div className="space-y-5">
        <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-sm font-bold text-white">{g.title}</span>
            <span className="text-sm font-extrabold text-emerald-400">{pct.toFixed(1)}%</span>
          </div>
          <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-slate-400">
            تم ادخار <strong className="text-white">{formatMoney(g.current_amount, currency)}</strong> من أصل{' '}
            <strong className="text-white">{formatMoney(g.target_amount, currency)}</strong>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs text-slate-400">المبلغ المتبقي</p>
            <p className="text-lg font-extrabold text-white mt-1">{formatMoney(remaining, currency)}</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-xs text-slate-400">المطلوب شهرياً</p>
            <p className="text-lg font-extrabold text-emerald-400 mt-1">
              {formatMoney(neededPerMonth, currency)}
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
          <p className="text-xs font-bold text-slate-300">إيداع مبلغ جديد في هذا الهدف:</p>
          <div className="flex gap-2">
            <input
              type="number"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder={`المبلغ (${currency})`}
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
            />
            <button
              onClick={async () => {
                const v = parseFloat(quickInput);
                if (!v || v <= 0) return;
                await onContributeGoal(g.id, v);
                setQuickInput('');
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
            >
              <PiggyBank className="w-4 h-4" />
              <span>إيداع</span>
            </button>
          </div>
        </div>
      </div>
    );
  } else if (payload.kind === 'investment') {
    const inv = payload.investment;
    const cost = inv.quantity * inv.buy_price;
    const val = inv.quantity * inv.current_price;
    const profit = val - cost;
    const roi = cost > 0 ? (profit / cost) * 100 : 0;
    const typeMeta = ASSET_TYPE_LABELS[inv.asset_type];

    headerTitle = `تفاصيل الأصل: ${inv.name}`;
    content = (
      <div className="space-y-5">
        <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 text-center">
          <span
            className="inline-block text-xs font-bold px-3 py-1 rounded-full mb-2"
            style={{ backgroundColor: `${typeMeta.color}22`, color: typeMeta.color }}
          >
            {typeMeta.label}
          </span>
          <p className="text-3xl font-extrabold text-white">{formatMoney(val, currency)}</p>
          <p className={`text-sm font-bold mt-1 ${profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {profit >= 0 ? '+' : ''}
            {formatMoney(profit, currency)} ({roi.toFixed(1)}%)
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-slate-400">الكمية</p>
            <p className="text-base font-bold text-white mt-0.5">{inv.quantity}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-slate-400">سعر الشراء للوحدة</p>
            <p className="text-base font-bold text-white mt-0.5">{formatMoney(inv.buy_price, currency)}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-slate-400">السعر الحالي للوحدة</p>
            <p className="text-base font-bold text-emerald-400 mt-0.5">
              {formatMoney(inv.current_price, currency)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
            <p className="text-slate-400">تكلفة الشراء الكلية</p>
            <p className="text-base font-bold text-white mt-0.5">{formatMoney(cost, currency)}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
          <p className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <span>تحديث السعر الحالي للوحدة:</span>
          </p>
          <div className="flex gap-2">
            <input
              type="number"
              step="0.01"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder={`السعر الجديد (${currency})`}
              className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
            />
            <button
              onClick={async () => {
                const v = parseFloat(quickInput);
                if (!v || v <= 0) return;
                await onUpdateInvestmentPrice(inv.id, v);
                setQuickInput('');
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>تحديث</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-slate-900 border-r border-slate-800 h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-4 border-b border-slate-800 bg-slate-950/90 safe-top-header shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-extrabold flex items-center gap-1.5 transition shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
            <span>رجوع</span>
          </button>
          <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5 truncate">
            {payload.kind === 'alerts' && <Bell className="w-4 h-4 text-amber-400 shrink-0" />}
            <span className="truncate">{headerTitle}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 pb-6">{content}</div>
        <div className="p-3 border-t border-slate-800 bg-slate-950/90 safe-bottom-nav shrink-0 lg:hidden">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold transition"
          >
            إغلاق والعودة
          </button>
        </div>
      </div>
    </div>
  );
};
