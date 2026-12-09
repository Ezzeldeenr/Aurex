import { Budget, formatMoney, getCategoryMeta, Obligation, Transaction, Wallet } from '../types';

export interface WalletClosingRow {
  id: number;
  name: string;
  wallet_type: string;
  openingBalance: number;
  todayIn: number;
  todayOut: number;
  closingBalance: number;
}

export interface BudgetCapRow {
  category: string;
  label: string;
  limit: number;
  spent: number;
  remaining: number;
  percent: number;
  status: 'safe' | 'warning' | 'exceeded';
}

export interface DailyClosingData {
  date: string; // YYYY-MM-DD
  generatedAt: string;
  userName: string;
  userPhone?: string;
  currency: string;
  openingBalance: number;
  todayIncome: number;
  todayExpense: number;
  todayNet: number;
  closingBalance: number;
  todayTransactions: Transaction[];
  wallets: WalletClosingRow[];
  budgetCaps: BudgetCapRow[];
  upcomingObligations?: Array<{ title: string; amount: number; due_date: string; person_or_entity: string }>;
}

export function normalizeEgyptianWhatsAppPhone(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return `2${digits}`;
  if (digits.startsWith('20') && digits.length >= 12) return digits;
  return digits;
}

export function computeDailyClosingData(params: {
  transactions: Transaction[];
  wallets: Wallet[];
  budgets: Budget[];
  obligations?: Obligation[];
  currency: string;
  userName: string;
  userPhone?: string;
  date?: string;
}): DailyClosingData {
  const date = params.date || new Date().toISOString().slice(0, 10);
  const ym = date.slice(0, 7);

  const todayTransactions = params.transactions
    .filter((t) => t.date === date)
    .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));

  const todayIncome = todayTransactions
    .filter((t) => t.type === 'income' && t.source !== 'transfer')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const todayExpense = todayTransactions
    .filter((t) => t.type === 'expense' && t.source !== 'transfer')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const todayNet = todayIncome - todayExpense;
  const closingBalance = params.wallets.reduce((s, w) => s + Number(w.balance || 0), 0);
  const openingBalance = closingBalance - todayNet;

  const wallets: WalletClosingRow[] = params.wallets.map((w) => {
    const wTx = todayTransactions.filter((t) => t.wallet_id === w.id);
    const todayIn = wTx
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const todayOut = wTx
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const closeBal = Number(w.balance || 0);
    const openBal = closeBal - (todayIn - todayOut);
    return {
      id: w.id,
      name: w.name,
      wallet_type: w.wallet_type,
      openingBalance: openBal,
      todayIn,
      todayOut,
      closingBalance: closeBal,
    };
  });

  const monthExpenses = params.transactions.filter(
    (t) => t.type === 'expense' && t.source !== 'transfer' && t.date.startsWith(ym)
  );
  const spentByCat: Record<string, number> = {};
  for (const t of monthExpenses) {
    spentByCat[t.category] = (spentByCat[t.category] || 0) + Number(t.amount || 0);
  }

  const monthBudgets = params.budgets.filter((b) => !b.month || b.month === ym);
  const budgetCaps: BudgetCapRow[] = monthBudgets.map((b) => {
    const spent = spentByCat[b.category] || 0;
    const limit = Number(b.monthly_limit || 0);
    const remaining = limit - spent;
    const percent = limit > 0 ? Math.round((spent / limit) * 100) : 0;
    const status: 'safe' | 'warning' | 'exceeded' =
      percent >= 100 ? 'exceeded' : percent >= (b.alert_threshold || 80) ? 'warning' : 'safe';
    return {
      category: b.category,
      label: getCategoryMeta(b.category).label,
      limit,
      spent,
      remaining,
      percent,
      status,
    };
  });

  const upcomingObligations = (params.obligations || [])
    .filter((o) => o.status !== 'paid')
    .sort((a, b) => (a.due_date || '').localeCompare(b.due_date || ''))
    .slice(0, 8)
    .map((o) => ({
      title: o.title,
      amount: o.amount,
      due_date: o.due_date,
      person_or_entity: o.person_or_entity || '—',
    }));

  return {
    date,
    generatedAt: new Date().toLocaleString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }),
    userName: params.userName,
    userPhone: params.userPhone,
    currency: params.currency,
    openingBalance,
    todayIncome,
    todayExpense,
    todayNet,
    closingBalance,
    todayTransactions,
    wallets,
    budgetCaps,
    upcomingObligations,
  };
}

