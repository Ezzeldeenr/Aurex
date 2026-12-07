import {
  ASSET_TYPE_LABELS,
  Budget,
  Investment,
  OBLIGATION_TYPE_LABELS,
  Obligation,
  SavingsGoal,
  Transaction,
  UserSettings,
  Wallet,
  formatMoney,
  getCategoryMeta,
} from '../types';
import { normalizeArabicDigits } from './arabicNlp';

export interface FinancialContext {
  transactions: Transaction[];
  budgets: Budget[];
  goals: SavingsGoal[];
  investments: Investment[];
  obligations: Obligation[];
  wallets: Wallet[];
  settings: UserSettings;
}

export interface SuggestedBudgetItem {
  category: string;
  monthly_limit: number;
}

export interface AdvisorResponse {
  text: string;
  suggestedBudgets?: SuggestedBudgetItem[];
}

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function buildFinancialStats(ctx: FinancialContext) {
  const month = getCurrentMonth();
  const monthTx = ctx.transactions.filter((t) => t.date.startsWith(month));
  const totalIncome = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const netBalance = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? (netBalance / totalIncome) * 100 : 0;

  const byCategory: Record<string, number> = {};
  for (const t of monthTx.filter((x) => x.type === 'expense')) {
    byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
  }

  const sortedCategories = Object.entries(byCategory)
    .map(([id, amount]) => ({ id, label: getCategoryMeta(id).label, amount }))
    .sort((a, b) => b.amount - a.amount);

  const budgetAlerts = ctx.budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const spent = byCategory[b.category] || 0;
      const pct = b.monthly_limit > 0 ? spent / b.monthly_limit : 0;
      return {
        category: getCategoryMeta(b.category).label,
        spent,
        limit: b.monthly_limit,
        pct,
      };
    })
    .filter((x) => x.pct >= 0.75)
    .sort((a, b) => b.pct - a.pct);

  const pendingObligations = ctx.obligations.filter(
    (o) => o.status === 'pending' && o.obligation_type !== 'owed_to_me'
  );
  const totalMonthlyObligations = pendingObligations.reduce((s, o) => s + o.amount, 0);
  const owedToMe = ctx.obligations
    .filter((o) => o.status === 'pending' && o.obligation_type === 'owed_to_me')
    .reduce((s, o) => s + o.amount, 0);

  const totalWalletsBalance = ctx.wallets.reduce((s, w) => s + w.balance, 0);

  const invCost = ctx.investments.reduce((s, i) => s + i.quantity * i.buy_price, 0);
  const invValue = ctx.investments.reduce((s, i) => s + i.quantity * i.current_price, 0);
  const invProfit = invValue - invCost;
  const invRoi = invCost > 0 ? (invProfit / invCost) * 100 : 0;

  return {
    month,
    totalIncome,
    totalExpense,
    netBalance,
    savingsRate,
    byCategory,
    sortedCategories,
    budgetAlerts,
    pendingObligations,
    totalMonthlyObligations,
    owedToMe,
    totalWalletsBalance,
    invCost,
    invValue,
    invProfit,
    invRoi,
  };
}

function extractSalaryFromText(question: string): number | null {
  const norm = normalizeArabicDigits(question);
  const numMatch = norm.match(/(\d{3,7}(?:[.,]\d+)?)/);
  if (!numMatch) return null;
  let val = parseFloat(numMatch[1].replace(',', '.'));
  if (/(\d+)\s*(ألف|الف|الاف|آلاف)/.test(norm) && val < 1000) {
    val *= 1000;
  }
  return val >= 500 ? val : null;
}

