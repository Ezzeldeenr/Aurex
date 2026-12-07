import { TransactionType, Wallet } from '../types';

export interface ParsedBankSms {
  raw: string;
  type: TransactionType;
  amount: number;
  provider: string;
  category: string;
  description: string;
  matchedWalletId: number | null;
  date: string;
}

function normDigits(s: string): string {
  return String(s || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function guessCategoryFromText(text: string, type: TransactionType): string {
  const t = text.toLowerCase();
  if (type === 'income') {
    if (/مرتب|راتب|salary|payroll/i.test(t)) return 'salary';
    if (/عائد|فائدة|ارباح|dividend|interest/i.test(t)) return 'investment_return';
    return 'other_income';
  }
  if (/كازيون|كارفور|سبينس|فتح الله|سوبر ماركت|بقالة|طلبات البيت|carrefour|hyper|market|talabat mart|breadfast/i.test(t))
    return 'groceries';
  if (/مطعم|كافيه|ماكدونالدز|كنتاكي|بازوكا|طعام|قهوة|cafe|restaurant|mcdonald|kfc|starbucks|elmenus/i.test(t))
    return 'food';
  if (/أوبر|اوبر|كريم|ديدي|بنزين|وطنية|موبيل|شل|توتال|uber|careem|didi|fuel|mobil|shell|total/i.test(t))
    return 'transport';
  if (/فوري|كهرباء|مياه|غاز|انترنت|وي|فودافون|اتصالات|اورنج|فاتورة|we |fawry|telecom|electricity/i.test(t))
    return 'bills';
  if (/صيدلية|مستشفى|عيادة|دواء|العزبي|سيف|pharmacy|el ezaby|hospital|clinic/i.test(t)) return 'health';
  if (/نتفليكس|شاهد|سبوتيفاي|اشتراك|netflix|spotify|shahid|youtube|apple\.com|google play/i.test(t))
    return 'subscriptions';
  if (/قسط|فاليو|سهولة|امان|valu|souhoola|aman/i.test(t)) return 'installments';
  return 'shopping';
}

function matchWallet(providerKey: string, wallets: Wallet[]): number | null {
  if (!wallets.length) return null;
  if (providerKey === 'vodafone_cash') {
    const vf = wallets.find((w) => w.wallet_type === 'vodafone_cash' || /فودافون|vodafone/i.test(w.name));
    if (vf) return vf.id;
  }
  if (providerKey === 'instapay') {
    const ip = wallets.find((w) => w.wallet_type === 'instapay' || /انستا|إنستا|instapay/i.test(w.name));
    if (ip) return ip.id;
  }
  if (providerKey === 'bank') {
    const bk = wallets.find((w) => w.wallet_type === 'bank' || /بنك|cib|اهلي|أهلي|misr|qnb/i.test(w.name));
    if (bk) return bk.id;
  }
  return (wallets.find((w) => w.is_default) || wallets[0])?.id ?? null;
}

/**
 * Parses one or multiple pasted/received Egyptian Bank, InstaPay, or Vodafone Cash SMS messages!
 */
export function parseEgyptianSmsBatch(rawText: string, wallets: Wallet[]): ParsedBankSms[] {
  const lines = normDigits(rawText)
    .split(/\n{2,}|\r?\n(?=(?:تم |عزيزي|حسابك|بطاقتك|Your |Dear |IPN|InstaPay|VF-Cash))/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);

  const results: ParsedBankSms[] = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const line of lines) {
    // Extract EGP / جنيه amount
    const amtMatch =
      line.match(/(?:مبلغ|بمبلغ|بقيمة|قدره|EGP|LE|ج\.م|جنيه)\s*[:\-]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ||
      line.match(/([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:EGP|LE|ج\.م|جنيه)/i);
    if (!amtMatch) continue;

    const amount = parseFloat(amtMatch[1].replace(/,/g, ''));
    if (!amount || amount <= 0) continue;

    const isIncome =
      /تم إيداع|تم ايداع|استلام|وارد|اضافة|إضافة|مرتب|راتب|credited|received|deposit|refund/i.test(line) &&
      !/تم خصم|سحب|شراء|سداد|تحويل صادر|debited|purchase|withdrawn/i.test(line);

    const type: TransactionType = isIncome ? 'income' : 'expense';

    let provider = 'بنك / بطاقة';
    let providerKey = 'bank';
    if (/انستاباي|إنستاباي|إنستا باي|instapay|ipn/i.test(line)) {
      provider = 'InstaPay (إنستا باي)';
      providerKey = 'instapay';
    } else if (/فودافون كاش|vodafone cash|vf-cash|010/i.test(line) && /كاش|محفظة|cash|wallet/i.test(line)) {
      provider = 'فودافون كاش';
      providerKey = 'vodafone_cash';
    } else if (/cib/i.test(line)) {
      provider = 'بنك CIB';
    } else if (/الأهلي|الاهلي|nbe/i.test(line)) {
      provider = 'البنك الأهلي المصري';
    } else if (/بنك مصر|banque misr|bm/i.test(line)) {
      provider = 'بنك مصر';
    } else if (/qnb/i.test(line)) {
      provider = 'بنك QNB';
    } else if (/فوري|fawry/i.test(line)) {
      provider = 'فوري (Fawry)';
    }

    // Extract merchant / counterparty if present
    const merchMatch = line.match(/(?:لدى|من|إلى|لـ|at|to|from)\s+([^\n.,;0-9]{3,35})/i);
    const merchant = merchMatch ? merchMatch[1].trim() : '';
    const description = `[${provider}] ${merchant || line.slice(0, 55)}`.trim();

    results.push({
      raw: line,
      type,
      amount,
      provider,
      category: guessCategoryFromText(line, type),
      description,
      matchedWalletId: matchWallet(providerKey, wallets),
      date: today,
    });
  }

  return results;
}
