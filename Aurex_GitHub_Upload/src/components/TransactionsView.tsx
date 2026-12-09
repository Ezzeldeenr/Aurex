import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2, Download, Filter } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  Transaction,
  TransactionType,
  formatMoney,
  getCategoryMeta,
} from '../types';

interface TransactionsViewProps {
  transactions: Transaction[];
  currency: string;
  onAdd: (tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onSelectTransaction: (tx: Transaction) => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  transactions,
  currency,
  onAdd,
  onDelete,
  onSelectTransaction,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [visibleCount, setVisibleCount] = useState(50);
  const [showForm, setShowForm] = useState(false);

  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('food');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));

  const categoriesForType = type === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const catLabel = getCategoryMeta(t.category).label.toLowerCase();
        if (!t.description.toLowerCase().includes(q) && !catLabel.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, typeFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!num || num <= 0) return;
    await onAdd({
      type,
      amount: num,
      category,
      description: description.trim() || getCategoryMeta(category).label,
      date,
      source: 'manual',
    });
    setAmount('');
    setDescription('');
    setShowForm(false);
  };

  const handleExportCsv = () => {
    const header = 'التاريخ,النوع,الفئة,الوصف,المبلغ,المصدر\n';
    const rows = filtered
      .map(
        (t) =>
          `${t.date},${t.type === 'income' ? 'دخل' : 'مصروف'},"${getCategoryMeta(t.category).label}","${t.description.replace(/"/g, '""')}",${t.amount},${t.source}`
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mizan-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white">سجل المعاملات</h2>
          <p className="text-sm text-slate-400">إدارة كل المصاريف والدخل وتصدير التقارير</p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportCsv}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold flex items-center gap-2 transition"
          >
            <Download className="w-4 h-4" />
            <span>تصدير Excel/CSV</span>
          </button>
          <button
            onClick={() => setShowForm(!showForm)}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold flex items-center gap-2 transition"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة معاملة</span>
          </button>
        </div>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4"
        >
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">النوع</label>
            <select
              value={type}
              onChange={(e) => {
                const next = e.target.value as TransactionType;
                setType(next);
                setCategory(next === 'expense' ? 'food' : 'salary');
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            >
              <option value="expense">مصروف</option>
              <option value="income">دخل</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">المبلغ ({currency})</label>
            <input
              type="number"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">الفئة</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            >
              {categoriesForType.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">التاريخ</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">الوصف</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="مثال: فاتورة الكهرباء"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            />
          </div>

          <div className="md:col-span-2 lg:col-span-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-sm font-semibold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-6 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold"
            >
              حفظ المعاملة
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالوصف أو الفئة..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-sm text-white outline-none focus:border-emerald-500"
          />
        </div>
        <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 p-1 rounded-xl">
          <Filter className="w-4 h-4 text-slate-400 mx-2" />
          {(['all', 'expense', 'income'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setTypeFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                typeFilter === f
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {f === 'all' ? 'الكل' : f === 'expense' ? 'مصاريف' : 'دخل'}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-950/70 text-slate-400 text-xs">
              <tr>
                <th className="py-3.5 px-4">التاريخ</th>
                <th className="py-3.5 px-4">الوصف</th>
                <th className="py-3.5 px-4">الفئة</th>
                <th className="py-3.5 px-4">المصدر</th>
                <th className="py-3.5 px-4">المبلغ</th>
                <th className="py-3.5 px-4 text-center">حذف</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    لا توجد معاملات مطابقة للبحث.
                  </td>
                </tr>
              ) : (
                filtered.slice(0, visibleCount).map((tx) => {
                  const meta = getCategoryMeta(tx.category);
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => onSelectTransaction(tx)}
                      className="hover:bg-slate-800/60 transition cursor-pointer"
                    >
                      <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">{tx.date}</td>
                      <td className="py-3.5 px-4 font-semibold text-white">{tx.description}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold"
                          style={{ backgroundColor: `${meta.color}22`, color: meta.color }}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-400">
                        {tx.source === 'nlp'
                          ? 'كلام طبيعي'
                          : tx.source === 'ocr'
                          ? 'فاتورة OCR'
                          : 'يدوي'}
                      </td>
                      <td
                        className={`py-3.5 px-4 font-extrabold whitespace-nowrap ${
                          tx.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatMoney(tx.amount, currency)}
                      </td>
                      <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => onDelete(tx.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          title="حذف المعاملة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > visibleCount && (
          <div className="p-3.5 border-t border-slate-800 text-center">
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + 50)}
              className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-extrabold text-amber-300 transition"
            >
              عرض 50 حركة إضافية (معروض {visibleCount} من {filtered.length})
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
