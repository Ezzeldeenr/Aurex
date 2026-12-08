import { TransactionType } from '../types';

export interface ParsedNaturalTransaction {
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  date: string;
  confidence: number;
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeArabicDigits(input: string): string {
  return input.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

const INCOME_KEYWORDS = [
  'قبضت',
  'مرتب',
  'راتب',
  'مكافأة',
  'مكافاه',
  'حافز',
  'بونص',
  'دخل',
  'ارباح',
  'أرباح',
  'ربح',
  'كسبت',
  'بعت',
  'فريلانس',
  'مشروع',
  'عميل',
  'حوالة',
  'حواله',
  'استلمت',
  'جالي',
  'عائد',
  'فوائد',
  'salary',
  'income',
  'freelance',
  'bonus',
];

const CATEGORY_RULES: Array<{ category: string; type: TransactionType; keywords: string[] }> = [
  // Income
  { category: 'salary', type: 'income', keywords: ['مرتب', 'راتب', 'قبض', 'قبضت', 'salary'] },
  { category: 'freelance', type: 'income', keywords: ['فريلانس', 'مشروع', 'عميل', 'شغل جانبي', 'freelance'] },
  { category: 'business', type: 'income', keywords: ['تجارة', 'تجاره', 'مبيعات', 'بعت', 'محل', 'أرباح', 'ارباح'] },
  { category: 'investment_return', type: 'income', keywords: ['عائد', 'فوائد', 'شهادة', 'سهم', 'أسهم', 'ذهب'] },
  { category: 'bonus', type: 'income', keywords: ['مكافأة', 'مكافاه', 'حافز', 'بونص', 'هدية', 'هديه', 'عيدية'] },

  // Expenses — External Transfers FIRST so "حولت 1500 لأحمد / تحويل خارجي / فودافون كاش لـ" lands under 'transfer' (التحويلات)
  {
    category: 'transfer',
    type: 'expense',
    keywords: [
      'حولت', 'تحويل', 'تحويلات', 'تحويل خارجي', 'بعت ل', 'بعتت ل', 'بعتل', 'حولتل',
      'بعت فلوس', 'بعتت فلوس', 'ارسلت', 'أرسلت', 'ابعت ل', 'انستا باي ل', 'إنستا باي ل',
      'فودافون كاش ل', 'transfer', 'sent to',
    ],
  },
  {
    category: 'food',
    type: 'expense',
    keywords: [
      'أكل', 'اكل', 'مطعم', 'قهوة', 'قهوه', 'كافيه', 'كافي', 'فطار', 'غداء', 'غدا',
      'عشاء', 'عشا', 'شاي', 'سندوتش', 'بيتزا', 'برجر', 'كشري', 'فول', 'طعمية', 'عصير', 'حلويات', 'coffee', 'food',
    ],
  },
  {
    category: 'groceries',
    type: 'expense',
    keywords: [
      'سوبر ماركت', 'سوبرماركت', 'ماركت', 'خضار', 'فاكهة', 'فاكهه', 'لحمة', 'لحمه',
      'فراخ', 'بقالة', 'بقاله', 'مشتريات البيت', 'علافة', 'لبن', 'عيش', 'خبز', 'كارفور', 'كازيون', 'بيم',
    ],
  },
  {
    category: 'transport',
    type: 'expense',
    keywords: [
      'مواصلات', 'بنزين', 'أوبر', 'اوبر', 'كريم', 'ان درايف', 'اندرايف', 'تاكسي',
      'مترو', 'ميكروباص', 'أتوبيس', 'اتوبيس', 'قطار', 'سفر', 'صيانة عربية', 'غسيل عربية', 'ركنة', 'uber', 'fuel',
    ],
  },
  {
    category: 'bills',
    type: 'expense',
    keywords: ['كهرباء', 'كهربا', 'مياه', 'ميه', 'غاز', 'فاتورة', 'فاتوره', 'نور', 'شحن عداد', 'صيانة'],
  },
  {
    category: 'housing',
    type: 'expense',
    keywords: ['إيجار', 'ايجار', 'شقة', 'شقه', 'سكن', 'قسط شقة', 'بواب', 'عمارة', 'أثاث', 'عفش'],
  },
  {
    category: 'subscriptions',
    type: 'expense',
    keywords: ['إنترنت', 'انترنت', 'نت', 'باقة', 'باقه', 'رصيد', 'شحن موبايل', 'نتفلكس', 'سبوتيفاي', 'اشتراك', 'وي', 'فودافون', 'أورنج', 'اتصالات'],
  },
  {
    category: 'shopping',
    type: 'expense',
    keywords: ['ملابس', 'هدوم', 'لبس', 'حذاء', 'كوتشي', 'جزمة', 'شنطة', 'ساعة', 'تسوق', 'أمازون', 'امازون', 'نون', 'موبايل', 'إكسسوار'],
  },
  {
    category: 'health',
    type: 'expense',
    keywords: ['دواء', 'دوا', 'أدوية', 'ادوية', 'صيدلية', 'صيدليه', 'دكتور', 'طبيب', 'كشف', 'مستشفى', 'تحليل', 'أسنان', 'علاج', 'جيم'],
  },
  {
    category: 'education',
    type: 'expense',
    keywords: ['كورس', 'كورسات', 'كتاب', 'كتب', 'جامعة', 'مدرسة', 'دروس', 'تعليم', 'دورة', 'مصاريف دراسية'],
  },
  {
    category: 'entertainment',
    type: 'expense',
    keywords: ['سينما', 'خروجة', 'خروجه', 'بلايستيشن', 'ألعاب', 'رحلة', 'رحله', 'نادي', 'فسحة', 'مصيف', 'ترفيه'],
  },
];

function extractDate(text: string): string {
  const now = new Date();
  if (text.includes('اول امبارح') || text.includes('أول امبارح') || text.includes('أول أمس')) {
    now.setDate(now.getDate() - 2);
  } else if (text.includes('امبارح') || text.includes('أمس') || text.includes('البارحة')) {
    now.setDate(now.getDate() - 1);
  }
  return now.toISOString().slice(0, 10);
}

export function parseArabicTransaction(rawInput: string): ParsedNaturalTransaction | null {
  const cleaned = normalizeArabicDigits(rawInput).trim();
  if (!cleaned) return null;

  // Match number (with optional decimals and comma separators)
  const numMatch = cleaned.match(/(\d+(?:[.,]\d+)?)/);
  if (!numMatch) return null;

  let amount = parseFloat(numMatch[1].replace(',', '.'));
  if (isNaN(amount) || amount <= 0) return null;

  // Handle "الف" / "ألف" e.g., "2 الف" or "3 آلاف"
  if (/(\d+)\s*(ألف|الف|الاف|آلاف)/.test(cleaned)) {
    amount = amount * 1000;
  }

  const lower = cleaned.toLowerCase();

  // External transfers ("حولت 1500 لأحمد", "بعت لفلان", "تحويل خارجي") must be expense -> 'transfer' (not income from 'بعت')
  const isExternalTransfer =
    /(حولت|تحويل|تحويلات|تحويل خارجي|بعت\s+ل|بعتت\s+ل|بعتل|حولتل|بعت\s+فلوس|بعتت\s+فلوس|ارسلت|أرسلت|انستا باي\s+ل|إنستا باي\s+ل|فودافون كاش\s+ل|transfer|sent to)/i.test(
      lower
    );

  // Determine type
  const isIncome = !isExternalTransfer && INCOME_KEYWORDS.some((kw) => lower.includes(kw));
  const type: TransactionType = isIncome ? 'income' : 'expense';

  // Determine category
  let category = type === 'income' ? 'other_income' : 'other_expense';
  let matched = false;

  for (const rule of CATEGORY_RULES) {
    if (rule.type === type && rule.keywords.some((kw) => lower.includes(kw))) {
      category = rule.category;
      matched = true;
      break;
    }
  }

  const date = extractDate(lower);

  return {
    type,
    amount,
    category,
    description: rawInput.trim(),
    date,
    confidence: matched ? 0.92 : 0.72,
  };
}

export interface ParsedWalletTransfer {
  amount: number;
  fromWalletId: number;
  fromWalletName: string;
  toWalletId: number;
  toWalletName: string;
  description: string;
}

const WALLET_SYNONYMS: Array<{ type: string; keywords: string[] }> = [
  { type: 'cash', keywords: ['كاش', 'نقدي', 'نقدى', 'الكاش', 'للكاش', 'جيب', 'المحفظة النقدية', 'المحفظه النقديه', 'محفظة', 'كش'] },
  { type: 'bank', keywords: ['بنك', 'البنك', 'للبنك', 'حساب بنكي', 'حساب البنك', 'الاهلي', 'الأهلي', 'cib', 'qnb', 'مصر', 'فيزا'] },
  { type: 'instapay', keywords: ['انستا باي', 'إنستا باي', 'انستاباي', 'إنستاباي', 'للانستاباي', 'instapay', 'انستا'] },
  { type: 'vodafone_cash', keywords: ['فودافون كاش', 'فودافون', 'لفودافون', 'فودافونكاش', 'vodafone'] },
  { type: 'credit_card', keywords: ['كارت المشتريات', 'كارت الائتمان', 'كريدت', 'الفيزا'] },
];

function findWalletInSegment(segment: string, wallets: Array<{ id: number; name: string; wallet_type: string }>): { id: number; name: string } | null {
  const clean = segment.trim().toLowerCase();
  if (!clean) return null;
  // 1) Direct name match first
  for (const w of wallets) {
    const wn = w.name.toLowerCase();
    if (clean.includes(wn) || wn.split(/[\s()/-]+/).some((tok) => tok.length >= 3 && clean.includes(tok))) {
      return { id: w.id, name: w.name };
    }
  }
  // 2) Synonym -> wallet_type match
  for (const syn of WALLET_SYNONYMS) {
    if (syn.keywords.some((kw) => clean.includes(kw))) {
      const hit = wallets.find((w) => w.wallet_type === syn.type || w.name.toLowerCase().includes(syn.keywords[0]));
      if (hit) return { id: hit.id, name: hit.name };
    }
  }
  return null;
}

/**
 * Parses Egyptian/Arabic natural language wallet-to-wallet transfers:
 * e.g. "سحبت 2000 من البنك للكاش", "حولت 1500 من إنستا باي لفودافون كاش", "نقلت 3000 من الكاش في البنك"
 */
export function parseArabicTransfer(
  rawInput: string,
  wallets: Array<{ id: number; name: string; wallet_type: string }>
): ParsedWalletTransfer | null {
  if (!wallets || wallets.length < 2) return null;
  const cleaned = normalizeArabicDigits(rawInput).trim();
  if (!cleaned) return null;

  const hasTransferVerb = /سحب|سحبت|حول|حولت|نقل|نقلت|حطيت|وديت|اودعت|أودعت|شحنت|تحويل/.test(cleaned);
  if (!hasTransferVerb) return null;

  const numMatch = cleaned.match(/(\d+(?:[.,]\d+)?)/);
  if (!numMatch) return null;
  let amount = parseFloat(numMatch[1].replace(',', '.'));
  if (isNaN(amount) || amount <= 0) return null;
  if (/(\d+)\s*(ألف|الف|الاف|آلاف)/.test(cleaned)) {
    amount = amount * 1000;
  }

  // Split around "من <source> (إلى|الى|ل|لـ|في|فى|على) <dest>"
  const m =
    cleaned.match(/من\s+(.+?)\s+(?:إلى|الى|في|فى|على|لـ)\s+(.+)$/) ||
    cleaned.match(/من\s+(\S+(?:\s+\S+)?)\s+ل(\S+(?:\s+\S+)?)$/);

  let fromW: { id: number; name: string } | null = null;
  let toW: { id: number; name: string } | null = null;

  if (m) {
    fromW = findWalletInSegment(m[1], wallets);
    toW = findWalletInSegment(m[2], wallets);
  }

  if (!fromW || !toW || fromW.id === toW.id) return null;

  return {
    amount,
    fromWalletId: fromW.id,
    fromWalletName: fromW.name,
    toWalletId: toW.id,
    toWalletName: toW.name,
    description: rawInput.trim(),
  };
}