export function buildDailyClosingWhatsAppText(data: DailyClosingData): string {
  const c = data.currency;
  const walletLines = data.wallets
    .map((w) => `- ${w.name}: *${formatMoney(w.closingBalance, c)}*`)
    .join('\n');

  const capLines = data.budgetCaps
    .map((b) => {
      const tag = b.status === 'exceeded' ? '[تجاوز]' : b.status === 'warning' ? '[قريب]' : '[آمن]';
      return `- ${b.label}: ${formatMoney(b.spent, c)} / ${formatMoney(b.limit, c)} (${b.percent}%) ${tag}`;
    })
    .join('\n');

  const txLines = data.todayTransactions
    .slice(0, 12)
    .map((t) => {
      const sign = t.type === 'income' ? '+' : '-';
      const cat = getCategoryMeta(t.category).label;
      return `- ${sign}${formatMoney(t.amount, c)} | ${t.description || cat}`;
    })
    .join('\n');

  return [
    `*تقرير تقفيل اليوم المالي - Aurex*`,
    `الحساب: *${data.userName}*`,
    `التاريخ: ${data.date}`,
    `------------------`,
    `رصيد اول اليوم: *${formatMoney(data.openingBalance, c)}*`,
    `اجمالي الوارد اليوم: *+${formatMoney(data.todayIncome, c)}*`,
    `اجمالي المنصرف اليوم: *-${formatMoney(data.todayExpense, c)}*`,
    `صافي حركة اليوم: *${data.todayNet >= 0 ? '+' : ''}${formatMoney(data.todayNet, c)}*`,
    `*رصيد اخر اليوم: ${formatMoney(data.closingBalance, c)}*`,
    walletLines ? `\n*ارصدة المحافظ والحسابات:*\n${walletLines}` : '',
    capLines ? `\n*الاسقف والميزانيات الشهرية:*\n${capLines}` : '',
    txLines
      ? `\n*حركات اليوم (${data.todayTransactions.length} حركة):*\n${txLines}${
          data.todayTransactions.length > 12 ? '\n... (باقي الحركات بالتفصيل في ملف PDF)' : ''
        }`
      : '\nلا توجد حركات مسجلة اليوم.',
    `\nتم الاصدار بواسطة *Aurex Pro*.`,
  ]
    .filter(Boolean)
    .join('\n');
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildDailyClosingHtml(data: DailyClosingData): string {
  const c = data.currency;
  const walletMap = new Map(data.wallets.map((w) => [w.id, w.name]));

  const walletRowsHtml = data.wallets
    .map(
      (w) => `
      <tr>
        <td><strong>${escapeHtml(w.name)}</strong></td>
        <td>${formatMoney(w.openingBalance, c)}</td>
        <td class="pos">+${formatMoney(w.todayIn, c)}</td>
        <td class="neg">-${formatMoney(w.todayOut, c)}</td>
        <td><strong>${formatMoney(w.closingBalance, c)}</strong></td>
      </tr>`
    )
    .join('');

  const txRowsHtml =
    data.todayTransactions.length > 0
      ? data.todayTransactions
          .map((t) => {
            const cat = getCategoryMeta(t.category).label;
            const wName = t.wallet_id ? walletMap.get(t.wallet_id) || '—' : '—';
            const isInc = t.type === 'income';
            return `
            <tr>
              <td>${escapeHtml(t.description || cat)}</td>
              <td>${escapeHtml(cat)}</td>
              <td>${escapeHtml(wName)}</td>
              <td><span class="badge ${isInc ? 'badge-in' : 'badge-out'}">${isInc ? 'وارد' : 'منصرف'}</span></td>
              <td class="${isInc ? 'pos' : 'neg'}"><strong>${isInc ? '+' : '-'}${formatMoney(t.amount, c)}</strong></td>
            </tr>`;
          })
          .join('')
      : `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:18px;">لا توجد حركات مالية مسجلة في هذا اليوم</td></tr>`;

  const capsRowsHtml =
    data.budgetCaps.length > 0
      ? data.budgetCaps
          .map((b) => {
            const cls =
              b.status === 'exceeded' ? 'neg' : b.status === 'warning' ? 'warn' : 'pos';
            const statusLabel =
              b.status === 'exceeded' ? 'تجاوز السقف' : b.status === 'warning' ? 'قريب من السقف' : 'آمن';
            return `
            <tr>
              <td><strong>${escapeHtml(b.label)}</strong></td>
              <td>${formatMoney(b.limit, c)}</td>
              <td>${formatMoney(b.spent, c)}</td>
              <td class="${b.remaining < 0 ? 'neg' : 'pos'}">${formatMoney(b.remaining, c)}</td>
              <td class="${cls}"><strong>${b.percent}% (${statusLabel})</strong></td>
            </tr>`;
          })
          .join('')
      : `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:14px;">لم يتم تحديد أسقف ميزانية شهرية بعد</td></tr>`;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>تقرير تقفيل اليوم - Aurex (${data.date})</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
      background: #ffffff;
      color: #0f172a;
      margin: 0;
      padding: 20px;
      direction: rtl;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: linear-gradient(135deg, #020617 0%, #0f172a 70%, #1e293b 100%);
      color: #fff;
      padding: 20px 24px;
      border-radius: 16px;
      border-bottom: 4px solid #f59e0b;
      margin-bottom: 18px;
    }
    .brand h1 { margin: 0; font-size: 22px; color: #fbbf24; letter-spacing: 0.5px; }
    .brand p { margin: 4px 0 0; font-size: 12px; color: #cbd5e1; }
    .meta { text-align: left; font-size: 12px; color: #e2e8f0; line-height: 1.7; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 20px;
    }
    .kpi {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 12px 14px;
      background: #f8fafc;
    }
    .kpi.closing {
      background: #fffbeb;
      border-color: #f59e0b;
    }
    .kpi label { display: block; font-size: 11px; color: #64748b; margin-bottom: 4px; }
    .kpi .val { font-size: 17px; font-weight: 800; color: #0f172a; }
    .section-title {
      font-size: 14px;
      font-weight: 800;
      color: #0f172a;
      margin: 18px 0 8px;
      padding-right: 10px;
      border-right: 4px solid #f59e0b;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      margin-bottom: 14px;
    }
    th {
      background: #0f172a;
      color: #f8fafc;
      padding: 9px 10px;
      text-align: right;
      font-weight: 700;
    }
    td {
      padding: 8px 10px;
      border-bottom: 1px solid #e2e8f0;
      text-align: right;
    }
    tr:nth-child(even) td { background: #f8fafc; }
    .pos { color: #059669; }
    .neg { color: #e11d48; }
    .warn { color: #d97706; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
    }
    .badge-in { background: #d1fae5; color: #065f46; }
    .badge-out { background: #ffe4e6; color: #9f1239; }
    .footer {
      margin-top: 22px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      color: #64748b;
    }
    .print-bar {
      display: flex;
      gap: 10px;
      justify-content: center;
      margin-bottom: 16px;
    }
    .print-bar button {
      padding: 10px 20px;
      border-radius: 10px;
      border: none;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
    }
    .btn-pdf { background: #f59e0b; color: #020617; }
    .btn-wa { background: #10b981; color: #fff; }
    @media print {
      .print-bar { display: none !important; }
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button class="btn-pdf" onclick="window.print()">حفظ / طباعة التقرير بصيغة PDF</button>
  </div>
  <div class="header">
    <div class="brand">
      <h1>AUREX • تقرير تقفيل اليوم المالي</h1>
      <p>كشف حساب يومي شامل — الأرصدة، الحركات، والأسقف الشهرية</p>
    </div>
    <div class="meta">
      <div><strong>صاحب الحساب:</strong> ${escapeHtml(data.userName)}</div>
      ${data.userPhone ? `<div><strong>رقم التليفون:</strong> ${escapeHtml(data.userPhone)}</div>` : ''}
      <div><strong>تاريخ التقفيل:</strong> ${escapeHtml(data.date)}</div>
      <div><strong>وقت الإصدار:</strong> ${escapeHtml(data.generatedAt)}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <label>رصيد أول اليوم</label>
      <div class="val">${formatMoney(data.openingBalance, c)}</div>
    </div>
    <div class="kpi">
      <label>إجمالي الوارد اليوم</label>
      <div class="val pos">+${formatMoney(data.todayIncome, c)}</div>
    </div>
    <div class="kpi">
      <label>إجمالي المنصرف اليوم</label>
      <div class="val neg">-${formatMoney(data.todayExpense, c)}</div>
    </div>
    <div class="kpi closing">
      <label>رصيد آخر اليوم (الإجمالي)</label>
      <div class="val">${formatMoney(data.closingBalance, c)}</div>
    </div>
  </div>

  <div class="section-title">أرصدة المحافظ والحسابات وحركة اليوم</div>
  <table>
    <thead>
      <tr>
        <th>الحساب / المحفظة</th>
        <th>رصيد أول اليوم</th>
        <th>وارد اليوم</th>
        <th>منصرف اليوم</th>
        <th>رصيد آخر اليوم</th>
      </tr>
    </thead>
    <tbody>${walletRowsHtml}</tbody>
  </table>

  <div class="section-title">تفاصيل حركات اليوم (${data.todayTransactions.length} حركة)</div>
  <table>
    <thead>
      <tr>
        <th>الوصف / البيان</th>
        <th>التصنيف</th>
        <th>المحفظة</th>
        <th>النوع</th>
        <th>المبلغ</th>
      </tr>
    </thead>
    <tbody>${txRowsHtml}</tbody>
  </table>

  <div class="section-title">تقرير الأسقف والميزانيات الشهرية</div>
  <table>
    <thead>
      <tr>
        <th>البند / التصنيف</th>
        <th>السقف الشهري</th>
        <th>المصروف حتى اليوم</th>
        <th>المتبقي</th>
        <th>نسبة الاستهلاك</th>
      </tr>
    </thead>
    <tbody>${capsRowsHtml}</tbody>
  </table>

  <div class="footer">
    <span>تم إنشاء هذا التقرير تلقائياً بواسطة نظام Aurex Pro</span>
    <span>صافي حركة اليوم: ${data.todayNet >= 0 ? '+' : ''}${formatMoney(data.todayNet, c)}</span>
  </div>
</body>
</html>`;
}

export function printDailyClosingPdf(data: DailyClosingData): boolean {
  const html = buildDailyClosingHtml(data);
  try {
    // Hidden iframe print: triggers Save-as-PDF / Print dialog WITHOUT leaving or trapping the app!
    const oldFrame = document.getElementById('aurex-daily-closing-print-frame');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'aurex-daily-closing-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          // ignore
        }
        setTimeout(() => iframe.remove(), 30000);
      }, 300);
      return true;
    }
  } catch {
    // fallback below
  }

  // Fallback: direct file download (never navigates away!)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Aurex-Daily-Closing-${data.date}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

export function openDailyClosingPdfWindow(data: DailyClosingData): boolean {
  return printDailyClosingPdf(data);
}

/**
 * Builds a genuine, crisp Arabic-RTL .pdf File on Mobile/Web using native Canvas text shaping
 * wrapped in a standard PDF 1.4 binary container (zero garbled Arabic letters, zero dependencies!).
 */
export async function generateMobileDailyClosingPdfFile(data: DailyClosingData): Promise<File> {
  const W = 1240;
  const H = 1754; // A4 @ 150dpi
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const c = data.currency;
  const M = 48; // Margin
  const innerW = W - M * 2;
  const walletMap = new Map(data.wallets.map((w) => [w.id, w.name]));

  // Crisp luxury banking white background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, W - 44, H - 44);

  // Header Banner (Obsidian + Matte Gold accent)
  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(M, M, innerW, 138);
  ctx.fillStyle = '#d4af37';
  ctx.fillRect(M, M + 132, innerW, 6);

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e5c56b';
  ctx.font = 'bold 34px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText('AUREX • التقرير المالي التفصيلي لتقفيل اليوم', W - M - 28, M + 56);

  ctx.fillStyle = '#d4d4dc';
  ctx.font = '20px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(
    `صاحب الحساب: ${data.userName}${data.userPhone ? `   |   تليفون: ${data.userPhone}` : ''}`,
    W - M - 28,
    M + 100
  );

  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 20px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(`التاريخ: ${data.date}`, M + 28, M + 56);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(`الإصدار: ${data.generatedAt}`, M + 28, M + 96);

  // Section 1: 4 Executive KPI Cards
  let y = M + 162;
  const kpis = [
    { label: 'رصيد أول اليوم', val: formatMoney(data.openingBalance, c), bg: '#f8fafc', br: '#cbd5e1', fg: '#0f172a' },
    { label: 'إجمالي الوارد اليوم', val: `+${formatMoney(data.todayIncome, c)}`, bg: '#ecfdf5', br: '#6ee7b7', fg: '#047857' },
    { label: 'إجمالي المنصرف اليوم', val: `-${formatMoney(data.todayExpense, c)}`, bg: '#fff1f2', br: '#fda4af', fg: '#be123c' },
    { label: 'رصيد آخر اليوم', val: formatMoney(data.closingBalance, c), bg: '#fffbeb', br: '#d4af37', fg: '#92400e' },
  ];
  const cardW = (innerW - 36) / 4;
  kpis.forEach((k, idx) => {
    const x = W - M - (idx + 1) * cardW - idx * 12;
    ctx.fillStyle = k.bg;
    ctx.fillRect(x, y, cardW, 96);
    ctx.strokeStyle = k.br;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, cardW, 96);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 17px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(k.label, x + cardW - 14, y + 32);
    ctx.fillStyle = k.fg;
    ctx.font = 'bold 24px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(k.val, x + cardW - 14, y + 74);
  });

  y += 124;

  // Helper: Draw Section Title + Structured Multi-Column Table
  const drawTable = (
    title: string,
    cols: Array<{ label: string; width: number; align?: 'right' | 'center' | 'left' }>,
    rows: Array<Array<{ text: string; color?: string; bold?: boolean }>>,
    emptyMsg: string
  ) => {
    if (y > H - 180) return;
    // Section Header
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(W - M - 7, y - 22, 7, 26);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 22px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(title, W - M - 20, y);
    y += 16;

    // Table Header Row
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(M, y, innerW, 38);
    let cx = W - M;
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 17px Cairo, Tahoma, Arial, sans-serif';
    for (const col of cols) {
      const colLeft = cx - col.width;
      ctx.textAlign = col.align || 'right';
      const tx = col.align === 'center' ? colLeft + col.width / 2 : col.align === 'left' ? colLeft + 10 : cx - 10;
      ctx.fillText(col.label, tx, y + 25);
      cx = colLeft;
    }
    y += 38;

    // Table Body
    if (rows.length === 0) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(M, y, innerW, 40);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(M, y, innerW, 40);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748b';
      ctx.font = '17px Cairo, Tahoma, Arial, sans-serif';
      ctx.fillText(emptyMsg, W / 2, y + 26);
      y += 58;
      return;
    }

    rows.forEach((row, rIdx) => {
      if (y > H - 90) return;
      ctx.fillStyle = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
      ctx.fillRect(M, y, innerW, 36);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(M, y, innerW, 36);

      let rx = W - M;
      cols.forEach((col, cIdx) => {
        const colLeft = rx - col.width;
        const cell = row[cIdx] || { text: '—' };
        ctx.fillStyle = cell.color || '#0f172a';
        ctx.font = `${cell.bold ? 'bold ' : ''}16px Cairo, Tahoma, Arial, sans-serif`;
        ctx.textAlign = col.align || 'right';
        const tx = col.align === 'center' ? colLeft + col.width / 2 : col.align === 'left' ? colLeft + 10 : rx - 10;
        ctx.fillText(String(cell.text).slice(0, 34), tx, y + 24);
        rx = colLeft;
      });
      y += 36;
    });

    y += 28;
  };

  // Section 2: Wallets Table (5 clean aligned columns)
  drawTable(
    'أولاً: أرصدة المحافظ والحسابات وحركة اليوم',
    [
      { label: 'المحفظة / الحساب', width: 344, align: 'right' },
      { label: 'أول اليوم', width: 200, align: 'center' },
      { label: 'وارد اليوم', width: 200, align: 'center' },
      { label: 'منصرف اليوم', width: 200, align: 'center' },
      { label: 'آخر اليوم', width: 200, align: 'center' },
    ],
    data.wallets.slice(0, 6).map((w) => [
      { text: w.name, bold: true },
      { text: formatMoney(w.openingBalance, c) },
      { text: `+${formatMoney(w.todayIn, c)}`, color: '#047857' },
      { text: `-${formatMoney(w.todayOut, c)}`, color: '#be123c' },
      { text: formatMoney(w.closingBalance, c), bold: true, color: '#92400e' },
    ]),
    'لا توجد محافظ مسجلة'
  );

  // Section 3: Today's Transactions Table
  drawTable(
    `ثانياً: تفاصيل حركات اليوم (${data.todayTransactions.length} حركة)`,
    [
      { label: 'البيان / الوصف', width: 384, align: 'right' },
      { label: 'التصنيف', width: 200, align: 'center' },
      { label: 'المحفظة', width: 200, align: 'center' },
      { label: 'النوع', width: 140, align: 'center' },
      { label: 'المبلغ', width: 220, align: 'center' },
    ],
    data.todayTransactions.slice(0, 8).map((t) => {
      const isInc = t.type === 'income';
      const cat = getCategoryMeta(t.category).label;
      return [
        { text: t.description || cat, bold: true },
        { text: cat, color: '#475569' },
        { text: t.wallet_id ? walletMap.get(t.wallet_id) || '—' : '—', color: '#475569' },
        { text: isInc ? 'وارد' : 'منصرف', bold: true, color: isInc ? '#047857' : '#be123c' },
        { text: `${isInc ? '+' : '-'}${formatMoney(t.amount, c)}`, bold: true, color: isInc ? '#047857' : '#be123c' },
      ];
    }),
    'لا توجد حركات مالية مسجلة في هذا اليوم'
  );

  // Section 4: Budgets & Caps Table
  drawTable(
    'ثالثاً: الأسقف والميزانيات الشهرية',
    [
      { label: 'البند / التصنيف', width: 304, align: 'right' },
      { label: 'السقف الشهري', width: 210, align: 'center' },
      { label: 'المصروف', width: 210, align: 'center' },
      { label: 'المتبقي', width: 210, align: 'center' },
      { label: 'الاستهلاك', width: 210, align: 'center' },
    ],
    data.budgetCaps.slice(0, 7).map((b) => [
      { text: b.label, bold: true },
      { text: formatMoney(b.limit, c) },
      { text: formatMoney(b.spent, c) },
      { text: formatMoney(b.remaining, c), color: b.remaining < 0 ? '#be123c' : '#047857', bold: true },
      {
        text: `${b.percent}% (${b.status === 'exceeded' ? 'تجاوز' : b.status === 'warning' ? 'قريب' : 'آمن'})`,
        bold: true,
        color: b.status === 'exceeded' ? '#be123c' : b.status === 'warning' ? '#b45309' : '#047857',
      },
    ]),
    'لم يتم تحديد أسقف ميزانية شهرية بعد'
  );

  // Section 5: Upcoming Unpaid Obligations
  if (data.upcomingObligations && data.upcomingObligations.length > 0 && y < H - 170) {
    drawTable(
      'رابعاً: الأقساط والالتزامات القادمة غير المسددة',
      [
        { label: 'الالتزام / القسط', width: 424, align: 'right' },
        { label: 'الجهة / الشخص', width: 260, align: 'center' },
        { label: 'تاريخ الاستحقاق', width: 220, align: 'center' },
        { label: 'المبلغ المستحق', width: 240, align: 'center' },
      ],
      data.upcomingObligations.slice(0, 4).map((o) => [
        { text: o.title, bold: true },
        { text: o.person_or_entity, color: '#475569' },
        { text: o.due_date || '—', color: '#475569' },
        { text: formatMoney(o.amount, c), bold: true, color: '#be123c' },
      ]),
      'لا توجد أقساط معلقة'
    );
  }

  // Footer
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(M, H - 68);
  ctx.lineTo(W - M, H - 68);
  ctx.stroke();
  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 17px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(`صافي حركة اليوم: ${data.todayNet >= 0 ? '+' : ''}${formatMoney(data.todayNet, c)}`, W - M, H - 40);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '16px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(`تقرير صادر عبر Aurex Pro • ${data.generatedAt}`, M, H - 40);

  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const jpegB64 = jpegDataUrl.split(',')[1];
  const jpegBin = atob(jpegB64);
  const jpegBytes = new Uint8Array(jpegBin.length);
  for (let i = 0; i < jpegBin.length; i++) jpegBytes[i] = jpegBin.charCodeAt(i);

  // Wrap JPEG bytes inside a minimal valid PDF 1.4 A4 document (595 x 842 pt)
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    len += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    len += b.length;
  };

  pushStr('%PDF-1.4\n');
  offsets.push(len);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets.push(len);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  offsets.push(len);
  pushStr('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
  offsets.push(len);
  pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');
  const contentStream = 'q 595 0 0 842 0 0 cm /Im0 Do Q';
  offsets.push(len);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`);

  const xrefStart = len;
  pushStr(`xref\n0 6\n0000000000 65535 f \n`);
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

  const pdfBytes = new Uint8Array(len);
  let pos = 0;
  for (const ch of chunks) {
    pdfBytes.set(ch, pos);
    pos += ch.length;
  }
  return new File([pdfBytes], `Aurex-Daily-Closing-${data.date}.pdf`, { type: 'application/pdf' });
}

export async function shareDailyClosingPdfToWhatsApp(
  data: DailyClosingData,
  overridePhone?: string
): Promise<{ ok: boolean; message: string }> {
  const fileName = `Aurex-Daily-Closing-${data.date}.pdf`;
  const waPhone = normalizeEgyptianWhatsAppPhone(overridePhone || data.userPhone);
  const electronApi = (
    window as unknown as {
      aurexAPI?: {
        exportDailyPdfToWhatsApp?: (p: {
          html: string;
          fileName: string;
          phone?: string;
          openWhatsApp?: boolean;
        }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
      };
    }
  ).aurexAPI;

  // 1) Windows Electron: generate REAL A4 vector PDF -> copy file to Clipboard -> open WhatsApp!
  if (electronApi?.exportDailyPdfToWhatsApp) {
    const res = await electronApi.exportDailyPdfToWhatsApp({
      html: buildDailyClosingHtml(data),
      fileName,
      phone: waPhone,
      openWhatsApp: true,
    });
    if (res.ok) {
      return {
        ok: true,
        message: 'تم حفظ ملف الـ PDF ونسخه في الحافظة! اضغط Ctrl + V في واتساب لإرسال الملف فوراً ✓',
      };
    }
  }

  // 2) Mobile (Android / iPhone): generate REAL .pdf File and share directly via Native Share Sheet (WhatsApp!)
  try {
    const pdfFile = await generateMobileDailyClosingPdfFile(data);
    if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
      await navigator.share({
        title: `تقرير تقفيل اليوم - ${data.date}`,
        text: `تقرير تقفيل اليوم المالي - Aurex (${data.date})`,
        files: [pdfFile],
      });
      return { ok: true, message: 'تمت مشاركة ملف الـ PDF بنجاح ✓' };
    }
    // Fallback: download the real .pdf file directly + open clean WhatsApp summary
    const url = URL.createObjectURL(pdfFile);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    openDailyClosingWhatsApp(data, overridePhone);
    return { ok: true, message: 'تم تحميل ملف الـ PDF وفتح واتساب لإرفاقه ✓' };
  } catch {
    openDailyClosingWhatsApp(data, overridePhone);
    return { ok: true, message: 'تم فتح واتساب بملخص التقرير ✓' };
  }
}

export async function saveRealDailyClosingPdf(data: DailyClosingData): Promise<{ ok: boolean; message: string }> {
  const fileName = `Aurex-Daily-Closing-${data.date}.pdf`;
  const electronApi = (
    window as unknown as {
      aurexAPI?: {
        exportDailyPdfToWhatsApp?: (p: {
          html: string;
          fileName: string;
          openWhatsApp?: boolean;
        }) => Promise<{ ok: boolean; filePath?: string; error?: string }>;
      };
    }
  ).aurexAPI;

  if (electronApi?.exportDailyPdfToWhatsApp) {
    const res = await electronApi.exportDailyPdfToWhatsApp({
      html: buildDailyClosingHtml(data),
      fileName,
      openWhatsApp: false,
    });
    if (res.ok) {
      return { ok: true, message: `تم حفظ ملف PDF الحقيقي في Downloads ونسخه في الحافظة ✓` };
    }
  }

  const pdfFile = await generateMobileDailyClosingPdfFile(data);
  const url = URL.createObjectURL(pdfFile);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { ok: true, message: 'تم تحميل ملف PDF الحقيقي بنجاح ✓' };
}

export function openDailyClosingWhatsApp(data: DailyClosingData, overridePhone?: string): void {
  const text = buildDailyClosingWhatsAppText(data);
  const waPhone = normalizeEgyptianWhatsAppPhone(overridePhone || data.userPhone);
  const url = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
