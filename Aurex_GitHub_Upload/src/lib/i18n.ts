import { useEffect, useState } from 'react';

export type AppLang = 'ar' | 'en';
const LANG_LS_KEY = 'aurex_app_lang_v1';

const DICT: Record<string, { ar: string; en: string }> = {
  // Navigation & Groups
  nav_group_daily: { ar: 'اليومي', en: 'Daily' },
  nav_group_wealth: { ar: 'التخطيط والثروة', en: 'Wealth & Planning' },
  nav_group_system: { ar: 'النظام والأمان', en: 'System & Security' },
  nav_dashboard: { ar: 'لوحة التحكم', en: 'Dashboard' },
  nav_wallets: { ar: 'المحافظ والحسابات', en: 'Wallets & Accounts' },
  nav_transactions: { ar: 'المعاملات والمصاريف', en: 'Transactions' },
  nav_obligations: { ar: 'الأقساط والالتزامات', en: 'Obligations & Bills' },
  nav_budgets: { ar: 'الميزانية والأهداف', en: 'Budgets & Goals' },
  nav_egyptian_hub: { ar: 'كروت المشتريات والاشتراكات', en: 'Cards & Subscriptions' },
  nav_wealth_tools: { ar: 'الذهب والدولار والزكاة', en: 'Gold, FX & Zakat' },
  nav_investments: { ar: 'محفظة الاستثمار', en: 'Investments' },
  nav_ocr: { ar: 'قراءة الفواتير OCR', en: 'Receipt OCR' },
  nav_chat: { ar: 'المساعد الذكي AI', en: 'AI Financial Advisor' },
  nav_reports: { ar: 'التقارير المتقدمة', en: 'Analytics & Reports' },
  nav_backup: { ar: 'النسخ الاحتياطي', en: 'Encrypted Backup' },
  nav_admin: { ar: 'إدارة المستخدمين', en: 'User Management' },
  nav_sync: { ar: 'الربط والمزامنة', en: 'Device Sync' },
  nav_settings: { ar: 'الإعدادات', en: 'Settings' },
  // Common Actions
  search_quick: { ar: 'بحث سريع (Ctrl+K)', en: 'Quick Search (Ctrl+K)' },
  privacy_hide: { ar: 'إخفاء الأرصدة', en: 'Hide Balances' },
  privacy_show: { ar: 'إظهار الأرصدة', en: 'Show Balances' },
  logout: { ar: 'تسجيل الخروج', en: 'Sign Out' },
  back: { ar: 'رجوع', en: 'Back' },
  daily_closing_btn: { ar: 'تقفيل اليوم PDF + واتساب', en: 'Daily Closing PDF + WhatsApp' },
  export_excel: { ar: 'تصدير Excel', en: 'Export Excel' },
  lang_switch: { ar: 'English', en: 'العربية' },
  theme_light: { ar: 'الوضع النهاري', en: 'Light Mode' },
  theme_dark: { ar: 'الوضع الليلي', en: 'Dark Mode' },
  streak_label: { ar: 'أيام التزام متتالية', en: 'Day Streak' },
  health_label: { ar: 'الصحة المالية', en: 'Financial Health' },
  undo: { ar: 'تراجع', en: 'Undo' },
  tx_added_toast: { ar: 'تم تسجيل المعاملة بنجاح ✓', en: 'Transaction recorded ✓' },
  tx_undone_toast: { ar: 'تم التراجع وحذف المعاملة ✓', en: 'Transaction undone ✓' },
  welcome_world: { ar: 'أهلاً بيك في عالم أوراكس', en: 'Welcome to the World of Aurex' },
  next: { ar: 'التالي', en: 'Next' },
  skip: { ar: 'تخطي', en: 'Skip' },
  start_now: { ar: 'ابدأ رحلتك المالية الآن', en: 'Start Your Financial Journey' },
};

export function getAppLang(): AppLang {
  try {
    return localStorage.getItem(LANG_LS_KEY) === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

export function applyLangToDocument(lang: AppLang): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

export function setAppLang(lang: AppLang): void {
  try {
    localStorage.setItem(LANG_LS_KEY, lang);
  } catch {
    // ignore
  }
  applyLangToDocument(lang);
  window.dispatchEvent(new CustomEvent('aurex-lang-changed', { detail: lang }));
}

export function toggleAppLang(): AppLang {
  const next: AppLang = getAppLang() === 'ar' ? 'en' : 'ar';
  setAppLang(next);
  return next;
}

export function tr(key: string, lang?: AppLang): string {
  const l = lang || getAppLang();
  return DICT[key]?.[l] || DICT[key]?.ar || key;
}

export function useI18n() {
  const [lang, setLangState] = useState<AppLang>(() => getAppLang());

  useEffect(() => {
    applyLangToDocument(lang);
    const handler = (e: Event) => {
      const next = (e as CustomEvent<AppLang>).detail || getAppLang();
      setLangState(next);
    };
    window.addEventListener('aurex-lang-changed', handler);
    return () => window.removeEventListener('aurex-lang-changed', handler);
  }, [lang]);

  return {
    lang,
    isRtl: lang === 'ar',
    t: (key: string) => tr(key, lang),
    setLang: setAppLang,
    toggleLang: toggleAppLang,
  };
}