export function buildSmartSpendingPlan(
  customSalary: number | null,
  ctx: FinancialContext
): AdvisorResponse {
  const c = ctx.settings.currency;
  const stats = buildFinancialStats(ctx);
  const salary =
    customSalary ||
    (ctx.settings.monthly_income_goal > 0
      ? Math.max(ctx.settings.monthly_income_goal, stats.totalIncome)
      : stats.totalIncome || 15000);

  const salarySource = customSalary
    ? 'المرتب اللي أدخلته'
    : stats.totalIncome > 0
    ? 'إجمالي دخلك المسجل هذا الشهر'
    : 'هدف الدخل الشهري في الإعدادات';

  // 1. Fixed Commitments: Pending obligations (installments, bills, gameya, debts) + logged housing/subscriptions
  const housing = stats.byCategory['housing'] || 0;
  const subscriptions = stats.byCategory['subscriptions'] || 0;
  const obligationsTotal = stats.totalMonthlyObligations;
  const fixedTotal = obligationsTotal + housing + subscriptions;

  // 2. Remaining disposable income after fixed commitments
  const disposable = Math.max(0, salary - fixedTotal);

  // 3. Savings allocation (target 20% of salary, or capped at 35% of disposable if commitments are heavy)
  const idealSavings = Math.min(disposable * 0.35, Math.max(salary * 0.2, 0));
  const livingBudget = Math.max(0, disposable - idealSavings);

  // 4. Smart variable category distribution (adjusted to real spending patterns)
  const groceriesLimit = Math.round((livingBudget * 0.34) / 50) * 50;
  const foodLimit = Math.round((livingBudget * 0.16) / 50) * 50;
  const transportLimit = Math.round((livingBudget * 0.16) / 50) * 50;
  const billsLimit = Math.round((livingBudget * 0.12) / 50) * 50;
  const healthLimit = Math.round((livingBudget * 0.08) / 50) * 50;
  const shoppingLimit = Math.round((livingBudget * 0.07) / 50) * 50;
  const entertainmentLimit = Math.max(0, Math.round((livingBudget * 0.07) / 50) * 50);

  const dailySafeSpend = livingBudget / 30;
  const weeklySafeSpend = livingBudget / 4.3;

  const suggestedBudgets: SuggestedBudgetItem[] = [
    { category: 'groceries', monthly_limit: Math.max(200, groceriesLimit) },
    { category: 'food', monthly_limit: Math.max(150, foodLimit) },
    { category: 'transport', monthly_limit: Math.max(150, transportLimit) },
    { category: 'bills', monthly_limit: Math.max(150, billsLimit) },
    { category: 'health', monthly_limit: Math.max(100, healthLimit) },
    { category: 'shopping', monthly_limit: Math.max(100, shoppingLimit) },
    { category: 'entertainment', monthly_limit: Math.max(100, entertainmentLimit) },
  ];
  if (obligationsTotal > 0) {
    suggestedBudgets.push({ category: 'installments', monthly_limit: Math.round(obligationsTotal) });
  }

  const lines: string[] = [];
  lines.push(`📋 **خطة إدارة المصاريف والميزانية الشهرية**`);
  lines.push(`بناءً على ${salarySource}: **${formatMoney(salary, c)}**`);
  lines.push('');

  lines.push(`1️⃣ **الالتزامات الثابتة والأقساط (تُخصم أول الشهر فوراً):**`);
  if (stats.pendingObligations.length > 0) {
    for (const ob of stats.pendingObligations) {
      lines.push(
        `• ${ob.title} (${OBLIGATION_TYPE_LABELS[ob.obligation_type].label}): ${formatMoney(ob.amount, c)} — استحقاق ${ob.due_date}`
      );
    }
  } else {
    lines.push(`• لا توجد أقساط أو التزامات معلّقة مسجلة حالياً.`);
  }
  if (housing > 0) lines.push(`• إيجار وسكن (من بياناتك): ${formatMoney(housing, c)}`);
  if (subscriptions > 0) lines.push(`• إنترنت واشتراكات: ${formatMoney(subscriptions, c)}`);
  lines.push(`• إجمالي الثوابت والأقساط: **${formatMoney(fixedTotal, c)}** (${((fixedTotal / salary) * 100).toFixed(0)}% من المرتب)`);
  lines.push('');

  if (fixedTotal > salary) {
    lines.push(
      `⚠️ **تنبيه عاجل:** التزاماتك الثابتة (${formatMoney(fixedTotal, c)}) تتجاوز المرتب بمقدار ${formatMoney(fixedTotal - salary, c)}! تحتاج لمراجعة الأقساط أو زيادة الدخل الجانبي فوراً.`
    );
  } else {
    lines.push(`2️⃣ **الادخار وأهدافك (يُحوّل أول الشهر لمحفظة منفصلة أو استثمار):**`);
    lines.push(
      `• المبلغ الموصى بادخاره: **${formatMoney(idealSavings, c)}** (${((idealSavings / salary) * 100).toFixed(0)}% من المرتب)`
    );
    if (ctx.goals.length > 0) {
      const topGoal = ctx.goals[0];
      const rem = Math.max(0, topGoal.target_amount - topGoal.current_amount);
      const monthsToHit = idealSavings > 0 ? Math.ceil(rem / idealSavings) : 0;
      lines.push(
        `• لو وجّهته لهدف "${topGoal.title}" (متبقي ${formatMoney(rem, c)}) هتقفّله خلال حوالي **${monthsToHit} شهر**.`
      );
    }
    lines.push('');

    lines.push(`3️⃣ **توزيع ميزانية المعيشة المتغيرة (${formatMoney(livingBudget, c)}):**`);
    lines.push(`• سوبر ماركت وطلبات البيت: **${formatMoney(groceriesLimit, c)}**`);
    lines.push(`• طعام ومطاعم وكافيهات: **${formatMoney(foodLimit, c)}**`);
    lines.push(`• مواصلات وبنزين: **${formatMoney(transportLimit, c)}**`);
    lines.push(`• فواتير ومرافق إضافية: **${formatMoney(billsLimit, c)}**`);
    lines.push(`• صحة وأدوية: **${formatMoney(healthLimit, c)}**`);
    lines.push(`• تسوق وملابس: **${formatMoney(shoppingLimit, c)}**`);
    lines.push(`• ترفيه وخروجات: **${formatMoney(entertainmentLimit, c)}**`);
    lines.push('');

    lines.push(`4️⃣ **حد الصرف الآمن (عشان الشهر يكفي وتوفر):**`);
    lines.push(`• الحد اليومي الآمن: **${formatMoney(dailySafeSpend, c)} / يوم**`);
    lines.push(`• الحد الأسبوعي الآمن: **${formatMoney(weeklySafeSpend, c)} / أسبوع**`);
    if (stats.totalWalletsBalance > 0) {
      lines.push(`• رصيدك الحالي في المحافظ: ${formatMoney(stats.totalWalletsBalance, c)}`);
    }
    lines.push('');
    lines.push(`✨ اضغط على زر **"تطبيق الخطة على ميزانيات الشهر"** بالأسفل عشان أظبطلك كل الحدود دي تلقائياً في النظام!`);
  }

  return {
    text: lines.join('\n'),
    suggestedBudgets: fixedTotal <= salary ? suggestedBudgets : undefined,
  };
}

