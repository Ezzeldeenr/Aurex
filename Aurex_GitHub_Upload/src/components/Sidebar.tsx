import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ArrowLeftRight,
  ScanLine,
  Bot,
  Target,
  TrendingUp,
  Settings,
  Crown,
  Database,
  Bell,
  Wallet,
  CalendarClock,
  BarChart3,
  Shield,
  LogOut,
  Wifi,
  X,
  Eye,
  EyeOff,
  CreditCard,
  Coins,
  Plus,
  LayoutGrid,
  Search,
  PanelRightClose,
  PanelRightOpen,
  Mic,
  ArrowRight,
  Globe,
  Sun,
  Moon,
  FileDown,
} from 'lucide-react';
import { AuthUser } from '../types';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../lib/theme';
import { getUserAvatar } from '../lib/avatarHelper';
import { hapticTap } from '../lib/haptics';

export type TabId =
  | 'dashboard'
  | 'wallets'
  | 'transactions'
  | 'egyptian_hub'
  | 'wealth_tools'
  | 'obligations'
  | 'ocr'
  | 'chat'
  | 'budgets'
  | 'investments'
  | 'reports'
  | 'backup'
  | 'admin'
  | 'license'
  | 'sync'
  | 'settings';

interface SidebarProps {
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
  onBack?: () => void;
  onOpenAlerts: () => void;
  onOpenSearch: () => void;
  onLogout: () => void;
  alertCount: number;
  currentUser: AuthUser;
  isElectron: boolean;
  privacyMode: boolean;
  onTogglePrivacy: () => void;
  onTriggerDailyClosing?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelect,
  onBack,
  onOpenAlerts,
  onOpenSearch,
  onLogout,
  alertCount,
  currentUser,
  isElectron,
  privacyMode,
  onTogglePrivacy,
  onTriggerDailyClosing,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [mobileQuickOpen, setMobileQuickOpen] = useState(false);
  const { lang, t, toggleLang } = useI18n();
  const { isLight, toggleTheme } = useAppTheme();
  const [localAvatar, setLocalAvatar] = useState(() => getUserAvatar(currentUser.id));

  useEffect(() => {
    setLocalAvatar(getUserAvatar(currentUser.id));
    const onAvatar = () => setLocalAvatar(getUserAvatar(currentUser.id));
    window.addEventListener('aurex-avatar-changed', onAvatar);
    return () => window.removeEventListener('aurex-avatar-changed', onAvatar);
  }, [currentUser.id]);

  const avatarSrc = localAvatar || currentUser.avatar_url || '';

  const isSuperAdmin =
    currentUser.role === 'super_admin' || (currentUser.role as string) === 'admin';

  // Clean 8-item Desktop Sidebar (all 16 screens grouped logically into 8 sleek hubs!)
  const desktopItems: Array<{
    id: TabId;
    matchTabs: TabId[];
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    {
      id: 'dashboard',
      matchTabs: ['dashboard'],
      label: lang === 'en' ? 'Dashboard' : 'لوحة التحكم',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'wallets',
      matchTabs: ['wallets', 'transactions', 'ocr'],
      label: lang === 'en' ? 'Wallets & Cashflow' : 'المحافظ والمعاملات',
      icon: <Wallet className="w-4 h-4 shrink-0 text-emerald-400" />,
    },
    {
      id: 'egyptian_hub',
      matchTabs: ['egyptian_hub', 'obligations'],
      label: lang === 'en' ? 'Cards & Obligations' : 'الكروت والالتزامات',
      icon: <CreditCard className="w-4 h-4 shrink-0 text-amber-400" />,
    },
    {
      id: 'budgets',
      matchTabs: ['budgets'],
      label: lang === 'en' ? 'Budgets & Goals' : 'الميزانية والأهداف',
      icon: <Target className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'wealth_tools',
      matchTabs: ['wealth_tools', 'investments'],
      label: lang === 'en' ? 'Gold, Wealth & Zakat' : 'الاستثمار والذهب والزكاة',
      icon: <Coins className="w-4 h-4 shrink-0 text-amber-300" />,
    },
    {
      id: 'chat',
      matchTabs: ['chat', 'reports'],
      label: lang === 'en' ? 'AI Advisor & Reports' : 'المساعد الذكي والتقارير',
      icon: <Bot className="w-4 h-4 shrink-0 text-emerald-400" />,
      badge: 'AI',
    },
    ...(isSuperAdmin
      ? [
          {
            id: 'admin' as TabId,
            matchTabs: ['admin', 'sync', 'backup'] as TabId[],
            label: lang === 'en' ? 'Admin, Sync & Backup' : 'الإدارة والربط والنسخ',
            icon: <Shield className="w-4 h-4 shrink-0 text-amber-400" />,
          },
        ]
      : [
          {
            id: 'backup' as TabId,
            matchTabs: ['backup'] as TabId[],
            label: lang === 'en' ? 'Encrypted Backup' : 'النسخ الاحتياطي',
            icon: <Database className="w-4 h-4 shrink-0" />,
          },
        ]),
    {
      id: 'settings',
      matchTabs: ['settings'],
      label: lang === 'en' ? 'Settings' : 'الإعدادات',
      icon: <Settings className="w-4 h-4 shrink-0" />,
    },
  ];

