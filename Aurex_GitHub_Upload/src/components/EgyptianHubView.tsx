import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  Repeat,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  Sparkles,
} from 'lucide-react';
import {
  CreditCardAccount,
  CreditCardInstallment,
  EXPENSE_CATEGORIES,
  RecurringBill,
  Wallet,
  formatMoney,
} from '../types';

export type EgyptianSubTab = 'cards' | 'recurring';

interface EgyptianHubViewProps {
  initialSubTab?: EgyptianSubTab;
  currency: string;
  salaryDay?: number;
  wallets: Wallet[];
  creditCards: CreditCardAccount[];
  cardInstallments: CreditCardInstallment[];
  recurringBills: RecurringBill[];
  onAddCard: (c: Omit<CreditCardAccount, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
  onChargeCard: (id: number, amount: number, desc: string) => Promise<void>;
  onPayCard: (id: number, amount: number, wid?: number | null) => Promise<void>;
  onDeleteCard: (id: number) => Promise<void>;
  onAddCardInstallment: (inst: {
    card_id: number;
    title: string;
    monthly_amount: number;
    total_months: number;
    remaining_months?: number;
    source_wallet_id?: number | null;
    auto_on_payday?: boolean;
  }) => Promise<void>;
  onPayCardInstallmentNow: (id: number) => Promise<void>;
  onDeleteCardInstallment: (id: number) => Promise<void>;
  onAddRecurring: (
    b: Omit<RecurringBill, 'id' | 'user_id' | 'is_active' | 'last_paid_ym' | 'created_at'>
  ) => Promise<void>;
  onToggleRecurring: (id: number, isActive: boolean) => Promise<void>;
  onPayRecurringNow: (id: number) => Promise<void>;
  onDeleteRecurring: (id: number) => Promise<void>;
}

/** Computes next interest-free grace due date from statement closing day + grace period (e.g. 55 days). */
export function computeCardInterestFreeDue(statementDay: number, graceDays: number): {
  dueDateStr: string;
  daysLeft: number;
} {
  const now = new Date();
  const sDay = Math.min(28, Math.max(1, statementDay || 25));
  const extraAfterStatement = Math.max(15, (graceDays || 55) - 30);

  let stmtDate = new Date(now.getFullYear(), now.getMonth(), sDay);
  if (now.getDate() > sDay) {
    const candidateDue = new Date(stmtDate.getTime() + extraAfterStatement * 86400000);
    if (candidateDue.getTime() < now.getTime() - 86400000) {
      stmtDate = new Date(now.getFullYear(), now.getMonth() + 1, sDay);
    }
  } else {
    const prevStmt = new Date(now.getFullYear(), now.getMonth() - 1, sDay);
    const prevDue = new Date(prevStmt.getTime() + extraAfterStatement * 86400000);
    if (prevDue.getTime() >= now.getTime() - 86400000) {
      stmtDate = prevStmt;
    }
  }

  const due = new Date(stmtDate.getTime() + extraAfterStatement * 86400000);
  const daysLeft = Math.ceil((due.getTime() - now.getTime()) / 86400000);
  return {
    dueDateStr: due.toISOString().slice(0, 10),
    daysLeft,
  };
}

export const EgyptianHubView: React.FC<EgyptianHubViewProps> = ({
  initialSubTab = 'cards',
  currency,
  salaryDay = 1,
  wallets,
  creditCards,
  cardInstallments,
  recurringBills,
  onAddCard,
  onChargeCard,
  onPayCard,
  onDeleteCard,
  onAddCardInstallment,
  onPayCardInstallmentNow,
  onDeleteCardInstallment,
  onAddRecurring,
  onToggleRecurring,
  onPayRecurringNow,
  onDeleteRecurring,
}) => {
  const [subTab, setSubTab] = useState<EgyptianSubTab>(initialSubTab);

  const currentYm = useMemo(() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  // Credit Card form state
  const [ccName, setCcName] = useState('');
  const [ccProvider, setCcProvider] = useState('bank_card');
  const [ccLimit, setCcLimit] = useState('30000');
  const [ccUsed, setCcUsed] = useState('0');
  const [ccStmtDay, setCcStmtDay] = useState('25');
  const [ccGrace, setCcGrace] = useState('55');
  const [ccWallet, setCcWallet] = useState<number>(wallets[0]?.id || 0);
  const [cardPayMap, setCardPayMap] = useState<Record<number, string>>({});
  const [cardChargeMap, setCardChargeMap] = useState<Record<number, { amt: string; desc: string }>>({});

  // Credit Card Payday Installment form state
  const [instCardId, setInstCardId] = useState<number>(creditCards[0]?.id || 0);
  const [instTitle, setInstTitle] = useState('');
  const [instMonthly, setInstMonthly] = useState('');
  const [instMonths, setInstMonths] = useState('6');
  const [instWallet, setInstWallet] = useState<number>(wallets[0]?.id || 0);
  const [instAutoPayday, setInstAutoPayday] = useState(true);

  // Recurring Bills form state
  const [rbTitle, setRbTitle] = useState('');
  const [rbCat, setRbCat] = useState('bills');
  const [rbAmt, setRbAmt] = useState('');
  const [rbDay, setRbDay] = useState('5');
  const [rbWallet, setRbWallet] = useState<number>(wallets[0]?.id || 0);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-white">كروت المشتريات والاشتراكات التلقائية</h2>
        <p className="text-xs sm:text-sm text-slate-400">
          إدارة كروت الائتمان وفترة السماح + خصم أقساط الكارت يوم المرتب من حسابك الرئيسي وإضافتها لرصيد الكارت تلقائياً
        </p>
      </div>

      {/* Clean 2-Tab Switcher (Credit Cards + Recurring Subscriptions only) */}
      <div className="grid grid-cols-2 gap-2.5">
        {(
          [
            { id: 'cards', label: 'كروت الائتمان وأقساط المرتب', icon: CreditCard, count: creditCards.length },
            { id: 'recurring', label: 'الاشتراكات والفواتير التلقائية', icon: Repeat, count: recurringBills.length },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`p-3.5 rounded-2xl border text-right flex items-center justify-between transition ${
                active
                  ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <span className="flex items-center gap-2 text-xs font-extrabold">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t.label}</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-950 text-[11px] font-bold">{t.count}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== 1. CREDIT CARDS & PAYDAY INSTALLMENTS ==================== */}
      {subTab === 'cards' && (
        <div className="space-y-5">
          {/* Add Credit Card Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!ccName.trim()) return;
              await onAddCard({
                name: ccName.trim(),
                provider: ccProvider,
                credit_limit: parseFloat(ccLimit) || 0,
                used_amount: parseFloat(ccUsed) || 0,
                statement_day: parseInt(ccStmtDay, 10) || 25,
                grace_days: parseInt(ccGrace, 10) || 55,
                wallet_id: ccWallet || wallets[0]?.id || null,
                notes: '',
              });
              setCcName('');
              setCcUsed('0');
            }}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <h3 className="text-sm font-extrabold text-amber-300 flex items-center gap-2">
              <Plus className="w-4 h-4" />
              <span>إضافة كارت مشتريات بنكي أو حساب تقسيط (ValU / سهولة / أمان)</span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <input
                type="text"
                required
                value={ccName}
                onChange={(e) => setCcName(e.target.value)}
                placeholder="اسم الكارت (CIB / الأهلي / فاليو)"
                className="lg:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
              />
              <select
                value={ccProvider}
                onChange={(e) => setCcProvider(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-amber-300 font-bold outline-none"
              >
                <option value="bank_card">كارت ائتمان بنكي</option>
                <option value="valu">فاليو (ValU)</option>
                <option value="souhoola">سهولة (Souhoola)</option>
                <option value="aman">أمان (Aman)</option>
                <option value="sympl">سيمبل / فرصة</option>
              </select>
              <input
                type="number"
                value={ccLimit}
                onChange={(e) => setCcLimit(e.target.value)}
                placeholder="الحد الائتماني"
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
              />
              <input
                type="number"
                value={ccUsed}
                onChange={(e) => setCcUsed(e.target.value)}
                placeholder="المسحوب حالياً"
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
              />
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={ccStmtDay}
                  onChange={(e) => setCcStmtDay(e.target.value)}
                  title="يوم تقفيل كشف الحساب"
                  placeholder="تقفيل"
                  className="w-1/2 bg-slate-950 border border-slate-700 rounded-xl px-2 py-2.5 text-xs text-white outline-none"
                />
                <input
                  type="number"
                  min={20}
                  max={65}
                  value={ccGrace}
                  onChange={(e) => setCcGrace(e.target.value)}
                  title="فترة السماح بالأيام (55 يوم)"
                  placeholder="55ي"
                  className="w-1/2 bg-slate-950 border border-slate-700 rounded-xl px-2 py-2.5 text-xs text-white outline-none"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">الحساب الرئيسي للسداد:</span>
                <select
                  value={ccWallet}
                  onChange={(e) => setCcWallet(Number(e.target.value))}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-emerald-300 font-bold outline-none"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs"
              >
                إضافة الكارت
              </button>
            </div>
          </form>

          {/* Add Payday Auto-Installment on a Credit Card */}
          {creditCards.length > 0 && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cid = instCardId || creditCards[0]?.id;
                const amt = parseFloat(instMonthly);
                const months = parseInt(instMonths, 10) || 6;
                if (!cid || !instTitle.trim() || !amt || amt <= 0) return;
                await onAddCardInstallment({
                  card_id: cid,
                  title: instTitle.trim(),
                  monthly_amount: amt,
                  total_months: months,
                  remaining_months: months,
                  source_wallet_id: instWallet || wallets[0]?.id || null,
                  auto_on_payday: instAutoPayday,
                });
                setInstTitle('');
                setInstMonthly('');
              }}
              className="bg-gradient-to-l from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/35 rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <div>
                <h3 className="text-sm font-extrabold text-emerald-300 flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  <span>إضافة معاملة تقسيط على كارت الائتمان (تُخصم يوم المرتب وتُضاف لرصيد الكارت تلقائياً)</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  يوم المرتب (يوم {salaryDay} من كل شهر): يُخصم القسط من حسابك الرئيسي ويُضاف فوراً لرصيد كارت المشتريات المتاح.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                <select
                  value={instCardId || creditCards[0]?.id || 0}
                  onChange={(e) => setInstCardId(Number(e.target.value))}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-amber-300 outline-none"
                >
                  {creditCards.map((c) => (
                    <option key={c.id} value={c.id}>
                      كارت: {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={instTitle}
                  onChange={(e) => setInstTitle(e.target.value)}
                  placeholder="وصف التقسيط (مثال: قسط شاشة / موبايل)"
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
                />
                <input
                  type="number"
                  required
                  value={instMonthly}
                  onChange={(e) => setInstMonthly(e.target.value)}
                  placeholder={`قيمة القسط الشهري (${currency})`}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
                />
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={instMonths}
                  onChange={(e) => setInstMonths(e.target.value)}
                  placeholder="عدد الشهور المتبقية"
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
                />
                <select
                  value={instWallet || wallets[0]?.id || 0}
                  onChange={(e) => setInstWallet(Number(e.target.value))}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs font-bold text-emerald-300 outline-none"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      خصم من: {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={instAutoPayday}
                    onChange={(e) => setInstAutoPayday(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500 rounded"
                  />
                  <span>خصم القسط تلقائياً كل يوم مرتب (يوم {salaryDay}) وإضافته لرصيد الكارت</span>
                </label>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs"
                >
                  ربط القسط بيوم المرتب
                </button>
              </div>
            </form>
          )}

          {/* Credit Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {creditCards.map((c) => {
              const { dueDateStr, daysLeft } = computeCardInterestFreeDue(c.statement_day, c.grace_days);
              const available = Math.max(0, c.credit_limit - c.used_amount);
              const urgent = c.used_amount > 0 && daysLeft <= 5;
              const ch = cardChargeMap[c.id] || { amt: '', desc: '' };
              const thisCardInsts = cardInstallments.filter((i) => i.card_id === c.id);

              return (
                <div
                  key={c.id}
                  className={`bg-slate-900 border rounded-2xl p-4 sm:p-5 space-y-4 ${
                    urgent ? 'border-rose-500/60' : 'border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-extrabold text-white text-base">{c.name}</h4>
                      <p className="text-xs text-slate-400">
                        تقفيل الكشف يوم {c.statement_day} • سماح {c.grace_days} يوم
                      </p>
                    </div>
                    <button onClick={() => onDeleteCard(c.id)} className="text-slate-500 hover:text-rose-400 p-1">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-slate-400 block">المطلوب سداده</span>
                      <strong className="text-base text-rose-400">{formatMoney(c.used_amount, currency)}</strong>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                      <span className="text-slate-400 block">الرصيد المتاح بالكارت</span>
                      <strong className="text-base text-emerald-400">{formatMoney(available, currency)}</strong>
                    </div>
                  </div>

                  <div
                    className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                      urgent
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                        : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-bold">
                      {urgent ? (
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : (
                        <CalendarClock className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <span>آخر سداد بدون فوائد: {dueDateStr}</span>
                    </span>
                    <span className="font-extrabold shrink-0">
                      {daysLeft <= 0 ? 'اليوم!' : `باقي ${daysLeft} يوم`}
                    </span>
                  </div>

                  {/* Active Payday Installments linked to this Card */}
                  {thisCardInsts.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-800">
                      <p className="text-[11px] font-extrabold text-emerald-300">
                        معاملات التقسيط المربوطة بيوم المرتب ({thisCardInsts.length}):
                      </p>
                      {thisCardInsts.map((inst) => {
                        const srcName = wallets.find((w) => w.id === inst.source_wallet_id)?.name || 'الحساب الرئيسي';
                        const paidThisMonth = inst.last_paid_ym === currentYm;
                        return (
                          <div
                            key={inst.id}
                            className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-bold text-white">{inst.title}</p>
                                <p className="text-[11px] text-slate-400">
                                  القسط: <strong className="text-amber-300">{formatMoney(inst.monthly_amount, currency)}</strong> • متبقي{' '}
                                  <strong>{inst.remaining_months}</strong> من {inst.total_months} شهر
                                </p>
                                <p className="text-[10px] text-emerald-400">
                                  من ({srcName}) ➔ لرصيد الكارت {inst.auto_on_payday ? `(تلقائي يوم ${salaryDay})` : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => onDeleteCardInstallment(inst.id)}
                                className="text-slate-500 hover:text-rose-400 p-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              {inst.status === 'completed' ? (
                                <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  اكتملت الأقساط بالكامل ✓
                                </span>
                              ) : paidThisMonth ? (
                                <span className="text-[11px] font-bold text-emerald-400">
                                  تم سداد قسط هذا الشهر وإضافته للكارت ✓
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onPayCardInstallmentNow(inst.id)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-[11px] font-extrabold text-emerald-300"
                                >
                                  سداد القسط الآن (خصم من {srcName} وإضافة للكارت)
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Charge card */}
                  <div className="flex gap-2">
                    <input
                      type="number"
                      placeholder="شروة جديدة..."
                      value={ch.amt}
                      onChange={(e) => setCardChargeMap({ ...cardChargeMap, [c.id]: { ...ch, amt: e.target.value } })}
                      className="w-28 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      placeholder="الوصف..."
                      value={ch.desc}
                      onChange={(e) => setCardChargeMap({ ...cardChargeMap, [c.id]: { ...ch, desc: e.target.value } })}
                      className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const v = parseFloat(ch.amt);
                        if (!v || v <= 0) return;
                        await onChargeCard(c.id, v, ch.desc || `مشتريات ${c.name}`);
                        setCardChargeMap({ ...cardChargeMap, [c.id]: { amt: '', desc: '' } });
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white shrink-0"
                    >
                      شراء
                    </button>
                  </div>

                  {/* Manual Pay card */}
                  {c.used_amount > 0 && (
                    <div className="flex gap-2 pt-2 border-t border-slate-800">
                      <input
                        type="number"
                        value={cardPayMap[c.id] ?? String(c.used_amount)}
                        onChange={(e) => setCardPayMap({ ...cardPayMap, [c.id]: e.target.value })}
                        className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const v = parseFloat(cardPayMap[c.id] ?? String(c.used_amount));
                          if (!v || v <= 0) return;
                          await onPayCard(c.id, v, c.wallet_id || wallets[0]?.id);
                          setCardPayMap({ ...cardPayMap, [c.id]: '' });
                        }}
                        className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shrink-0"
                      >
                        سداد الكارت
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {creditCards.length === 0 && (
              <p className="col-span-full text-center text-xs text-slate-500 py-8">
                لا توجد كروت مشتريات مسجلة — أضف كارتك البنكي أو حساب فاليو/سهولة بالأعلى لربط أقساطه بيوم المرتب.
              </p>
            )}
          </div>
        </div>
      )}

      {/* ==================== 2. RECURRING BILLS & SUBSCRIPTIONS ==================== */}
      {subTab === 'recurring' && (
        <div className="space-y-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const amt = parseFloat(rbAmt);
              if (!rbTitle.trim() || !amt || amt <= 0) return;
              await onAddRecurring({
                title: rbTitle.trim(),
                category: rbCat,
                amount: amt,
                bill_day: parseInt(rbDay, 10) || 1,
                wallet_id: rbWallet || wallets[0]?.id || null,
                notes: '',
              });
              setRbTitle('');
              setRbAmt('');
            }}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <h3 className="text-sm font-extrabold text-emerald-300">
              إضافة فاتورة أو اشتراك شهري يتخصم تلقائياً في ميعاده
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                required
                value={rbTitle}
                onChange={(e) => setRbTitle(e.target.value)}
                placeholder="مثال: إنترنت WE / كهرباء / Netflix"
                className="lg:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
              />
              <select
                value={rbCat}
                onChange={(e) => setRbCat(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                value={rbAmt}
                onChange={(e) => setRbAmt(e.target.value)}
                placeholder={`القيمة (${currency})`}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white outline-none"
              />
              <select
                value={rbDay}
                onChange={(e) => setRbDay(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-amber-300 font-bold outline-none"
              >
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                  <option key={d} value={d}>
                    يُخصم يوم {d} كل شهر
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">يُخصم تلقائياً من:</span>
                <select
                  value={rbWallet}
                  onChange={(e) => setRbWallet(Number(e.target.value))}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-emerald-300 font-bold outline-none"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs"
              >
                تفعيل الخصم الشهري التلقائي
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {recurringBills.map((b) => {
              const paidThisMonth = b.last_paid_ym === currentYm;
              const wName = wallets.find((w) => w.id === b.wallet_id)?.name || 'المحفظة الافتراضية';
              return (
                <div
                  key={b.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="font-extrabold text-white text-sm">{b.title}</h4>
                        <p className="text-xs text-slate-400">
                          يوم {b.bill_day} شهرياً • من {wName}
                        </p>
                      </div>
                      <button onClick={() => onDeleteRecurring(b.id)} className="text-slate-500 hover:text-rose-400 p-1">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-lg font-extrabold text-rose-400">{formatMoney(b.amount, currency)}</p>
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        paidThisMonth
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : b.is_active
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {paidThisMonth ? 'تم خصم هذا الشهر ✓' : b.is_active ? 'خصم تلقائي نشط' : 'متوقف مؤقتاً'}
                    </span>
                  </div>

                  <div className="flex gap-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => onToggleRecurring(b.id, !b.is_active)}
                      className="flex-1 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
                    >
                      {b.is_active ? 'إيقاف مؤقت' : 'تفعيل'}
                    </button>
                    {!paidThisMonth && (
                      <button
                        type="button"
                        onClick={() => onPayRecurringNow(b.id)}
                        className="flex-1 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-extrabold text-emerald-300"
                      >
                        خصم الآن
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {recurringBills.length === 0 && (
              <p className="col-span-full text-center text-xs text-slate-500 py-8">
                أضف فواتيرك واشتراكاتك الثابتة لتتخصم تلقائياً في يومها المحدد كل شهر.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