function generateLocalAdvice(question: string, ctx: FinancialContext): AdvisorResponse {
  const q = normalizeArabicDigits(question).toLowerCase();
  const c = ctx.settings.currency;
  const stats = buildFinancialStats(ctx);

  // 0. Smart Spending & Management Plan (Salary-based + Obligations + Current Spend)
  if (
    q.includes('خطة') ||
    q.includes('خطه') ||
    q.includes('مرتب') ||
    q.includes('راتب') ||
    q.includes('انفاق') ||
    q.includes('إنفاق') ||
    q.includes('ادارة') ||
    q.includes('إدارة') ||
    q.includes('اداره') ||
    q.includes('وزع') ||
    q.includes('قسم') ||
    q.includes('رتبلي')
  ) {
    const customSalary = extractSalaryFromText(q);
    return buildSmartSpendingPlan(customSalary, ctx);
  }

  // 1. Obligations / Installments / Debts queries
  if (q.includes('قسط') || q.includes('أقساط') || q.includes('اقساط') || q.includes('جمعي') || q.includes('ديون') || q.includes('التزام')) {
    if (stats.pendingObligations.length === 0 && stats.owedToMe === 0) {
      return {
        text: 'لا توجد أقساط أو التزامات معلّقة مسجلة حالياً. تقدر تضيف أقساطك أو جمعياتك من صفحة "الأقساط والديون" عشان أدخلها تلقائياً في خططك المالية.',
      };
    }
    const list = stats.pendingObligations.map(
      (o) => `• ${o.title}: ${formatMoney(o.amount, c)} (استحقاق ${o.due_date})`
    );
    return {
      text: `📅 **ملخص الأقساط والالتزامات القادمة:**\n\n- إجمالي المستحق عليك: **${formatMoney(stats.totalMonthlyObligations, c)}**\n- مستحقات ليك عند آخرين: **${formatMoney(stats.owedToMe, c)}**\n\n${list.join('\n')}\n\n💡 قولي "اعملي خطة مصاريف" وهخصملك الأقساط دي تلقائياً وأوزعلك باقي المرتب!`,
    };
  }

  // 2. Wallets queries
  if (q.includes('محفظ') || q.includes('محافظ') || q.includes('بنك') || q.includes('كاش') || q.includes('انستا') || q.includes('سيولة')) {
    const list = ctx.wallets.map((w) => `• ${w.name}: **${formatMoney(w.balance, c)}**`);
    return {
      text: `💳 **أرصدة محافظك وحساباتك الحالية:**\n\nإجمالي السيولة: **${formatMoney(stats.totalWalletsBalance, c)}**\n\n${list.join('\n')}`,
    };
  }

  // 3. Investment / Portfolio queries
  if (q.includes('استثمار') || q.includes('ذهب') || q.includes('سهم') || q.includes('أسهم') || q.includes('شهاد')) {
    if (ctx.investments.length === 0) {
      return {
        text: 'لا توجد استثمارات مسجلة في محفظتك حتى الآن. يمكنك إضافة الذهب أو الأسهم أو الشهادات من صفحة "محفظة الاستثمار" وسأقوم بتحليل أدائها تلقائياً.',
      };
    }
    const lines = ctx.investments.map((inv) => {
      const val = inv.quantity * inv.current_price;
      const cost = inv.quantity * inv.buy_price;
      const diff = val - cost;
      const pct = cost > 0 ? ((diff / cost) * 100).toFixed(1) : '0';
      return `• ${inv.name} (${ASSET_TYPE_LABELS[inv.asset_type].label}): ${formatMoney(val, c)} (${diff >= 0 ? '+' : ''}${pct}%)`;
    });
    return {
      text: `📊 **تحليل محفظتك الاستثمارية:**\n\n- إجمالي القيمة الحالية: **${formatMoney(stats.invValue, c)}**\n- إجمالي تكلفة الشراء: ${formatMoney(stats.invCost, c)}\n- صافي الربح/الخسارة: **${stats.invProfit >= 0 ? '+' : ''}${formatMoney(stats.invProfit, c)}** (${stats.invRoi.toFixed(1)}%)\n\n${lines.join('\n')}`,
    };
  }

  // 4. Savings goals queries
  if (q.includes('هدف') || q.includes('أهداف') || q.includes('ادخار') || q.includes('طوارئ')) {
    if (ctx.goals.length === 0) {
      return {
        text: 'لم تقم بإضافة أهداف ادخار بعد. أنصحك بالبدء بـ "صندوق الطوارئ" يغطي مصاريف 3 إلى 6 أشهر من صفحة "الميزانية والأهداف".',
      };
    }
    const lines = ctx.goals.map((g) => {
      const pct = g.target_amount > 0 ? Math.min(100, (g.current_amount / g.target_amount) * 100).toFixed(0) : '0';
      const remaining = Math.max(0, g.target_amount - g.current_amount);
      return `• ${g.title}: أنجزت ${pct}% (${formatMoney(g.current_amount, c)} من ${formatMoney(g.target_amount, c)}) — متبقي ${formatMoney(remaining, c)}`;
    });
    return {
      text: `🎯 **متابعة أهداف الادخار:**\n\n${lines.join('\n')}\n\n💡 خصّص 20% من دخلك أول كل شهر لتحقيق أهدافك بشكل أسرع.`,
    };
  }

  // 5. Budget alerts queries
  if (q.includes('ميزاني') || q.includes('سقف') || q.includes('تجاوز') || q.includes('تنبيه')) {
    if (ctx.budgets.length === 0) {
      return {
        text: 'لا توجد ميزانيات شهرية محددة حالياً. قولي "اعملي خطة مصاريف" وهجهزلك الميزانيات تلقائياً بضغطة زر!',
      };
    }
    if (stats.budgetAlerts.length === 0) {
      return {
        text: `✅ **وضع الميزانية ممتاز!**\nكل الفئات حالياً تحت حاجز الـ 75% من السقف الشهري. استمر على نفس الانضباط!`,
      };
    }
    const alertLines = stats.budgetAlerts.map(
      (a) => `• ${a.category}: صرفت ${formatMoney(a.spent, c)} من أصل ${formatMoney(a.limit, c)} (${(a.pct * 100).toFixed(0)}%)`
    );
    return {
      text: `⚠️ **تنبيهات الميزانية هذا الشهر:**\n\n${alertLines.join('\n')}\n\n💡 حاول تقليل الصرف في هذه الفئات خلال الأيام المتبقية من الشهر.`,
    };
  }

  // 6. Savings advice
  if (q.includes('اوفر') || q.includes('أوفر') || q.includes('توفير') || q.includes('نصيح') || q.includes('نصائح')) {
    const customSalary = extractSalaryFromText(q);
    return buildSmartSpendingPlan(customSalary, ctx);
  }

  // 7. Top spending
  if (q.includes('أكتر') || q.includes('اكتر') || q.includes('فين') || q.includes('أعلى') || q.includes('اعلى')) {
    if (stats.sortedCategories.length === 0) {
      return { text: 'لا توجد مصاريف مسجلة هذا الشهر حتى الآن.' };
    }
    const top4 = stats.sortedCategories.slice(0, 4).map((cat, idx) => {
      const share = stats.totalExpense > 0 ? ((cat.amount / stats.totalExpense) * 100).toFixed(1) : '0';
      return `${idx + 1}. **${cat.label}**: ${formatMoney(cat.amount, c)} (${share}% من إجمالي المصاريف)`;
    });
    return {
      text: `🔍 **أعلى بنود الصرف هذا الشهر:**\n\n${top4.join('\n')}\n\nإجمالي مصاريفك حتى الآن: **${formatMoney(stats.totalExpense, c)}**.`,
    };
  }

  // 8. Default comprehensive summary
  const topCatText = stats.sortedCategories[0]
    ? `أعلى بند صرف هو **${stats.sortedCategories[0].label}** (${formatMoney(stats.sortedCategories[0].amount, c)}).`
    : 'لم تسجل مصاريف بعد هذا الشهر.';

  return {
    text: `📈 **ملخص وضعك المالي لشهر ${stats.month}:**\n\n- إجمالي الدخل: **${formatMoney(stats.totalIncome, c)}**\n- إجمالي المصاريف: **${formatMoney(stats.totalExpense, c)}**\n- صافي الفائض المتاح: **${formatMoney(stats.netBalance, c)}** (نسبة الادخار: ${stats.savingsRate.toFixed(1)}%)\n- أقساط والتزامات قادمة: **${formatMoney(stats.totalMonthlyObligations, c)}**\n- إجمالي سيولة المحافظ: **${formatMoney(stats.totalWalletsBalance, c)}**\n\n${topCatText}\n\n💡 جرب تقولي: *"مرتبي 18000 اعملي خطة مصاريف وإدارة"* أو *"بناءً على المرتب اديني خطة إنفاق"*.`,
  };
}

