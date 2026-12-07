import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Plus, Trash2, AlertTriangle } from 'lucide-react';
import {
  OBLIGATION_TYPE_LABELS,
  Obligation,
  ObligationType,
  formatMoney,
} from '../types';

interface ObligationsViewProps {
  obligations: Obligation[];
  currency: string;
  onAdd: (o: Omit<Obligation, 'id' | 'user_id' | 'status'>) => Promise<void>;
  onMarkPaid: (id: number) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

export const ObligationsView: React.FC<ObligationsViewProps> = ({
  obligations,
  currency,
  onAdd,
  onMarkPaid,
  onDelete,
}) => {
  const [filter, setFilter] = useState<'all' | ObligationType>('all');
  const [title, setTitle] = useState('');
  const [obType, setObType] = useState<ObligationType>('installment');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [entity, setEntity] = useState('');
  const [months, setMonths] = useState('1');

  const summary = useMemo(() => {
    const pending = obligations.filter((o) => o.status === 'pending');
    const owedByMe = pending
      .filter((o) => o.obligation_type !== 'owed_to_me')
      .reduce((s, o) => s + o.amount, 0);
    const owedToMe = pending
      .filter((o) => o.obligation_type === 'owed_to_me')
      .reduce((s, o) => s + o.amount, 0);
    return { pendingCount: pending.length, owedByMe, owedToMe };
  }, [obligations]);

  const filtered = useMemo(
    () => obligations.filter((o) => (filter === 'all' ? true : o.obligation_type === filter)),
    [obligations, filter]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (!title.trim() || !amt || amt <= 0) return;
    await onAdd({
      title: title.trim(),
      obligation_type: obType,
      amount: amt,
      due_date: dueDate,
      person_or_entity: entity.trim(),
      remaining_months: Math.max(1, parseInt(months, 10) || 1),
      notes: '',
    });
    setTitle('');
    setAmount('');
    setEntity('');
    setMonths('1');
  };

  const getDaysUntil = (dateStr: string) => {
    const diff = new Date(dateStr).getTime() - new Date().setHours(0, 0, 0, 0);
    return Math.ceil(diff / 86400000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
          <CalendarClock className="w-6 h-6 text-purple-400" />
          <span>الأقساط والجمعيات والالتزامات والديون</span>
        </h2>
        <p className="text-sm text-slate-400">
          تابع كل أقساطك الشهرية، الفواتير الثابتة، والفلوس اللي ليك أو عليك مع تسجيل تلقائي عند السداد
        </p>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <p className="text-xs text-slate-400">التزامات وأقساط مستحقة عليك</p>
          <p className="text-2xl font-extrabold text-rose-400 mt-1">
            {formatMoney(summary.owedByMe, currency)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <p className="text-xs text-slate-400">مستحقات ليك عند الآخرين</p>
          <p className="text-2xl font-extrabold text-emerald-400 mt-1">
            {formatMoney(summary.owedToMe, currency)}
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <p className="text-xs text-slate-400">إجمالي البنود النشطة</p>
          <p className="text-2xl font-extrabold text-white mt-1">{summary.pendingCount} بند</p>
        </div>
      </div>

      {/* Add Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
      >
        <div className="lg:col-span-2">
          <label className="block text-xs text-slate-400 mb-1.5">العنوان</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: قسط شقة / جمعية / سلفة"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">النوع</label>
          <select
            value={obType}
            onChange={(e) => setObType(e.target.value as ObligationType)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          >
            {Object.entries(OBLIGATION_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">المبلغ ({currency})</label>
          <input
            type="number"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="1500"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">تاريخ الاستحقاق</label>
          <input
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">أقساط متبقية (شهور)</label>
          <input
            type="number"
            min="1"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div className="md:col-span-3 lg:col-span-6 flex flex-wrap items-center justify-between gap-3">
          <input
            type="text"
            value={entity}
            onChange={(e) => setEntity(e.target.value)}
            placeholder="الجهة أو الشخص (اختياري)..."
            className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white outline-none"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة التزام</span>
          </button>
        </div>
      </form>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setFilter('all')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
            filter === 'all' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-800'
          }`}
        >
          الكل
        </button>
        {Object.entries(OBLIGATION_TYPE_LABELS).map(([k, v]) => (
          <button
            key={k}
            onClick={() => setFilter(k as ObligationType)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
              filter === k ? 'bg-emerald-500 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-800'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-500 text-sm">
            لا توجد التزامات مسجلة في هذا القسم.
          </div>
        ) : (
          filtered.map((o) => {
            const meta = OBLIGATION_TYPE_LABELS[o.obligation_type];
            const days = getDaysUntil(o.due_date);
            const isPaid = o.status === 'paid';
            const urgent = !isPaid && days <= 5;

            return (
              <div
                key={o.id}
                className={`bg-slate-900 border rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 ${
                  isPaid
                    ? 'border-slate-800 opacity-60'
                    : urgent
                    ? 'border-amber-500/50'
                    : 'border-slate-800'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span
                      className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg"
                      style={{ backgroundColor: `${meta.color}22`, color: meta.color }}
                    >
                      {meta.label}
                    </span>
                    <h3 className="font-bold text-white text-sm">{o.title}</h3>
                    {urgent && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                        <AlertTriangle className="w-3 h-3" />
                        {days < 0 ? `متأخر ${Math.abs(days)} يوم` : days === 0 ? 'مستحق اليوم!' : `خلال ${days} أيام`}
                      </span>
                    )}
                    {isPaid && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                        تم السداد ✓
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    الاستحقاق: {o.due_date} {o.person_or_entity ? `• ${o.person_or_entity}` : ''}{' '}
                    {o.remaining_months > 1 ? `• متبقي ${o.remaining_months} شهور` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`text-base font-extrabold ${
                      o.obligation_type === 'owed_to_me' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatMoney(o.amount, currency)}
                  </span>
                  {!isPaid && (
                    <button
                      onClick={() => onMarkPaid(o.id)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{o.obligation_type === 'owed_to_me' ? 'تم التحصيل' : 'تم السداد'}</span>
                    </button>
                  )}
                  <button
                    onClick={() => onDelete(o.id)}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
