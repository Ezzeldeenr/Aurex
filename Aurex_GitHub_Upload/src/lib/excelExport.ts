import { getCategoryMeta, Transaction, Wallet } from '../types';

/** Exports transactions as a UTF-8 BOM CSV file that opens cleanly in Microsoft Excel with full Arabic support. */
export function exportTransactionsToExcel(
  transactions: Transaction[],
  wallets: Wallet[],
  currency: string,
  userName: string
): void {
  const walletMap = new Map(wallets.map((w) => [w.id, w.name]));
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

  const headers = ['التاريخ', 'النوع', 'التصنيف', 'الوصف', 'المحفظة', `المبلغ (${currency})`, 'المصدر'];
  const rows = transactions.map((t) => [
    t.date,
    t.type === 'income' ? 'دخل / وارد' : 'مصروف / منصرف',
    getCategoryMeta(t.category).label,
    t.description || getCategoryMeta(t.category).label,
    t.wallet_id ? walletMap.get(t.wallet_id) || 'عام' : 'عام',
    t.type === 'income' ? t.amount : -t.amount,
    t.source || 'manual',
  ]);

  const csvLines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `Aurex-Statement-${userName.replace(/\s+/g, '_')}-${stamp}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