export async function askFinancialAdvisor(
  question: string,
  ctx: FinancialContext
): Promise<AdvisorResponse> {
  const { ai_provider, ollama_url, ollama_model, gemini_api_key, currency } = ctx.settings;
  const stats = buildFinancialStats(ctx);
  const localResp = generateLocalAdvice(question, ctx);

  const systemPrompt = `أنت "ميزان"، مستشار مالي ذكي يتحدث بالعربية السلسة والمصرية المهذبة.
بيانات المستخدم الفعلية لهذا الشهر (${stats.month}):
- الدخل المسجل: ${stats.totalIncome} ${currency}
- المصاريف المسجلة: ${stats.totalExpense} ${currency}
- الأقساط والالتزامات القادمة: ${stats.totalMonthlyObligations} ${currency} (${stats.pendingObligations.map((o) => `${o.title}: ${o.amount}`).join('، ')})
- رصيد المحافظ: ${stats.totalWalletsBalance} ${currency}
- أعلى بنود الصرف: ${stats.sortedCategories.slice(0, 5).map((x) => `${x.label}: ${x.amount}`).join('، ')}
- قيمة الاستثمارات: ${stats.invValue} ${currency}
- أهداف الادخار: ${ctx.goals.map((g) => `${g.title} (${g.current_amount}/${g.target_amount})`).join('، ')}
إذا طلب المستخدم خطة مصاريف أو إدارة لمرتب معين، اخصم الأقساط والالتزامات أولاً، ثم حدد الادخار، ثم وزّع الباقي على بنود المعيشة مع حساب الحد اليومي الآمن.`;

  if (ai_provider === 'ollama' && ollama_url) {
    try {
      const res = await fetch(`${ollama_url.replace(/\/$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: ollama_model || 'llama3.2',
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: question },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.message?.content) {
          return { text: data.message.content, suggestedBudgets: localResp.suggestedBudgets };
        }
      }
    } catch {
      return localResp;
    }
  }

  if (ai_provider === 'gemini' && gemini_api_key.trim()) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          gemini_api_key.trim()
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${systemPrompt}\n\nسؤال المستخدم: ${question}` }] }],
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) return { text: reply, suggestedBudgets: localResp.suggestedBudgets };
      }
    } catch {
      return localResp;
    }
  }

  return localResp;
}
