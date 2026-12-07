import React, { useMemo, useState } from 'react';
import { Wallet as WalletIcon, Plus, ArrowLeftRight, Trash2, CreditCard, Pencil, PlusCircle, Eye, EyeOff } from 'lucide-react';
import {
  Transaction,
  WALLET_TYPE_LABELS,
  Wallet,
  WalletType,
  formatMoney,
} from '../types';

interface WalletsViewProps {
  wallets: Wallet[];
  transactions: Transaction[];
  currency: string;
  onAddWallet: (w: Omit<Wallet, 'id' | 'user_id' | 'is_default'>) => Promise<void>;
  onTransfer: (fromId: number, toId: number, amount: number) => Promise<void>;
  onUpdateBalance: (id: number, amount: number, mode: 'set' | 'add') => Promise<void>;
  onDeleteWallet: (id: number) => Promise<void>;
  onSelectTransaction: (tx: Transaction) => void;
  privacyMode: boolean;
  onTogglePrivacy: () => void;
}

export const WalletsView: React.FC<WalletsViewProps> = ({
  wallets,
  transactions,
  currency,
  onAddWallet,
  onTransfer,
  onUpdateBalance,
  onDeleteWallet,
  onSelectTransaction,
  privacyMode,
  onTogglePrivacy,
}) => {
  const [selectedWalletId, setSelectedWalletId] = useState<number | null>(null);
  const [balanceEditor, setBalanceEditor] = useState<{ id: number; mode: 'set' | 'add'; value: string } | null>(null);

  // Add wallet form
  const [name, setName] = useState('');
  const [walletType, setWalletType] = useState<WalletType>('bank');
  const [balance, setBalance] = useState('');

  // Transfer form
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [transferAmount, setTransferAmount] = useState('');

  const totalBalance = useMemo(() => wallets.reduce((s, w) => s + w.balance, 0), [wallets]);

  const activeWallet = useMemo(
    () => wallets.find((w) => w.id === selectedWalletId) || null,
    [wallets, selectedWalletId]
  );

  const walletTransactions = useMemo(() => {
    if (!selectedWalletId) return [];
    return transactions.filter((t) => t.wallet_id === selectedWalletId);
  }, [transactions, selectedWalletId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAddWallet({
      name: name.trim(),
      wallet_type: walletType,
      balance: parseFloat(balance) || 0,
      color: '#10b981',
    });
    setName('');
    setBalance('');
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = Number(fromId);
    const t = Number(toId);
    const amt = parseFloat(transferAmount);
    if (!f || !t || f === t || !amt || amt <= 0) return;
    await onTransfer(f, t, amt);
    setTransferAmount('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <WalletIcon className="w-6 h-6 text-emerald-400" />
            <span>المحافظ والحسابات المتعددة</span>
          </h2>
          <p className="text-sm text-slate-400">
            إدارة الكاش، الحسابات البنكية، إنستا باي، فودافون كاش، والتحويل بينهم بسهولة
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onTogglePrivacy}
            className={`px-4 py-3 rounded-2xl border text-xs font-extrabold flex items-center gap-2 transition ${
              privacyMode
                ? 'bg-rose-500/20 hover:bg-rose-500/30 border-rose-500/50 text-rose-300'
                : 'bg-slate-900 hover:bg-slate-800 border-amber-500/40 text-amber-300'
            }`}
          >
            {privacyMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>{privacyMode ? 'إظهار الأرصدة' : 'إخفاء الأرصدة'}</span>
          </button>
          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl px-5 py-3">
            <p className="text-[11px] text-slate-400">إجمالي السيولة في جميع المحافظ</p>
            <p className="text-xl font-extrabold text-emerald-400">{formatMoney(totalBalance, currency)}</p>
          </div>
        </div>
      </div>

      {/* Wallet Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {wallets.map((w) => {
          const meta = WALLET_TYPE_LABELS[w.wallet_type] || WALLET_TYPE_LABELS.other;
          const isSelected = selectedWalletId === w.id;
          return (
            <div
              key={w.id}
              onClick={() => setSelectedWalletId(isSelected ? null : w.id)}
              className={`relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br ${meta.gradient} text-white shadow-lg cursor-pointer transition transform hover:-translate-y-0.5 ${
                isSelected ? 'ring-2 ring-white/80' : ''
              }`}
            >
              <div className="flex items-start justify-between mb-6">
                <div>
                  <span className="text-[11px] uppercase tracking-wider bg-black/25 px-2.5 py-0.5 rounded-full font-bold">
                    {meta.label}
                  </span>
                  <h3 className="text-base font-extrabold mt-2">{w.name}</h3>
                </div>
                <CreditCard className="w-6 h-6 opacity-70" />
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[11px] opacity-80">الرصيد الحالي</p>
                  <p className="text-2xl font-extrabold">{formatMoney(w.balance, currency)}</p>
                </div>
                {wallets.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteWallet(w.id);
                    }}
                    className="p-1.5 rounded-lg bg-black/20 hover:bg-black/40 text-white/80 transition"
                    title="حذف المحفظة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Direct Add / Edit Balance Actions */}
              <div
                className="mt-4 pt-3 border-t border-white/15 flex items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setBalanceEditor({ id: w.id, mode: 'add', value: '' })}
                  className="flex-1 py-1.5 rounded-xl bg-black/25 hover:bg-black/40 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 transition"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>إضافة رصيد</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBalanceEditor({ id: w.id, mode: 'set', value: privacyMode ? '' : String(w.balance) })}
                  className="flex-1 py-1.5 rounded-xl bg-black/25 hover:bg-black/40 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 transition"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>تعديل الرصيد</span>
                </button>
              </div>

              {balanceEditor && balanceEditor.id === w.id && (
                <div
                  className="mt-2.5 flex gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="number"
                    step="0.01"
                    autoFocus
                    value={balanceEditor.value}
                    onChange={(e) => setBalanceEditor({ ...balanceEditor, value: e.target.value })}
                    placeholder={balanceEditor.mode === 'add' ? 'مبلغ الإضافة...' : 'الرصيد الجديد...'}
                    className="flex-1 min-w-0 bg-slate-950/90 border border-white/30 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const num = parseFloat(balanceEditor.value);
                      if (isNaN(num)) return;
                      await onUpdateBalance(w.id, num, balanceEditor.mode);
                      setBalanceEditor(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white text-slate-950 text-xs font-extrabold shrink-0"
                  >
                    حفظ
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Selected Wallet Transactions */}
      {activeWallet && (
        <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-5 space-y-3">
          <h3 className="text-base font-bold text-white">
            حركات محفظة "{activeWallet.name}" ({walletTransactions.length})
          </h3>
          {walletTransactions.length === 0 ? (
            <p className="text-sm text-slate-400">لا توجد معاملات مسجلة على هذه المحفظة حتى الآن.</p>
          ) : (
            <div className="space-y-2">
              {walletTransactions.slice(0, 10).map((tx) => (
                <button
                  key={tx.id}
                  onClick={() => onSelectTransaction(tx)}
                  className="w-full text-right flex items-center justify-between p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800 border border-slate-800 transition"
                >
                  <div>
                    <p className="text-sm font-bold text-white">{tx.description}</p>
                    <p className="text-xs text-slate-400">{tx.date}</p>
                  </div>
                  <span
                    className={`text-sm font-extrabold ${
                      tx.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {formatMoney(tx.amount, currency)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Forms: Transfer + Add Wallet */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleTransfer}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4"
        >
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-emerald-400" />
            <span>تحويل رصيد بين المحافظ</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">من محفظة</label>
              <select
                required
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
              >
                <option value="">اختر المحفظة</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatMoney(w.balance, currency)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">إلى محفظة</label>
              <select
                required
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
              >
                <option value="">اختر المحفظة</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              step="0.01"
              required
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              placeholder={`المبلغ المراد تحويله (${currency})`}
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition"
            >
              تحويل الآن
            </button>
          </div>
        </form>

        <form
          onSubmit={handleAdd}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4"
        >
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Plus className="w-5 h-5 text-emerald-400" />
            <span>إضافة محفظة أو حساب جديد</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: حساب QNB"
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            />
            <select
              value={walletType}
              onChange={(e) => setWalletType(e.target.value as WalletType)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            >
              {Object.entries(WALLET_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.01"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              placeholder="الرصيد الافتتاحي"
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-white font-bold text-sm transition"
            >
              إنشاء المحفظة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
