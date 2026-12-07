import React, { useMemo, useState } from 'react';
import { Target, Plus, Trash2, AlertTriangle, PiggyBank, Users } from 'lucide-react';
import {
  Budget,
  EXPENSE_CATEGORIES,
  GoalContribution,
  SavingsGoal,
  Transaction,
  formatMoney,
  getCategoryMeta,
} from '../types';

interface BudgetsGoalsViewProps {
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  currency: string;
  onUpsertBudget: (b: Omit<Budget, 'id' | 'user_id'>) => Promise<void>;
  onDeleteBudget: (id: number) => Promise<void>;
  onAddGoal: (g: Omit<SavingsGoal, 'id' | 'user_id'>) => Promise<void>;
  onContributeGoal: (id: number, amount: number, contributorName?: string) => Promise<void>;
  onDeleteGoal: (id: number) => Promise<void>;
  onSelectCategory: (categoryId: string) => void;
  onSelectGoal: (goal: SavingsGoal) => void;
}

export const BudgetsGoalsView: React.FC<BudgetsGoalsViewProps> = ({
  transactions,
  budgets,
  goals,
  currency,
  onUpsertBudget,
  onDeleteBudget,
  onAddGoal,
  onContributeGoal,
  onDeleteGoal,
  onSelectCategory,
  onSelectGoal,
}) => {
  const currentMonth = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const spentByCategory = useMemo(() => {
    const map: Record<string, number> = {};
    for (const t of transactions) {
      if (t.type === 'expense' && t.date.startsWith(currentMonth)) {
        map[t.category] = (map[t.category] || 0) + t.amount;
      }
    }
    return map;
  }, [transactions, currentMonth]);

  // Budget form
  const [bCat, setBCat] = useState('food');
  const [bLimit, setBLimit] = useState('');

  // Goal form
  const [gTitle, setGTitle] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('');
  const [gDeadline, setGDeadline] = useState(`${new Date().getFullYear() + 1}-06-01`);
  const [gShared, setGShared] = useState(true);
  const [depositMap, setDepositMap] = useState<Record<number, string>>({});
  const [contribNameMap, setContribNameMap] = useState<Record<number, string>>({});

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const limit = parseFloat(bLimit);
    if (!limit || limit <= 0) return;
    await onUpsertBudget({
      category: bCat,
      monthly_limit: limit,
      alert_threshold: 0.8,
      month: currentMonth,
    });
    setBLimit('');
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseFloat(gTarget);
    if (!gTitle.trim() || !target || target <= 0) return;
    await onAddGoal({
      title: gTitle.trim(),
      target_amount: target,
      current_amount: parseFloat(gCurrent) || 0,
      deadline: gDeadline,
      color: gShared ? '#f59e0b' : '#10b981',
      is_shared: gShared ? 1 : 0,
    });
    setGTitle('');
    setGTarget('');
    setGCurrent('');
  };

  return (
    <div className="space-y-8">
      {/* Section 1: Monthly Budgets */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white">الميزانيات الشهرية ({currentMonth})</h2>
          <p className="text-sm text-slate-400">
            حدد سقفاً لكل فئة وسيقوم ميزان بتنبيهك عند الوصول إلى 80% أو التجاوز
          </p>
        </div>

        <form
          onSubmit={handleSaveBudget}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[180px]">
            <label className="block text-xs text-slate-400 mb-1.5">الفئة</label>
            <select
              value={bCat}
              onChange={(e) => setBCat(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[160px]">
            <label className="block text-xs text-slate-400 mb-1.5">السقف الشهري ({currency})</label>
            <input
              type="number"
              required
              value={bLimit}
              onChange={(e) => setBLimit(e.target.value)}
              placeholder="مثال: 2000"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            <span>حفظ السقف</span>
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {budgets.map((b) => {
            const meta = getCategoryMeta(b.category);
            const spent = spentByCategory[b.category] || 0;
            const pct = b.monthly_limit > 0 ? (spent / b.monthly_limit) * 100 : 0;
            const over = pct >= 100;
            const warn = pct >= 80 && !over;
            return (
              <div
                key={b.id}
                onClick={() => onSelectCategory(b.category)}
                className={`bg-slate-900 border rounded-2xl p-4 cursor-pointer hover:bg-slate-800/70 transition ${
                  over
                    ? 'border-rose-500/50'
                    : warn
                    ? 'border-amber-500/40'
                    : 'border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: meta.color }} />
                    <span className="font-bold text-white text-sm">{meta.label}</span>
                    {(over || warn) && (
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          over ? 'bg-rose-500/20 text-rose-300' : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" />
                        {over ? 'تجاوز الحد!' : 'اقترب من الحد'}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteBudget(b.id);
                    }}
                    className="text-slate-500 hover:text-rose-400 p-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex justify-between text-xs text-slate-400 mb-2">
                  <span>
                    المصروف: <strong className="text-white">{formatMoney(spent, currency)}</strong>
                  </span>
                  <span>السقف: {formatMoney(b.monthly_limit, currency)}</span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      over ? 'bg-rose-500' : warn ? 'bg-amber-400' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5 text-left">{pct.toFixed(0)}%</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Savings & Shared Family Goals */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
              <Target className="w-6 h-6 text-emerald-400" />
              <span>أهداف الادخار والأهداف العائلية المشتركة</span>
            </h2>
            <p className="text-sm text-slate-400">
              حصالة أهداف فردية أو مشتركة للعائلة (مصيف، عمرة، مدارس، جهاز) بمساهمة كل فرد ونسبة الإنجاز
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['رحلة مصيف العائلة', 'حجة / عمرة مشتركة', 'مصاريف المدارس والجامعات', 'تجهيز وجهاز'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setGTitle(preset);
                  setGShared(true);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-[11px] font-bold text-amber-300"
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleAddGoal}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">اسم الهدف</label>
              <input
                type="text"
                required
                value={gTitle}
                onChange={(e) => setGTitle(e.target.value)}
                placeholder="مثال: مصيف الساحل / عمرة / طوارئ"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">المبلغ المستهدف ({currency})</label>
              <input
                type="number"
                required
                value={gTarget}
                onChange={(e) => setGTarget(e.target.value)}
                placeholder="50000"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">المدخر حالياً</label>
              <input
                type="number"
                value={gCurrent}
                onChange={(e) => setGCurrent(e.target.value)}
                placeholder="0"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="date"
                value={gDeadline}
                onChange={(e) => setGDeadline(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm shrink-0"
              >
                إضافة
              </button>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-300">
            <input
              type="checkbox"
              checked={gShared}
              onChange={(e) => setGShared(e.target.checked)}
              className="w-4 h-4 accent-amber-500 rounded"
            />
            <Users className="w-3.5 h-3.5" />
            <span>هدف عائلي مشترك (يظهر لكل أفراد العائلة ويسجل مساهمة كل فرد باسمه)</span>
          </label>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {goals.map((g) => {
            const pct = g.target_amount > 0 ? Math.min(100, (g.current_amount / g.target_amount) * 100) : 0;
            const remaining = Math.max(0, g.target_amount - g.current_amount);
            let contribs: GoalContribution[] = [];
            try {
              contribs = JSON.parse(g.contributors_json || '[]');
              if (!Array.isArray(contribs)) contribs = [];
            } catch {
              contribs = [];
            }
            const byPerson = new Map<string, number>();
            for (const c of contribs) {
              byPerson.set(c.name, (byPerson.get(c.name) || 0) + Number(c.amount || 0));
            }
            return (
              <div
                key={g.id}
                onClick={() => onSelectGoal(g)}
                className="bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-white text-base">{g.title}</h3>
                        {Boolean(g.is_shared) && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-[10px] font-extrabold text-amber-300 flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            مشترك للعائلة
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">الموعد المستهدف: {g.deadline}</p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteGoal(g.id);
                      }}
                      className="text-slate-500 hover:text-rose-400 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex justify-between text-xs mt-3 mb-1.5">
                    <span className="text-emerald-400 font-bold">{pct.toFixed(1)}%</span>
                    <span className="text-slate-400">متبقي: {formatMoney(remaining, currency)}</span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${g.is_shared ? 'bg-amber-400' : 'bg-emerald-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-300 mt-2">
                    {formatMoney(g.current_amount, currency)} / {formatMoney(g.target_amount, currency)}
                  </p>

                  {byPerson.size > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-800/70 flex flex-wrap gap-1.5">
                      {Array.from(byPerson.entries()).map(([person, amt]) => (
                        <span
                          key={person}
                          className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-bold text-slate-300"
                        >
                          {person}: <strong className="text-emerald-300">{formatMoney(amt, currency)}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick deposit with contributor attribution */}
                <div
                  className="space-y-2 pt-3 border-t border-slate-800"
                  onClick={(e) => e.stopPropagation()}
                >
                  {Boolean(g.is_shared) && (
                    <input
                      type="text"
                      placeholder="اسم المساهم (اختياري — مثال: أحمد / الزوجة)..."
                      value={contribNameMap[g.id] || ''}
                      onChange={(e) => setContribNameMap({ ...contribNameMap, [g.id]: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white outline-none"
                    />
                  )}
                  <div className="flex gap-2">
                    <input
                      type="number"
                      placeholder="إيداع مساهمة..."
                      value={depositMap[g.id] || ''}
                      onChange={(e) => setDepositMap({ ...depositMap, [g.id]: e.target.value })}
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                    <button
                      onClick={async () => {
                        const val = parseFloat(depositMap[g.id] || '');
                        if (!val || val <= 0) return;
                        await onContributeGoal(g.id, val, contribNameMap[g.id]);
                        setDepositMap({ ...depositMap, [g.id]: '' });
                      }}
                      className="px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1 transition"
                    >
                      <PiggyBank className="w-3.5 h-3.5" />
                      <span>مساهمة</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