  // Clean Mobile "More" Grid Launcher Tiles (like InstaPay / Banking Apps!)
  const mobileLauncherTiles: Array<{ id: TabId; label: string; icon: React.ReactNode; tone: string }> = [
    { id: 'egyptian_hub', label: 'الكروت والاشتراكات', icon: <CreditCard className="w-5 h-5" />, tone: 'text-amber-300 bg-amber-500/15' },
    { id: 'wealth_tools', label: 'الذهب والزكاة والرادار', icon: <Coins className="w-5 h-5" />, tone: 'text-emerald-300 bg-emerald-500/15' },
    { id: 'obligations', label: 'الأقساط والالتزامات', icon: <CalendarClock className="w-5 h-5" />, tone: 'text-rose-300 bg-rose-500/15' },
    { id: 'budgets', label: 'الميزانية والأهداف', icon: <Target className="w-5 h-5" />, tone: 'text-sky-300 bg-sky-500/15' },
    { id: 'investments', label: 'محفظة الاستثمار', icon: <TrendingUp className="w-5 h-5" />, tone: 'text-violet-300 bg-violet-500/15' },
    { id: 'ocr', label: 'قراءة الفواتير OCR', icon: <ScanLine className="w-5 h-5" />, tone: 'text-amber-300 bg-amber-500/15' },
    { id: 'chat', label: 'المساعد الذكي AI', icon: <Bot className="w-5 h-5" />, tone: 'text-emerald-300 bg-emerald-500/15' },
    { id: 'reports', label: 'التقارير و PDF', icon: <BarChart3 className="w-5 h-5" />, tone: 'text-blue-300 bg-blue-500/15' },
    { id: 'backup', label: 'النسخ والتحديث', icon: <Database className="w-5 h-5" />, tone: 'text-slate-200 bg-slate-800' },
    ...(isSuperAdmin
      ? [
          { id: 'sync' as TabId, label: 'الربط (Tailscale)', icon: <Wifi className="w-5 h-5" />, tone: 'text-emerald-300 bg-emerald-500/15' },
          { id: 'admin' as TabId, label: 'المستخدمون و Pro', icon: <Shield className="w-5 h-5" />, tone: 'text-amber-300 bg-amber-500/15' },
        ]
      : []),
    { id: 'settings', label: 'الإعدادات والبصمة', icon: <Settings className="w-5 h-5" />, tone: 'text-slate-200 bg-slate-800' },
  ];

  const activeTitle =
    mobileLauncherTiles.find((t) => t.id === activeTab)?.label ||
    desktopItems.find((i) => i.matchTabs.includes(activeTab))?.label ||
    'Aurex';

  const handleSelect = (tab: TabId) => {
    onSelect(tab);
    setMobileMoreOpen(false);
    setMobileQuickOpen(false);
  };

