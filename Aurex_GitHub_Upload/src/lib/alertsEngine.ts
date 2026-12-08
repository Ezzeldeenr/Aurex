import {
  Budget,
  EXPENSE_CATEGORIES,
  Obligation,
  Transaction,
  formatMoney,
  getCategoryMeta,
} from '../types';

export type AlertSeverity = 'critical' | 'warning' | 'info' | 'success';

export interface ConsumptionAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  categoryId?: string;
  transactionId?: number;
  metric?: string;
}

export interface CategoryConsumption {
  categoryId: string;
  label: string;
  color: string;
  spent: number;
  count: number;
  sharePct: number;
  dailyAverage: number;
  budgetLimit: number | null;
  budgetUsedPct: number | null;
  status: 'safe' | 'warning' | 'danger';
  transactions: Transaction[];
}

export interface ConsumptionAnalytics {
  month: string;
  daysElapsed: number;
  daysInMonth: number;
  daysRemaining: number;
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  dailyBurnRate: number;
  projectedMonthExpense: number;
  savingsRate: number;
  categories: CategoryConsumption[];
  alerts: ConsumptionAlert[];
}

export function analyzeConsumption(
  transactions: Transaction[],
  budgets: Budget[],
  currency: string,
  obligations: Obligation[] = []
): ConsumptionAnalytics {
  const now = new Date();
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const month = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const daysElapsed = Math.max(1, now.getDate());
  const daysRemaining = Math.max(0, daysInMonth - daysElapsed);

  // Exclude ONLY internal wallet-to-wallet transfers (source === 'transfer'); external transfers count under 'التحويلات'!
  const monthTx = transactions.filter((t) => t.date.startsWith(month) && t.source !== 'transfer');
  const incomeTx = monthTx.filter((t) => t.type === 'income');
  const expenseTx = monthTx.filter((t) => t.type === 'expense');

  const totalIncome = incomeTx.reduce((s, t) => s + t.amount, 0);
  const totalExpense = expenseTx.reduce((s, t) => s + t.amount, 0);
  const netBalance = totalIncome - totalExpense;
  const dailyBurnRate = totalExpense / daysElapsed;
  const projectedMonthExpense = dailyBurnRate * daysInMonth;
  const savingsRate = totalIncome > 0 ? (netBalance / totalIncome) * 100 : 0;

  const budgetMap = new Map<string, Budget>();
  for (const b of budgets.filter((x) => x.month === month)) {
    budgetMap.set(b.category, b);
  }

  // Group expenses by category
  const grouped = new Map<string, Transaction[]>();
  for (const t of expenseTx) {
    const arr = grouped.get(t.category) || [];
    arr.push(t);
    grouped.set(t.category, arr);
  }

  // Include all expense categories that have spending OR an active budget
  const activeCatIds = new Set<string>([
    ...grouped.keys(),
    ...budgetMap.keys(),
  ]);

  const categories: CategoryConsumption[] = [...activeCatIds]
    .map((catId) => {
      const meta = getCategoryMeta(catId);
      const txs = grouped.get(catId) || [];
      const spent = txs.reduce((s, t) => s + t.amount, 0);
      const budget = budgetMap.get(catId);
      const budgetLimit = budget ? budget.monthly_limit : null;
      const budgetUsedPct = budgetLimit && budgetLimit > 0 ? (spent / budgetLimit) * 100 : null;
      const status: CategoryConsumption['status'] =
        budgetUsedPct !== null && budgetUsedPct >= 100
          ? 'danger'
          : budgetUsedPct !== null && budgetUsedPct >= 80
          ? 'warning'
          : 'safe';

      return {
        categoryId: catId,
        label: meta.label,
        color: meta.color,
        spent,
        count: txs.length,
        sharePct: totalExpense > 0 ? (spent / totalExpense) * 100 : 0,
        dailyAverage: spent / daysElapsed,
        budgetLimit,
        budgetUsedPct,
        status,
        transactions: txs.sort((a, b) => b.date.localeCompare(a.date)),
      };
    })
    .sort((a, b) => b.spent - a.spent);

  const alerts: ConsumptionAlert[] = [];

  // 1. Over-budget & near-budget alerts
  for (const cat of categories) {
    if (cat.budgetLimit !== null && cat.budgetUsedPct !== null) {
      if (cat.budgetUsedPct >= 100) {
        const over = cat.spent - cat.budgetLimit;
        alerts.push({
          id: `over-${cat.categoryId}`,
          severity: 'critical',
          title: `تجاوزت سقف بند "${cat.label}"`,
          message: `صرفت ${formatMoney(cat.spent, currency)} بزيادة ${formatMoney(over, currency)} عن الحد الشهري (${formatMoney(cat.budgetLimit, currency)}).`,
          categoryId: cat.categoryId,
          metric: `${cat.budgetUsedPct.toFixed(0)}%`,
        });
      } else if (cat.budgetUsedPct >= 80) {
        const left = cat.budgetLimit - cat.spent;
        alerts.push({
          id: `warn-${cat.categoryId}`,
          severity: 'warning',
          title: `اقتربت من سقف "${cat.label}"`,
          message: `استهلكت ${cat.budgetUsedPct.toFixed(0)}% من الميزانية — متبقي ${formatMoney(left, currency)} فقط لباقي الشهر.`,
          categoryId: cat.categoryId,
          metric: `${cat.budgetUsedPct.toFixed(0)}%`,
        });
      }
    }
  }

  // 2. Burn rate projection alert
  if (totalIncome > 0 && projectedMonthExpense > totalIncome && daysElapsed >= 3) {
    alerts.push({
      id: 'burn-rate-high',
      severity: 'critical',
      title: 'معدل الاستهلاك اليومي مرتفع!',
      message: `معدل صرفك اليومي ${formatMoney(dailyBurnRate, currency)}. لو استمريت بنفس الوتيرة هتصرف ${formatMoney(projectedMonthExpense, currency)} قبل نهاية الشهر (أعلى من دخلك).`,
      metric: `${formatMoney(dailyBurnRate, currency)}/يوم`,
    });
  } else if (totalExpense > 0) {
    alerts.push({
      id: 'burn-rate-info',
      severity: 'info',
      title: 'معدل الاستهلاك اليومي الحالي',
      message: `متوسط صرفك اليومي ${formatMoney(dailyBurnRate, currency)} — التوقع الإجمالي لآخر الشهر حوالي ${formatMoney(projectedMonthExpense, currency)}.`,
      metric: `${formatMoney(dailyBurnRate, currency)}/يوم`,
    });
  }

  // 3. Top spending concentration alert
  const topCat = categories[0];
  if (topCat && topCat.sharePct >= 35 && totalExpense > 0) {
    alerts.push({
      id: `concentration-${topCat.categoryId}`,
      severity: 'warning',
      title: `بند "${topCat.label}" يستهلك ${topCat.sharePct.toFixed(0)}% من مصاريفك`,
      message: `أكبر بند صرف هذا الشهر هو "${topCat.label}" بإجمالي ${formatMoney(topCat.spent, currency)} (${topCat.count} معاملات). اضغط لعرض كل تفاصيله.`,
      categoryId: topCat.categoryId,
      metric: `${topCat.sharePct.toFixed(0)}%`,
    });
  }

  // 4. Unusual single large expense alert
  if (expenseTx.length >= 3) {
    const avgTx = totalExpense / expenseTx.length;
    const biggest = [...expenseTx].sort((a, b) => b.amount - a.amount)[0];
    if (biggest && biggest.amount > avgTx * 2.2) {
      alerts.push({
        id: `spike-${biggest.id}`,
        severity: 'warning',
        title: `مصروف كبير غير معتاد: ${biggest.description}`,
        message: `معاملة بقيمة ${formatMoney(biggest.amount, currency)} في بند "${getCategoryMeta(biggest.category).label}" (أعلى من متوسط معاملاتك البالغ ${formatMoney(avgTx, currency)}).`,
        transactionId: biggest.id,
        metric: formatMoney(biggest.amount, currency),
      });
    }
  }

  // 5. Savings rate check
  if (totalIncome > 0 && savingsRate < 20) {
    alerts.push({
      id: 'low-savings',
      severity: 'warning',
      title: 'نسبة الادخار أقل من 20%',
      message: `نسبة ادخارك الحالية ${savingsRate.toFixed(1)}% فقط. يُنصح بتقليل المصاريف غير الأساسية للوصول إلى 20% على الأقل.`,
      metric: `${savingsRate.toFixed(1)}%`,
    });
  } else if (totalIncome > 0 && savingsRate >= 25) {
    alerts.push({
      id: 'great-savings',
      severity: 'success',
      title: 'أداء ادخاري ممتاز هذا الشهر!',
      message: `نجحت في الاحتفاظ بنسبة ${savingsRate.toFixed(1)}% من دخلك كفائض (${formatMoney(netBalance, currency)}).`,
      metric: `${savingsRate.toFixed(1)}%`,
    });
  }

  // 6. Upcoming / Overdue Obligations (Installments, Bills, Debts)
  const todayMs = new Date().setHours(0, 0, 0, 0);
  for (const ob of obligations.filter((o) => o.status === 'pending')) {
    const days = Math.ceil((new Date(ob.due_date).getTime() - todayMs) / 86400000);
    if (days <= 5) {
      alerts.unshift({
        id: `ob-${ob.id}`,
        severity: days < 0 ? 'critical' : 'warning',
        title: `استحقاق قريب: ${ob.title}`,
        message:
          days < 0
            ? `متأخر منذ ${Math.abs(days)} يوم بمبلغ ${formatMoney(ob.amount, currency)} (${ob.person_or_entity || 'التزام'}).`
            : days === 0
            ? `مستحق اليوم بمبلغ ${formatMoney(ob.amount, currency)}!`
            : `متبقي ${days} أيام على استحقاق مبلغ ${formatMoney(ob.amount, currency)}.`,
        metric: formatMoney(ob.amount, currency),
      });
    }
  }

  // Also ensure we know total catalog of expense categories
  void EXPENSE_CATEGORIES;

  return {
    month,
    daysElapsed,
    daysInMonth,
    daysRemaining,
    totalIncome,
    totalExpense,
    netBalance,
    dailyBurnRate,
    projectedMonthExpense,
    savingsRate,
    categories,
    alerts,
  };
}
