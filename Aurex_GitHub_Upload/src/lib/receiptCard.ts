import { formatMoney, getCategoryMeta, Transaction } from '../types';

/**
 * Generates a bespoke Private-Banking Obsidian & Champagne-Gold Payment Receipt PNG card
 * ready for 1-tap WhatsApp sharing (Mobile Web Share API) or direct download (Desktop).
 */
export async function generateAndShareReceiptCard(params: {
  tx: Transaction;
  currency: string;
  userName?: string;
}): Promise<{ ok: boolean; message: string }> {
  const { tx, currency, userName } = params;
  const W = 900;
  const H = 620;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const meta = getCategoryMeta(tx.category);

  // Obsidian matte background
  ctx.fillStyle = '#08080a';
  ctx.fillRect(0, 0, W, H);

  // Subtle translucent champagne-gold architectural hairlines
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
  ctx.beginPath();
  ctx.moveTo(56, 128);
  ctx.lineTo(W - 56, 128);
  ctx.stroke();

  // Header
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#d8b559';
  ctx.font = 'bold 30px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText('AUREX • إيصال معاملة مالية', W - 56, 86);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#9696a2';
  ctx.font = '20px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(`#${tx.id}  |  ${tx.date}`, 56, 84);

  // Main Amount
  ctx.textAlign = 'center';
  ctx.fillStyle = tx.type === 'income' ? '#34d399' : '#f8f8fa';
  ctx.font = 'bold 64px Cairo, Tahoma, Arial, sans-serif';
  const sign = tx.type === 'income' ? '+' : '-';
  ctx.fillText(`${sign}${formatMoney(tx.amount, currency)}`, W / 2, 238);

  ctx.fillStyle = '#d8b559';
  ctx.font = 'bold 24px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText(tx.type === 'income' ? 'سند قبض / وارد' : 'سند صرف / تحويل', W / 2, 286);

  // Details box
  ctx.fillStyle = '#111115';
  ctx.fillRect(56, 326, W - 112, 196);
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
  ctx.strokeRect(56, 326, W - 112, 196);

  const rows = [
    ['البيان / الوصف', tx.description || meta.label],
    ['التصنيف', meta.label],
    ['التاريخ', tx.date],
    ['صادر من حساب', userName || 'Aurex'],
  ];

  rows.forEach(([k, v], i) => {
    const ry = 374 + i * 42;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9696a2';
    ctx.font = '21px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(k, W - 82, ry);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4f4f6';
    ctx.font = 'bold 21px Cairo, Tahoma, Arial, sans-serif';
    ctx.fillText(String(v).slice(0, 42), 82, ry);
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#6b6b78';
  ctx.font = '18px Cairo, Tahoma, Arial, sans-serif';
  ctx.fillText('إيصال رقمي موثق صادر عبر تطبيق Aurex لإدارة الثروة', W / 2, H - 46);

  const blob: Blob = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b || new Blob()), 'image/png', 0.95)
  );
  const file = new File([blob], `Aurex-Receipt-${tx.id}-${tx.date}.png`, { type: 'image/png' });

  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: `إيصال Aurex - ${formatMoney(tx.amount, currency)}`,
        text: `${tx.description || meta.label} (${formatMoney(tx.amount, currency)}) - ${tx.date}`,
        files: [file],
      });
      return { ok: true, message: 'تمت مشاركة صورة الإيصال بنجاح ✓' };
    }
  } catch {
    // fall through to download
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { ok: true, message: 'تم حفظ صورة الإيصال جاهزة للإرسال على واتساب ✓' };
}