  return (
    <>
      {/* Desktop Clean 8-Item Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex shrink-0 bg-slate-900/90 backdrop-blur-xl border-l border-slate-800/90 flex-col justify-between p-3.5 select-none transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="overflow-y-auto space-y-3">
          {/* Brand + Collapse Button */}
          <div className="flex items-center justify-between px-1 py-1.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="./aurex-logo.png"
                alt="Aurex"
                className="w-10 h-10 rounded-2xl shadow-lg shadow-amber-500/20 border border-amber-500/35 object-cover shrink-0"
              />
              {!collapsed && (
                <div className="min-w-0">
                  <h1 className="text-lg font-extrabold text-white tracking-tight leading-none">Aurex</h1>
                  <p className="text-[11px] text-amber-400 font-bold mt-1">إدارة الثروة الذكية</p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? 'توسيع القائمة' : 'تصغير القائمة'}
              className="p-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300"
            >
              {collapsed ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
            </button>
          </div>

          {/* Quick Search (Ctrl+K) + Hide Balances + Alerts */}
          {!collapsed ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={onOpenSearch}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/80 hover:bg-slate-800 border border-slate-800 text-xs text-slate-400 transition"
              >
                <span className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-amber-400" />
                  <span>بحث سريع...</span>
                </span>
                <kbd className="text-[10px] font-mono bg-slate-900 px-1.5 py-0.5 rounded border border-slate-700">
                  Ctrl+K
                </kbd>
              </button>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={onTogglePrivacy}
                  title="إخفاء الأرصدة (Alt+H)"
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-extrabold transition ${
                    privacyMode
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                      : 'bg-slate-950/60 hover:bg-slate-800 border-slate-800 text-slate-300'
                  }`}
                >
                  {privacyMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{privacyMode ? 'إظهار' : 'إخفاء'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAlerts}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-extrabold transition ${
                    alertCount > 0
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-slate-950/60 hover:bg-slate-800 border-slate-800 text-slate-300'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>التنبيهات ({alertCount})</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenSearch}
                title="بحث سريع (Ctrl+K)"
                className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-amber-400"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePrivacy}
                title="إخفاء الأرصدة"
                className={`p-2.5 rounded-xl border ${
                  privacyMode ? 'bg-rose-500/20 border-rose-500/50 text-rose-300' : 'bg-slate-950 border-slate-800 text-slate-300'
                }`}
              >
                {privacyMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              </button>
            </div>
          )}

          {/* 8 Streamlined Navigation Items grouped cleanly into 3 sections */}
          <nav className="space-y-1">
            {desktopItems.map((item, idx) => {
              const active = item.matchTabs.includes(activeTab);
              const groupHeading =
                !collapsed && idx === 0
                  ? t('nav_group_daily')
                  : !collapsed && idx === 3
                  ? t('nav_group_wealth')
                  : !collapsed && idx === 6
                  ? t('nav_group_system')
                  : null;
              return (
                <React.Fragment key={item.id}>
                  {groupHeading && (
                    <p className={`px-3 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider ${idx > 0 ? 'pt-2.5' : ''}`}>
                      {groupHeading}
                    </p>
                  )}
                <button
                  onClick={() => {
                    hapticTap();
                    handleSelect(item.id);
                  }}
                  title={collapsed ? item.label : undefined}
                  className={`w-full flex items-center ${
                    collapsed ? 'justify-center px-2' : 'justify-between px-3'
                  } py-2.5 rounded-xl text-xs font-bold transition-all ${
                    active
                      ? 'bg-gradient-to-l from-amber-500/20 to-emerald-500/10 text-amber-300 border border-amber-500/35 shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {item.icon}
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.badge && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-emerald-300 font-bold">
                      {item.badge}
                    </span>
                  )}
                </button>
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        {/* Footer: Quick Theme + Language Switcher + User Avatar & Logout */}
        <div className="pt-3 border-t border-slate-800/90 mt-3 space-y-2">
          {!collapsed && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  toggleLang();
                }}
                className="py-1.5 px-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-slate-300 flex items-center justify-center gap-1.5 transition"
              >
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <span>{t('lang_switch')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  toggleTheme();
                }}
                className="py-1.5 px-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] font-bold text-slate-300 flex items-center justify-center gap-1.5 transition"
              >
                {isLight ? <Moon className="w-3.5 h-3.5 text-indigo-400" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
                <span>{isLight ? t('theme_dark') : t('theme_light')}</span>
              </button>
            </div>
          )}
          {!collapsed ? (
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  {avatarSrc ? (
                    <img
                      src={avatarSrc}
                      alt={currentUser.name}
                      className="w-8 h-8 rounded-full object-cover border border-amber-500/50 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-xs font-extrabold text-amber-300 shrink-0">
                      {(currentUser.name || 'A').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <span className="text-xs font-bold text-slate-200 truncate">{currentUser.name}</span>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                  <Crown className="w-3 h-3" />
                  {currentUser.plan === 'pro' ? 'Pro' : 'Free'}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Database className="w-3.5 h-3.5 text-emerald-400" />
                  {isElectron ? 'AES-256 Vault' : 'Encrypted PWA'}
                </span>
                <button
                  onClick={onLogout}
                  className="text-rose-400 hover:text-rose-300 font-bold flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t('logout')}</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={onLogout}
              title="تسجيل الخروج"
              className="w-full p-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 flex items-center justify-center"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Clean Top Header Bar with Clear Back Button on Sub-Screens */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-xl border-b border-slate-800/90 px-3.5 flex items-center justify-between safe-top-header">
        <div className="flex items-center gap-2 min-w-0">
          {activeTab !== 'dashboard' && onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/35 text-amber-300 text-xs font-extrabold flex items-center gap-1 shrink-0 active:scale-95 transition"
            >
              <ArrowRight className="w-4 h-4" />
              <span>رجوع</span>
            </button>
          ) : (
            <img
              src="./aurex-logo.png"
              alt="Aurex"
              className="w-8 h-8 rounded-xl border border-amber-500/40 shrink-0"
            />
          )}
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-white truncate leading-tight">{activeTitle}</p>
            <p className="text-[10px] text-amber-400 font-bold">Aurex</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="بحث"
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-300"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePrivacy}
            aria-label="إخفاء الأرصدة"
            className={`p-2 rounded-xl border ${
              privacyMode
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                : 'bg-slate-900 border-slate-800 text-amber-300'
            }`}
          >
            {privacyMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenAlerts}
            aria-label="التنبيهات"
            className="relative p-2 rounded-xl bg-slate-900 border border-slate-800 text-amber-300"
          >
            <Bell className="w-4 h-4" />
            {alertCount > 0 && (
              <span className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[10px] font-extrabold flex items-center justify-center">
                {alertCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Mobile Center (+) Quick Action Bottom Sheet */}
      {mobileQuickOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/75 backdrop-blur-sm">
          <div className="flex-1" onClick={() => setMobileQuickOpen(false)} />
          <div className="bg-slate-900 border-t border-amber-500/35 rounded-t-3xl p-5 space-y-4 safe-bottom">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-amber-300">إجراء سريع فوري</h3>
              <button onClick={() => setMobileQuickOpen(false)} className="p-1.5 rounded-xl bg-slate-800 text-slate-300">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleSelect('dashboard')}
                className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-right space-y-1.5"
              >
                <Mic className="w-6 h-6 text-emerald-400" />
                <p className="text-xs font-extrabold text-white">تسجيل صوتي / سريع</p>
                <p className="text-[10px] text-slate-400">مصروف أو دخل أو تحويل بالصوت</p>
              </button>
              <button
                type="button"
                onClick={() => handleSelect('wallets')}
                className="p-4 rounded-2xl bg-sky-500/15 border border-sky-500/35 text-right space-y-1.5"
              >
                <ArrowLeftRight className="w-6 h-6 text-sky-400" />
                <p className="text-xs font-extrabold text-white">تحويل بين المحافظ</p>
                <p className="text-[10px] text-slate-400">سحب من البنك للكاش أو العكس</p>
              </button>
              <button
                type="button"
                onClick={() => handleSelect('ocr')}
                className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-right space-y-1.5"
              >
                <ScanLine className="w-6 h-6 text-amber-400" />
                <p className="text-xs font-extrabold text-white">تصوير فاتورة OCR</p>
                <p className="text-[10px] text-slate-400">قراءة الإيصال وتسجيله فوراً</p>
              </button>
              <button
                type="button"
                onClick={() => handleSelect('chat')}
                className="p-4 rounded-2xl bg-violet-500/15 border border-violet-500/35 text-right space-y-1.5"
              >
                <Bot className="w-6 h-6 text-violet-400" />
                <p className="text-xs font-extrabold text-white">المساعد المالي AI</p>
                <p className="text-[10px] text-slate-400">خطة مرتب وتحليل مصاريف</p>
              </button>
              {onTriggerDailyClosing && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileQuickOpen(false);
                    onTriggerDailyClosing();
                  }}
                  className="col-span-2 p-3.5 rounded-2xl bg-slate-950 border border-amber-500/40 flex items-center justify-between text-right"
                >
                  <div className="flex items-center gap-3">
                    <FileDown className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <p className="text-xs font-extrabold text-white">تقرير تقفيل اليوم PDF + واتساب</p>
                      <p className="text-[10px] text-slate-400">كشف تفصيلي للأرصدة والحركات والأسقف والأقساط</p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-extrabold">Pro</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile "More" Grid App Launcher Sheet (like InstaPay!) */}
      {mobileMoreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/80 backdrop-blur-sm">
          <div className="flex-1" onClick={() => setMobileMoreOpen(false)} />
          <div className="bg-slate-900 border-t border-slate-800 rounded-t-3xl p-5 space-y-4 max-h-[82vh] overflow-y-auto safe-bottom">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="./aurex-logo.png" alt="Aurex" className="w-8 h-8 rounded-xl border border-amber-500/35" />
                <div>
                  <p className="text-sm font-extrabold text-white">{currentUser.name}</p>
                  <p className="text-[10px] text-amber-400 font-bold">كل خدمات Aurex</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3 py-1.5 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-bold flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>خروج</span>
                </button>
                <button onClick={() => setMobileMoreOpen(false)} className="p-1.5 rounded-xl bg-slate-800 text-slate-300">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {mobileLauncherTiles.map((tile) => {
                const active = activeTab === tile.id;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => handleSelect(tile.id)}
                    className={`p-3 rounded-2xl border flex flex-col items-center justify-center text-center gap-2 transition ${
                      active
                        ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                        : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tile.tone}`}>
                      {tile.icon}
                    </div>
                    <span className="text-[11px] font-bold leading-tight">{tile.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bank-Style Bottom Navigation Bar (5 Evenly Centered Grid Items + Center Gold +) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-xl border-t border-slate-800/90 px-1 pt-1.5 grid grid-cols-5 items-center safe-bottom-nav">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl ${
            activeTab === 'dashboard' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="text-[10px] font-bold">الرئيسية</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelect('wallets')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl ${
            activeTab === 'wallets' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <Wallet className="w-5 h-5" />
          <span className="text-[10px] font-bold">المحافظ</span>
        </button>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setMobileQuickOpen(true)}
            aria-label="إجراء سريع"
            className="-mt-6 w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-300 text-slate-950 shadow-lg shadow-amber-500/35 flex items-center justify-center active:scale-95 transition border-2 border-slate-950"
          >
            <Plus className="w-6 h-6 stroke-[2.5]" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => handleSelect('transactions')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl ${
            activeTab === 'transactions' ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <ArrowLeftRight className="w-5 h-5" />
          <span className="text-[10px] font-bold">المعاملات</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl ${
            mobileMoreOpen ? 'text-amber-400' : 'text-slate-400'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span className="text-[10px] font-bold">المزيد</span>
        </button>
      </nav>
    </>
  );
};
