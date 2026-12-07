import React, { useMemo, useState } from 'react';
import { TrendingUp, Plus, Trash2, RefreshCw } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { ASSET_TYPE_LABELS, AssetType, Investment, formatMoney } from '../types';

interface InvestmentsViewProps {
  investments: Investment[];
  currency: string;
  onAdd: (inv: Omit<Investment, 'id' | 'user_id' | 'updated_at'>) => Promise<void>;
  onUpdatePrice: (id: number, price: number) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onSelectInvestment: (inv: Investment) => void;
}

export const InvestmentsView: React.FC<InvestmentsViewProps> = ({
  investments,
  currency,
  onAdd,
  onUpdatePrice,
  onDelete,
  onSelectInvestment,
}) => {
  const [name, setName] = useState('');
  const [assetType, setAssetType] = useState<AssetType>('gold');
  const [quantity, setQuantity] = useState('1');
  const [buyPrice, setBuyPrice] = useState('');
  const [currentPrice, setCurrentPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [priceEdits, setPriceEdits] = useState<Record<number, string>>({});

  const summary = useMemo(() => {
    const cost = investments.reduce((s, i) => s + i.quantity * i.buy_price, 0);
    const value = investments.reduce((s, i) => s + i.quantity * i.current_price, 0);
    const profit = value - cost;
    const roi = cost > 0 ? (profit / cost) * 100 : 0;

    const byType: Record<string, number> = {};
    for (const inv of investments) {
      byType[inv.asset_type] = (byType[inv.asset_type] || 0) + inv.quantity * inv.current_price;
    }
    const pie = Object.entries(byType).map(([type, val]) => ({
      name: ASSET_TYPE_LABELS[type as AssetType]?.label || type,
      value: val,
      color: ASSET_TYPE_LABELS[type as AssetType]?.color || '#64748b',
    }));

    return { cost, value, profit, roi, pie };
  }, [investments]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = parseFloat(quantity);
    const bp = parseFloat(buyPrice);
    const cp = parseFloat(currentPrice || buyPrice);
    if (!name.trim() || !q || !bp) return;
    await onAdd({
      name: name.trim(),
      asset_type: assetType,
      quantity: q,
      buy_price: bp,
      current_price: cp,
      notes: notes.trim(),
    });
    setName('');
    setQuantity('1');
    setBuyPrice('');
    setCurrentPrice('');
    setNotes('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
          <TrendingUp className="w-6 h-6 text-amber-400" />
          <span>محفظة الاستثمار والأصول</span>
        </h2>
        <p className="text-sm text-slate-400">تابع الذهب، الأسهم، الشهادات، والعملات وحساب الربح والخسارة</p>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <p className="text-xs text-slate-400 mb-1">القيمة الحالية للمحفظة</p>
          <p className="text-2xl font-extrabold text-white">{formatMoney(summary.value, currency)}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <p className="text-xs text-slate-400 mb-1">إجمالي تكلفة الشراء</p>
          <p className="text-2xl font-extrabold text-slate-200">{formatMoney(summary.cost, currency)}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <p className="text-xs text-slate-400 mb-1">صافي الربح / الخسارة</p>
          <p
            className={`text-2xl font-extrabold ${
              summary.profit >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {summary.profit >= 0 ? '+' : ''}
            {formatMoney(summary.profit, currency)} ({summary.roi.toFixed(1)}%)
          </p>
        </div>
      </div>

      {/* Add Asset Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
      >
        <div className="lg:col-span-2">
          <label className="block text-xs text-slate-400 mb-1.5">اسم الأصل / الاستثمار</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثال: سبيكة ذهب عيار 24"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">النوع</label>
          <select
            value={assetType}
            onChange={(e) => setAssetType(e.target.value as AssetType)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          >
            {Object.entries(ASSET_TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">الكمية / الوحدات</label>
          <input
            type="number"
            step="0.001"
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">سعر الشراء</label>
          <input
            type="number"
            step="0.01"
            required
            value={buyPrice}
            onChange={(e) => setBuyPrice(e.target.value)}
            placeholder="0"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1.5">السعر الحالي</label>
          <input
            type="number"
            step="0.01"
            value={currentPrice}
            onChange={(e) => setCurrentPrice(e.target.value)}
            placeholder="نفس الشراء"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
          />
        </div>
        <div className="md:col-span-3 lg:col-span-6 flex justify-end">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة للمحفظة</span>
          </button>
        </div>
      </form>

      {/* Assets list + Allocation chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {investments.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-500 text-sm">
              لم تضف أي استثمارات بعد.
            </div>
          ) : (
            investments.map((inv) => {
              const cost = inv.quantity * inv.buy_price;
              const val = inv.quantity * inv.current_price;
              const diff = val - cost;
              const pct = cost > 0 ? (diff / cost) * 100 : 0;
              const typeMeta = ASSET_TYPE_LABELS[inv.asset_type];
              return (
                <div
                  key={inv.id}
                  onClick={() => onSelectInvestment(inv)}
                  className="bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 cursor-pointer transition"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="text-[11px] font-bold px-2 py-0.5 rounded-lg"
                        style={{ backgroundColor: `${typeMeta.color}22`, color: typeMeta.color }}
                      >
                        {typeMeta.label}
                      </span>
                      <h3 className="font-bold text-white text-sm">{inv.name}</h3>
                    </div>
                    <p className="text-xs text-slate-400">
                      الكمية: {inv.quantity} • شراء: {formatMoney(inv.buy_price, currency)} • حالي:{' '}
                      {formatMoney(inv.current_price, currency)}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-left">
                      <p className="text-sm font-extrabold text-white">{formatMoney(val, currency)}</p>
                      <p className={`text-xs font-bold ${diff >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {diff >= 0 ? '+' : ''}
                        {formatMoney(diff, currency)} ({pct.toFixed(1)}%)
                      </p>
                    </div>

                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="تحديث السعر"
                        value={priceEdits[inv.id] || ''}
                        onChange={(e) => setPriceEdits({ ...priceEdits, [inv.id]: e.target.value })}
                        className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white outline-none"
                      />
                      <button
                        onClick={async () => {
                          const p = parseFloat(priceEdits[inv.id] || '');
                          if (!p || p <= 0) return;
                          await onUpdatePrice(inv.id, p);
                          setPriceEdits({ ...priceEdits, [inv.id]: '' });
                        }}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-emerald-500/20 text-emerald-400"
                        title="تحديث السعر الحالي"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDelete(inv.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400"
                        title="حذف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Allocation Chart */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
          <h3 className="text-base font-bold text-white mb-4">توزيع الأصول</h3>
          {summary.pie.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-slate-500 text-xs">
              لا توجد بيانات للعرض
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={summary.pie}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={4}
                  >
                    {summary.pie.map((entry, idx) => (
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
          )}
          <div className="space-y-2 mt-3">
            {summary.pie.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
                <span className="font-bold text-white">{formatMoney(item.value, currency)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
