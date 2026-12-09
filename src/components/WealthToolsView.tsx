import React, { useEffect, useMemo, useState } from 'react';
import {
  Coins,
  Scale,
  Calculator,
  TrendingUp,
  MessageSquareText,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  ClipboardPaste,
  Flame,
} from 'lucide-react';
import {
  CreditCardAccount,
  Gameya,
  Investment,
  Obligation,
  PersonalDebt,
  RecurringBill,
  Transaction,
  Wallet,
  formatMoney,
  getCategoryMeta,
} from '../types';
import { ParsedBankSms, parseEgyptianSmsBatch } from '../lib/egyptianSmsParser';
import {
  LiveMarketRates,
  getCairoMarketStatus,
  getGoldApiQuotaStatus,
  loadCachedMarketRates,
  refreshLiveMarketRates,
  saveMarketRates,
} from '../lib/marketWatcher';

export type WealthSubTab = 'market' | 'zakat' | 'simulator' | 'inflation' | 'sms';

interface WealthToolsViewProps {
  initialSubTab?: WealthSubTab;
  currency: string;
  monthlySalary: number;
  wallets: Wallet[];
  transactions: Transaction[];
  investments: Investment[];
  obligations: Obligation[];
  debts: PersonalDebt[];
  gameyat: Gameya[];
  creditCards: CreditCardAccount[];
  recurringBills: RecurringBill[];
  onUpdateInvestmentPrice: (id: number, price: number) => Promise<void>;
  onAddTransaction: (tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
}

export const WealthToolsView: React.FC<WealthToolsViewProps> = ({
  initialSubTab = 'market',
  currency,
  monthlySalary,
  wallets,
  transactions,
  investments,
  obligations,
  debts,
  gameyat,
  creditCards,
  recurringBills,
  onUpdateInvestmentPrice,
  onAddTransaction,
}) => {
  const [subTab, setSubTab] = useState<WealthSubTab>(initialSubTab);

  // 1. Live Gold & FX Rates (synced with Cairo market open/close watcher)
  const [rates, setRates] = useState<LiveMarketRates>(loadCachedMarketRates);
  const [fetchingRates, setFetchingRates] = useState(false);
  const [marketMsg, setMarketMsg] = useState('');
  const [apiQuota, setApiQuota] = useState(getGoldApiQuotaStatus);
  const marketStatus = useMemo(() => getCairoMarketStatus(), []);

  const fetchLiveRates = async (force = false) => {
    setFetchingRates(true);
    setMarketMsg('');
    try {
      const updated = await refreshLiveMarketRates(undefined, force);
      setRates(updated);
      const q = getGoldApiQuotaStatus();
      setApiQuota(q);
      setMarketMsg(
        q.remaining <= 0
          ? `تم الوصول للحد الشهري (${q.limit} تحديث) — يتم عرض آخر سعر محفوظ حتى بداية الشهر القادم.`
          : updated.source === 'live'
          ? `تم تحديث أسعار الذهب والدولار فعلياً من Gold API! ✓ (المتبقي هذا الشهر: ${q.remaining.toLocaleString('ar-EG')} / ${q.limit.toLocaleString('ar-EG')})`
          : 'أنت في وضع أوفلاين — يتم عرض آخر أسعار محفوظة.'
      );
    } finally {
      setFetchingRates(false);
    }
  };

  useEffect(() => {
    fetchLiveRates(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncPortfolioWithMarket = async () => {
    let updatedCount = 0;
    for (const inv of investments) {
      const n = inv.name.toLowerCase();
      if (inv.asset_type === 'gold') {
        const is21 = /21|جنيه ذهب/.test(n);
        const isPound = /جنيه ذهب/.test(n);
        const targetPrice = isPound ? rates.goldPoundEgp : is21 ? rates.gold21Egp : rates.gold24Egp;
        await onUpdateInvestmentPrice(inv.id, targetPrice);
        updatedCount++;
      } else if (inv.asset_type === 'currency') {
        if (/دولار|usd|\$/i.test(n)) {
          await onUpdateInvestmentPrice(inv.id, rates.usdToEgp);
          updatedCount++;
        } else if (/ريال|sar/i.test(n)) {
          await onUpdateInvestmentPrice(inv.id, rates.sarToEgp);
          updatedCount++;
        } else if (/يورو|eur/i.test(n)) {
          await onUpdateInvestmentPrice(inv.id, rates.eurToEgp);
          updatedCount++;
        }
      }
    }
    setMarketMsg(
      updatedCount > 0
        ? `تم تحديث السعر الحالي لعدد (${updatedCount}) من أصول الذهب والعملات في محفظتك! ✓`
        : 'لا توجد سبائك ذهب أو عملات مسجلة في الاستثمارات لتحديثها بعد.'
    );
  };

  // 2. Zakat Annual Calculator
  const [hawlStart, setHawlStart] = useState(
    () => localStorage.getItem('aurex_zakat_hawl_start') || new Date(Date.now() - 300 * 86400000).toISOString().slice(0, 10)
  );
  const [zakatPaidMsg, setZakatPaidMsg] = useState('');

  const zakatCalc = useMemo(() => {
    const nisaab = rates.gold24Egp * 85; // 85g of pure 24K gold
    const cashTotal = wallets.reduce((s, w) => s + Math.max(0, w.balance), 0);
    const zakatableInv = investments.reduce((s, i) => s + i.quantity * i.current_price, 0);
    const goodReceivables = debts
      .filter((d) => d.status === 'open' && d.direction === 'owed_to_me')
      .reduce((s, d) => s + Math.max(0, d.total_amount - d.paid_amount), 0);
    const immediateDebts =
      debts
        .filter((d) => d.status === 'open' && d.direction === 'owed_by_me')
        .reduce((s, d) => s + Math.max(0, d.total_amount - d.paid_amount), 0) +
      creditCards.reduce((s, c) => s + c.used_amount, 0);

    const netZakatable = Math.max(0, cashTotal + zakatableInv + goodReceivables - immediateDebts);
    const reachedNisaab = netZakatable >= nisaab;
    const zakatDue = reachedNisaab ? +(netZakatable * 0.025).toFixed(2) : 0;

    // Hijri lunar year = 354 days
    const startMs = new Date(hawlStart).getTime();
    const hawlDueMs = startMs + 354 * 86400000;
    const hawlDueDate = isNaN(hawlDueMs) ? '' : new Date(hawlDueMs).toISOString().slice(0, 10);
    const daysToHawl = isNaN(hawlDueMs) ? 0 : Math.ceil((hawlDueMs - Date.now()) / 86400000);

    return {
      nisaab,
      cashTotal,
      zakatableInv,
      goodReceivables,
      immediateDebts,
      netZakatable,
      reachedNisaab,
      zakatDue,
      hawlDueDate,
      daysToHawl,
    };
  }, [rates.gold24Egp, wallets, investments, debts, creditCards, hawlStart]);

  // 3. Purchase Decision Simulator ("هل أقدر أشتري ده؟")
  const [simItem, setSimItem] = useState('');
  const [simPrice, setSimPrice] = useState('15000');
  const [simMode, setSimMode] = useState<'installment' | 'cash'>('installment');
  const [simMonths, setSimMonths] = useState('6');
  const [simInterestPct, setSimInterestPct] = useState('0');

  const simResult = useMemo(() => {
    const price = parseFloat(simPrice) || 0;
    const months = Math.max(1, parseInt(simMonths, 10) || 6);
    const interest = Math.max(0, parseFloat(simInterestPct) || 0);
    const totalWithFees = price * (1 + interest / 100);
    const monthlyInstallment = simMode === 'installment' ? totalWithFees / months : 0;

    const currentObligationsMonthly =
      obligations.filter((o) => o.status === 'pending' && o.obligation_type !== 'owed_to_me').reduce((s, o) => s + o.amount, 0) +
      gameyat.filter((g) => g.paid_months < g.total_months).reduce((s, g) => s + g.monthly_amount, 0) +
      recurringBills.filter((b) => b.is_active).reduce((s, b) => s + b.amount, 0);

    const liquidCash = wallets.reduce((s, w) => s + w.balance, 0);
    const income = monthlySalary || 20000;
    const newMonthlyLoad = currentObligationsMonthly + monthlyInstallment;
    const dtiPct = income > 0 ? (newMonthlyLoad / income) * 100 : 100;
    const freeAfterPurchase = income - newMonthlyLoad;

    let verdict: 'safe' | 'caution' | 'danger' = 'safe';
    let title = 'قرار آمن ومناسب جداً لميزانيتك ✅';
    let advice = 'التزاماتك بعد الشراء في الحدود الصحية (أقل من 45% من المرتب) ولن تضغط على مصاريفك الأساسية.';

    if (simMode === 'cash') {
      if (price > liquidCash * 0.75) {
        verdict = 'danger';
        title = 'خطر على السيولة النقدية ❌';
        advice = 'الشراء كاش سيسحب أكثر من 75% من إجمالي سيولتك المتاحة. الأفضل تقسيطه بدون فوائد أو الانتظار.';
      } else if (price > liquidCash * 0.4) {
        verdict = 'caution';
        title = 'ممكن لكن سيقلل احتياطي الطوارئ ⚠️';
        advice = 'تأكد من إبقاء سيولة تكفي مصاريف شهرين على الأقل بعد الشراء.';
      }
    } else {
      if (dtiPct > 65 || freeAfterPurchase < income * 0.25) {
        verdict = 'danger';
        title = 'ضغط مرتفع على مرتبك الشهري ❌';
        advice = 'إجمالي الأقساط والفواتير سيتجاوز 65% من دخلك الشهري. يُنصح بزيادة عدد الشهور أو الانتظار لانتهاء قسط حالي.';
      } else if (dtiPct > 45) {
        verdict = 'caution';
        title = 'تحتاج حذر وضبط مصاريف الترفيه ⚠️';
        advice = 'تستطيع تحمل القسط بشرط الالتزام بسقف مصاريف المطاعم والتسوق هذا الشهر.';
      }
    }

    // Best month suggestion: check if an obligation finishes soon!
    const endingSoon = obligations
      .filter((o) => o.status === 'pending' && o.remaining_months > 0 && o.remaining_months <= 4)
      .sort((a, b) => a.remaining_months - b.remaining_months)[0];
    const bestTiming = endingSoon
      ? `💡 نصيحة ذكية: قسط "${endingSoon.title}" سينتهي بعد ${endingSoon.remaining_months} شهور ويوفر لك ${formatMoney(endingSoon.amount, currency)} شهرياً!`
      : '💡 أنسب توقيت للشراء: بداية الشهر مباشرة بعد نزول المرتب أو في أول يوم بعد تقفيل كارت المشتريات للاستفادة من 55 يوم سماح.';

    return {
      totalWithFees,
      monthlyInstallment,
      currentObligationsMonthly,
      newMonthlyLoad,
      dtiPct,
      freeAfterPurchase,
      liquidCash,
      verdict,
      title,
      advice,
      bestTiming,
    };
  }, [simPrice, simMode, simMonths, simInterestPct, obligations, gameyat, recurringBills, wallets, monthlySalary, currency]);

  // 4. Personal Inflation & Price Radar ("رادار الغلاء")
  const inflationRadar = useMemo(() => {
    const now = new Date();
    const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevYm = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

    const curCat = new Map<string, number>();
    const prevCat = new Map<string, number>();
    const curItemAvg = new Map<string, { sum: number; count: number }>();
    const prevItemAvg = new Map<string, { sum: number; count: number }>();

    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const cleanDesc = tx.description.replace(/^\[[^\]]+\]\s*/, '').trim().slice(0, 28);
      if (tx.date.startsWith(curYm)) {
        curCat.set(tx.category, (curCat.get(tx.category) || 0) + tx.amount);
        if (cleanDesc) {
          const cur = curItemAvg.get(cleanDesc) || { sum: 0, count: 0 };
          curItemAvg.set(cleanDesc, { sum: cur.sum + tx.amount, count: cur.count + 1 });
        }
      } else if (tx.date.startsWith(prevYm)) {
        prevCat.set(tx.category, (prevCat.get(tx.category) || 0) + tx.amount);
        if (cleanDesc) {
          const prv = prevItemAvg.get(cleanDesc) || { sum: 0, count: 0 };
          prevItemAvg.set(cleanDesc, { sum: prv.sum + tx.amount, count: prv.count + 1 });
        }
      }
    }

    const allCats = new Set([...curCat.keys(), ...prevCat.keys()]);
    const rows = Array.from(allCats)
      .map((cat) => {
        const cur = curCat.get(cat) || 0;
        const prv = prevCat.get(cat) || 0;
        const changePct = prv > 0 ? ((cur - prv) / prv) * 100 : cur > 0 ? 100 : 0;
        return {
          cat,
          label: getCategoryMeta(cat).label,
          cur,
          prv,
          diff: cur - prv,
          changePct,
        };
      })
      .sort((a, b) => b.diff - a.diff);

    const totalCur = rows.reduce((s, r) => s + r.cur, 0);
    const totalPrv = rows.reduce((s, r) => s + r.prv, 0);
    const overallPct = totalPrv > 0 ? ((totalCur - totalPrv) / totalPrv) * 100 : 0;

    const itemSpikes: Array<{ name: string; oldAvg: number; newAvg: number; pct: number }> = [];
    for (const [name, curObj] of curItemAvg.entries()) {
      const prvObj = prevItemAvg.get(name);
      if (!prvObj) continue;
      const oldAvg = prvObj.sum / prvObj.count;
      const newAvg = curObj.sum / curObj.count;
      if (oldAvg > 0 && newAvg !== oldAvg) {
        itemSpikes.push({ name, oldAvg, newAvg, pct: ((newAvg - oldAvg) / oldAvg) * 100 });
      }
    }
    itemSpikes.sort((a, b) => b.pct - a.pct);

    return { curYm, prevYm, rows, totalCur, totalPrv, overallPct, itemSpikes };
  }, [transactions]);

  // 5. Smart Bank / InstaPay / Vodafone Cash SMS Parser
  const [smsInput, setSmsInput] = useState('');
  const [parsedSms, setParsedSms] = useState<ParsedBankSms[]>([]);
  const [smsMsg, setSmsMsg] = useState('');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-extrabold text-white">أدوات الثروة والذهب والزكاة ورادار الأسعار</h2>
        <p className="text-sm text-slate-400">
          أسعار الذهب والدولار لحظياً، حاسبة الزكاة الشرعية، محاكي قرارات الشراء، رادار الغلاء، وقارئ رسائل البنوك وإنستا باي
        </p>
      </div>

      {/* Sub-Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        {(
          [
            { id: 'market', label: 'الذهب والدولار لحظياً', icon: Coins },
            { id: 'zakat', label: 'حاسبة الزكاة السنوية', icon: Scale },
            { id: 'simulator', label: 'هل أقدر أشتري ده؟', icon: Calculator },
            { id: 'inflation', label: 'رادار الغلاء والأسعار', icon: Flame },
            { id: 'sms', label: 'رسائل البنوك وإنستا باي', icon: MessageSquareText },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`p-3.5 rounded-2xl border text-xs font-extrabold flex items-center gap-2 transition ${
                active
                  ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== 1. LIVE GOLD & FX ==================== */}
      {subTab === 'market' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                    marketStatus.isOpen
                      ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/20 border border-rose-500/40 text-rose-300'
                  }`}
                >
                  {marketStatus.isOpen ? '🟢 ' : '🔴 '}
                  {marketStatus.label}
                </span>
                <span className="text-[11px] text-slate-400">
                  تحديث تلقائي كل 30 دقيقة + إشعارات الارتفاع والانخفاض
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300">
                  Gold API: {apiQuota.used.toLocaleString('ar-EG')} / {apiQuota.limit.toLocaleString('ar-EG')} شهرياً
                </span>
              </div>
              <div className="text-xs text-slate-300">
                آخر تحديث للأسعار: <strong className="text-amber-300">{rates.updatedAt}</strong>
                {rates.providerLabel && (
                  <span className="text-emerald-400 font-bold mr-2">• المصدر: {rates.providerLabel}</span>
                )}
                {rates.xauUsd ? (
                  <span className="text-slate-400 mr-2">(أونصة عالمي: ${rates.xauUsd.toLocaleString('en-US')})</span>
                ) : null}
                {rates.saghaUsd ? (
                  <span className="text-amber-300 font-bold mr-2">(دولار الصاغة: {rates.saghaUsd} ج.م)</span>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={fetchingRates}
                onClick={() => fetchLiveRates(true)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-extrabold text-white flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingRates ? 'animate-spin' : ''}`} />
                <span>تحديث الأسعار اللحظية الآن</span>
              </button>
              <button
                type="button"
                onClick={syncPortfolioWithMarket}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>تحديث أسعار محفظة الذهب والعملات تلقائياً</span>
              </button>
            </div>
          </div>

          {marketMsg && <p className="text-xs font-bold text-emerald-400">{marketMsg}</p>}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'جرام ذهب عيار 24', key: 'gold24Egp' as const, buyVal: rates.gold24BuyEgp, color: 'text-amber-400', delta: rates.deltaGold24 },
              { label: 'جرام ذهب عيار 21', key: 'gold21Egp' as const, buyVal: rates.gold21BuyEgp, color: 'text-amber-300', delta: rates.deltaGold21 },
              { label: 'الجنيه الذهب (8ج عيار 21)', key: 'goldPoundEgp' as const, buyVal: rates.goldPoundBuyEgp, color: 'text-amber-400', delta: rates.deltaGold21 * 8 },
              { label: 'جرام ذهب عيار 18', key: 'gold18Egp' as const, buyVal: rates.gold18BuyEgp, color: 'text-slate-200', delta: 0 },
              { label: 'سعر الدولار الأمريكي ($)', key: 'usdToEgp' as const, buyVal: undefined, color: 'text-emerald-400', delta: rates.deltaUsd },
              { label: 'سعر الريال السعودي (ر.س)', key: 'sarToEgp' as const, buyVal: undefined, color: 'text-emerald-300', delta: 0 },
              { label: 'سعر اليورو (€)', key: 'eurToEgp' as const, buyVal: undefined, color: 'text-blue-400', delta: 0 },
            ].map((item) => (
              <div key={item.key} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs text-slate-400 font-bold">{item.label}</p>
                  {item.delta !== 0 && (
                    <span
                      className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md ${
                        item.delta > 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {item.delta > 0 ? `▲ +${item.delta}` : `▼ ${item.delta}`}
                    </span>
                  )}
                </div>
                <p className={`text-xl font-extrabold ${item.color}`}>
                  {formatMoney(rates[item.key], 'ج.م')}
                </p>
                {item.buyVal ? (
                  <p className="text-[11px] text-slate-400 font-bold">
                    بيع الصاغة: <span className="text-white">{formatMoney(rates[item.key], 'ج.م')}</span> • شراء:{' '}
                    <span className="text-emerald-300">{formatMoney(item.buyVal, 'ج.م')}</span>
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-500">سعر الصرف الرسمي اللحظي</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== 2. ZAKAT CALCULATOR ==================== */}
      {subTab === 'zakat' && (
        <div className="space-y-5">
          <div className="bg-gradient-to-l from-emerald-950/60 via-slate-900 to-slate-900 border border-emerald-500/35 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-extrabold text-white">حاسبة زكاة المال السنوية التلقائية (2.5%)</h3>
                <p className="text-xs text-slate-400">
                  النصاب الشرعي = 85 جرام ذهب عيار 24 ({formatMoney(zakatCalc.nisaab, currency)}) • الحول الهجري = 354 يوماً
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">تاريخ بداية الحول:</span>
                <input
                  type="date"
                  value={hawlStart}
                  onChange={(e) => {
                    setHawlStart(e.target.value);
                    localStorage.setItem('aurex_zakat_hawl_start', e.target.value);
                  }}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block">أرصدة المحافظ والبنوك</span>
                <strong className="text-base text-white">{formatMoney(zakatCalc.cashTotal, currency)}</strong>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block">الذهب والاستثمارات</span>
                <strong className="text-base text-amber-300">{formatMoney(zakatCalc.zakatableInv, currency)}</strong>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block">سلف ليك بره (+)</span>
                <strong className="text-base text-emerald-400">{formatMoney(zakatCalc.goodReceivables, currency)}</strong>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-400 block">ديون حالة السداد (−)</span>
                <strong className="text-base text-rose-400">{formatMoney(zakatCalc.immediateDebts, currency)}</strong>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-400">
                  صافي الوعاء الزكوي: <strong className="text-white">{formatMoney(zakatCalc.netZakatable, currency)}</strong> • ميعاد تمام الحول: <strong className="text-amber-300">{zakatCalc.hawlDueDate}</strong> (
                  {zakatCalc.daysToHawl <= 0 ? 'حالّ ميعاد الزكاة الآن!' : `باقي ${zakatCalc.daysToHawl} يوم`})
                </p>
                <p className="text-2xl font-extrabold text-emerald-400 mt-1">
                  {zakatCalc.reachedNisaab
                    ? `الزكاة المستحقة: ${formatMoney(zakatCalc.zakatDue, currency)}`
                    : 'لم يبلغ المال النصاب الشرعي بعد (لا زكاة واجبة)'}
                </p>
              </div>
              {zakatCalc.zakatDue > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await onAddTransaction({
                      wallet_id: wallets[0]?.id ?? null,
                      type: 'expense',
                      amount: zakatCalc.zakatDue,
                      category: 'other_expense',
                      description: `إخراج زكاة المال السنوية (2.5%)`,
                      date: new Date().toISOString().slice(0, 10),
                      source: 'manual',
                    });
                    const today = new Date().toISOString().slice(0, 10);
                    setHawlStart(today);
                    localStorage.setItem('aurex_zakat_hawl_start', today);
                    setZakatPaidMsg('تقبل الله! تم تسجيل إخراج الزكاة وبدء حول جديد من اليوم ✓');
                  }}
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold"
                >
                  تسجيل إخراج الزكاة في المعاملات
                </button>
              )}
            </div>
            {zakatPaidMsg && <p className="text-xs font-bold text-emerald-400">{zakatPaidMsg}</p>}
          </div>
        </div>
      )}

      {/* ==================== 3. PURCHASE DECISION SIMULATOR ==================== */}
      {subTab === 'simulator' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Calculator className="w-5 h-5 text-amber-400" />
              <span>محاكي القرارات المالية — «هل أقدر أشتري ده دلوقتي؟»</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <input
                type="text"
                value={simItem}
                onChange={(e) => setSimItem(e.target.value)}
                placeholder="الحاجة اللي عايز تشتريها (مثال: موبايل / تكييف)"
                className="md:col-span-2 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              />
              <input
                type="number"
                value={simPrice}
                onChange={(e) => setSimPrice(e.target.value)}
                placeholder={`السعر الإجمالي (${currency})`}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none"
              />
              <select
                value={simMode}
                onChange={(e) => setSimMode(e.target.value as 'installment' | 'cash')}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-amber-300 font-bold outline-none"
              >
                <option value="installment">تقسيط شهري</option>
                <option value="cash">دفع كاش فوري</option>
              </select>
              {simMode === 'installment' && (
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={simMonths}
                    onChange={(e) => setSimMonths(e.target.value)}
                    placeholder="عدد الشهور"
                    title="عدد شهور التقسيط"
                    className="w-1/2 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2.5 text-xs text-white outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    value={simInterestPct}
                    onChange={(e) => setSimInterestPct(e.target.value)}
                    placeholder="فائدة %"
                    title="نسبة الفائدة أو المصاريف الإدارية %"
                    className="w-1/2 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2.5 text-xs text-white outline-none"
                  />
                </div>
              )}
            </div>

            <div
              className={`p-5 rounded-2xl border space-y-3 ${
                simResult.verdict === 'safe'
                  ? 'bg-emerald-950/40 border-emerald-500/40'
                  : simResult.verdict === 'caution'
                  ? 'bg-amber-950/40 border-amber-500/40'
                  : 'bg-rose-950/40 border-rose-500/40'
              }`}
            >
              <h4 className="text-lg font-extrabold text-white">{simResult.title}</h4>
              <p className="text-xs text-slate-200 leading-relaxed">{simResult.advice}</p>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 text-xs">
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">القسط الشهري الجديد</span>
                  <strong className="text-sm text-amber-300">
                    {simMode === 'installment' ? formatMoney(simResult.monthlyInstallment, currency) : 'كاش دفعة واحدة'}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">إجمالي التزاماتك بعد الشراء</span>
                  <strong className="text-sm text-rose-300">{formatMoney(simResult.newMonthlyLoad, currency)}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">نسبة الالتزامات من المرتب</span>
                  <strong className="text-sm text-white">{simResult.dtiPct.toFixed(1)}%</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
                  <span className="text-slate-400 block">المتبقي الحر من مرتبك شهرياً</span>
                  <strong className="text-sm text-emerald-400">{formatMoney(simResult.freeAfterPurchase, currency)}</strong>
                </div>
              </div>

              <p className="text-xs font-bold text-amber-300 pt-1">{simResult.bestTiming}</p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. INFLATION & PRICE RADAR ==================== */}
      {subTab === 'inflation' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-rose-400" />
                <span>رادار الغلاء ومقارنة تضخم مشترياتك ({inflationRadar.curYm} مقارنة بـ {inflationRadar.prevYm})</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                يكشف لك البنود والسلع المتكررة التي سحبت فرق الأسعار عن الشهر الماضي
              </p>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-slate-950 border border-slate-800 text-center">
              <span className="text-[11px] text-slate-400 block">مؤشر تغيّر مصاريفك</span>
              <strong
                className={`text-lg font-extrabold ${
                  inflationRadar.overallPct > 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {inflationRadar.overallPct > 0 ? '+' : ''}
                {inflationRadar.overallPct.toFixed(1)}%
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {inflationRadar.rows.map((r) => (
              <div key={r.cat} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <h4 className="font-extrabold text-white text-sm">{r.label}</h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    الشهر الماضي: {formatMoney(r.prv, currency)} ← الحالي: <strong className="text-white">{formatMoney(r.cur, currency)}</strong>
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-xl text-xs font-extrabold ${
                    r.diff > 0 ? 'bg-rose-500/15 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {r.diff > 0 ? `+${r.changePct.toFixed(0)}% زيادة` : `${r.changePct.toFixed(0)}% توفير`}
                </span>
              </div>
            ))}
          </div>

          {inflationRadar.itemSpikes.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h4 className="text-sm font-extrabold text-amber-300">أكثر المشتريات المتكررة تغيراً في السعر:</h4>
              <div className="space-y-2">
                {inflationRadar.itemSpikes.slice(0, 6).map((it) => (
                  <div key={it.name} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between text-xs">
                    <span className="font-bold text-white">{it.name}</span>
                    <span className={it.pct > 0 ? 'text-rose-400 font-extrabold' : 'text-emerald-400 font-extrabold'}>
                      {formatMoney(it.oldAvg, currency)} ← {formatMoney(it.newAvg, currency)} ({it.pct > 0 ? '+' : ''}
                      {it.pct.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 5. EGYPTIAN BANK / INSTAPAY / VODAFONE CASH SMS PARSER ==================== */}
      {subTab === 'sms' && (
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  قراءة رسائل البنوك وإنستا باي وفودافون كاش تلقائياً
                </h3>
                <p className="text-xs text-slate-400">
                  الصق رسالة (أو مجموعة رسائل معاً) من CIB، الأهلي، بنك مصر، InstaPay، أو فودافون كاش وسيستخرج المبلغ والجهة والمحفظة فوراً!
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {typeof window !== 'undefined' &&
                  Boolean(
                    (window as unknown as { AurexNativeWidget?: { requestSmsPermission?: () => void } })
                      .AurexNativeWidget?.requestSmsPermission
                  ) && (
                    <button
                      type="button"
                      onClick={() => {
                        (
                          window as unknown as { AurexNativeWidget?: { requestSmsPermission?: () => void } }
                        ).AurexNativeWidget?.requestSmsPermission?.();
                        setSmsMsg('تم طلب صلاحية قراءة رسائل البنوك تلقائياً في الخلفية على الأندرويد ✓');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-xs font-extrabold text-emerald-300"
                    >
                      تفعيل القراءة التلقائية للرسائل (Android)
                    </button>
                  )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const clip = await navigator.clipboard.readText();
                      if (clip) {
                        setSmsInput(clip);
                        setParsedSms(parseEgyptianSmsBatch(clip, wallets));
                      }
                    } catch {
                      setSmsMsg('الصق الرسالة داخل المربع بالأسفل.');
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-extrabold text-amber-300 flex items-center gap-1.5"
                >
                  <ClipboardPaste className="w-4 h-4" />
                  <span>لصق تلقائي من الحافظة وتحليل</span>
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={smsInput}
              onChange={(e) => {
                setSmsInput(e.target.value);
                setParsedSms(parseEgyptianSmsBatch(e.target.value, wallets));
              }}
              placeholder='مثال: "تم خصم مبلغ 450.00 ج.م من بطاقتك لدى سوبر ماركت كازيون" أو "تم استلام تحويل لحظي عبر إنستاباي بمبلغ 3,500 جنيه"...'
              className="w-full bg-slate-950 border border-slate-700 rounded-2xl p-3.5 text-xs text-white outline-none leading-relaxed"
            />

            {parsedSms.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-emerald-300">
                    تم اكتشاف {parsedSms.length} معاملة جاهزة للتسميع في محافظك:
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      for (const p of parsedSms) {
                        await onAddTransaction({
                          wallet_id: p.matchedWalletId,
                          type: p.type,
                          amount: p.amount,
                          category: p.category,
                          description: p.description,
                          date: p.date,
                          source: 'sms',
                        });
                      }
                      setSmsMsg(`تم تسجيل وتسميع (${parsedSms.length}) رسائل في المحافظ بنجاح! ✓`);
                      setSmsInput('');
                      setParsedSms([]);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>تسميع الكل في المحافظ الآن</span>
                  </button>
                </div>

                {parsedSms.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ml-2 ${
                          p.type === 'income' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {p.type === 'income' ? 'إيداع / وارد' : 'خصم / مصروف'}
                      </span>
                      <strong className="text-white">{p.description}</strong>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-400">
                        المحفظة: {wallets.find((w) => w.id === p.matchedWalletId)?.name || 'الافتراضية'}
                      </span>
                      <strong className={p.type === 'income' ? 'text-emerald-400' : 'text-rose-400'}>
                        {formatMoney(p.amount, currency)}
                      </strong>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {smsMsg && <p className="text-xs font-bold text-emerald-400">{smsMsg}</p>}
          </div>
        </div>
      )}
    </div>
  );
};
