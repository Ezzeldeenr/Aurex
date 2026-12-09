import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Search, X, Download, RefreshCw } from 'lucide-react';
import { Sidebar, TabId } from './components/Sidebar';
import { AuthScreen } from './components/AuthScreen';
import { Dashboard } from './components/Dashboard';
import { FirstRunWizardModal } from './components/FirstRunWizardModal';
import { DetailDrawer, DrawerPayload } from './components/DetailDrawer';
import { computeCardInterestFreeDue } from './components/EgyptianHubView';
import { ProGate } from './components/ProGate';
import { PullToRefresh } from './components/PullToRefresh';
import { PinLockScreen, getStoredPrivacyPin } from './components/PinLockScreen';
import { getProStatus } from './lib/license';
import { computeDailyClosingData, DailyClosingData } from './lib/dailyClosingPdf';
import { DailyClosingModal } from './components/DailyClosingModal';
import { WelcomeOnboardingModal } from './components/WelcomeOnboardingModal';
import { ToastItem, ToastUndo } from './components/ToastUndo';
import { hapticSuccess, hapticTap } from './lib/haptics';
import { toggleAppLang } from './lib/i18n';
import { mirrorKeyToVault } from './lib/persistentStorage';

// Lazy-loaded secondary screens -> 4x-5x faster startup on iPhone & Android!
const AdminUsersView = lazy(() => import('./components/AdminUsersView').then((m) => ({ default: m.AdminUsersView })));
const WalletsView = lazy(() => import('./components/WalletsView').then((m) => ({ default: m.WalletsView })));
const TransactionsView = lazy(() => import('./components/TransactionsView').then((m) => ({ default: m.TransactionsView })));
const ObligationsView = lazy(() => import('./components/ObligationsView').then((m) => ({ default: m.ObligationsView })));
const ReceiptScanner = lazy(() => import('./components/ReceiptScanner').then((m) => ({ default: m.ReceiptScanner })));
const SmartChat = lazy(() => import('./components/SmartChat').then((m) => ({ default: m.SmartChat })));
const BudgetsGoalsView = lazy(() => import('./components/BudgetsGoalsView').then((m) => ({ default: m.BudgetsGoalsView })));
const InvestmentsView = lazy(() => import('./components/InvestmentsView').then((m) => ({ default: m.InvestmentsView })));
const ReportsView = lazy(() => import('./components/ReportsView').then((m) => ({ default: m.ReportsView })));
const DatabaseBackupView = lazy(() => import('./components/DatabaseBackupView').then((m) => ({ default: m.DatabaseBackupView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));
const EgyptianHubView = lazy(() => import('./components/EgyptianHubView').then((m) => ({ default: m.EgyptianHubView })));
const WealthToolsView = lazy(() => import('./components/WealthToolsView').then((m) => ({ default: m.WealthToolsView })));
import { parseEgyptianSmsBatch } from './lib/egyptianSmsParser';
import { dataService, bootstrapPairingFromUrl } from './lib/dataService';
import { refreshLiveMarketRates } from './lib/marketWatcher';
import { askFinancialAdvisor, SuggestedBudgetItem } from './lib/aiAdvisor';
import { analyzeConsumption } from './lib/alertsEngine';
import {
  AuthUser,
  Budget,
  ChatMessage,
  CreditCardAccount,
  CreditCardInstallment,
  Gameya,
  Investment,
  Obligation,
  PersonalDebt,
  RecurringBill,
  SavingsGoal,
  Transaction,
  UserSettings,
  Wallet,
  formatMoney,
  getPrivacyMode,
  setPrivacyMode,
} from './types';

export default function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [tabHistory, setTabHistory] = useState<TabId[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [pinLocked, setPinLocked] = useState(() => Boolean(getStoredPrivacyPin()));
  const [updateBanner, setUpdateBanner] = useState<{
    kind: 'pwa' | 'github';
    version?: string;
    downloadUrl?: string;
  } | null>(null);
  const [drawerPayload, setDrawerPayload] = useState<DrawerPayload | null>(null);
  const [dailyClosingData, setDailyClosingData] = useState<DailyClosingData | null>(null);
  const [showWelcome, setShowWelcome] = useState(
    () => localStorage.getItem('aurex_welcome_v29_done') !== '1'
  );
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const [showFirstRunWizard, setShowFirstRunWizard] = useState(
    () => localStorage.getItem('aurex_first_run_done') !== '1'
  );

  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [obligations, setObligations] = useState<Obligation[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [gameyat, setGameyat] = useState<Gameya[]>([]);
  const [personalDebts, setPersonalDebts] = useState<PersonalDebt[]>([]);
  const [creditCards, setCreditCards] = useState<CreditCardAccount[]>([]);
  const [cardInstallments, setCardInstallments] = useState<CreditCardInstallment[]>([]);
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([]);
  const [privacyMasked, setPrivacyMasked] = useState<boolean>(() => getPrivacyMode());
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [lastSuggestedPlan, setLastSuggestedPlan] = useState<SuggestedBudgetItem[] | null>(null);
  const [settings, setSettings] = useState<UserSettings>({
    user_name: 'مالك Aurex',
    currency: 'ج.م',
    plan: 'free',
    license_key: '',
    ai_provider: 'local',
    ollama_url: 'http://localhost:11434',
    ollama_model: 'llama3.2',
    gemini_api_key: '',
    monthly_income_goal: 20000,
    supabase_url: '',
    supabase_anon_key: '',
    salary_auto_deposit: false,
    salary_day: 1,
    salary_wallet_id: 0,
    salary_last_deposit: '',
  });

  const navigateToTab = useCallback((nextTab: TabId) => {
    setActiveTab((prev) => {
      if (prev !== nextTab) {
        setTabHistory((h) => [...h.slice(-15), prev]);
      }
      return nextTab;
    });
  }, []);

  const handleGoBack = useCallback(() => {
    if (dailyClosingData) {
      setDailyClosingData(null);
      return true;
    }
    if (drawerPayload) {
      setDrawerPayload(null);
      return true;
    }
    if (searchOpen) {
      setSearchOpen(false);
      return true;
    }
    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1];
      setTabHistory((h) => h.slice(0, -1));
      setActiveTab(prev);
      return true;
    }
    if (activeTab !== 'dashboard') {
      setActiveTab('dashboard');
      return true;
    }
    return false;
  }, [dailyClosingData, drawerPayload, searchOpen, tabHistory, activeTab]);

  // Wire Android Hardware Back Button -> closes Drawers/Search first, then goes back cleanly!
  useEffect(() => {
    (window as unknown as { __aurexHardwareBack?: () => boolean }).__aurexHardwareBack = handleGoBack;
    return () => {
      delete (window as unknown as { __aurexHardwareBack?: () => boolean }).__aurexHardwareBack;
    };
  }, [handleGoBack]);

  const sendSystemNotification = useCallback((title: string, body: string) => {
    try {
      const bridge = (
        window as unknown as {
          AurexNativeWidget?: { showInstantNotification?: (id: number, t: string, b: string) => void };
        }
      ).AurexNativeWidget;
      if (bridge?.showInstantNotification) {
        bridge.showInstantNotification(Math.floor(Date.now() % 100000), title, body);
        return;
      }
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      const fireSwOrWeb = () => {
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.ready
            .then((reg) =>
              reg.showNotification(title, {
                body,
                icon: './aurex-logo.png',
                dir: 'rtl',
                lang: 'ar',
              })
            )
            .catch(() => {
              try {
                new Notification(title, { body });
              } catch {
                // ignore
              }
            });
        } else {
          new Notification(title, { body });
        }
      };
      if (Notification.permission === 'granted') {
        fireSwOrWeb();
      } else if (Notification.permission === 'default') {
        Notification.requestPermission().then((perm) => {
          if (perm === 'granted') fireSwOrWeb();
        });
      }
    } catch {
      // ignore
    }
  }, []);

  const loadAllUserData = useCallback(async () => {
    setLoading(true);
    try {
      const depositedCount = await dataService.runSalaryCheck();
      const [wls, obs, txs, bgs, gls, invs, msgs, stgs, gms, pds, ccs, ccInsts, rbs] = await Promise.all([
        dataService.getWallets(),
        dataService.getObligations(),
        dataService.getTransactions(),
        dataService.getBudgets(),
        dataService.getGoals(),
        dataService.getInvestments(),
        dataService.getChatMessages(),
        dataService.getSettings(),
        dataService.getGameyat(),
        dataService.getPersonalDebts(),
        dataService.getCreditCards(),
        dataService.getCardInstallments(),
        dataService.getRecurringBills(),
      ]);
      setWallets(wls);
      setObligations(obs);
      setTransactions(txs);
      setBudgets(bgs);
      setGoals(gls);
      setInvestments(invs);
      setChat(msgs);
      setSettings(stgs);
      setGameyat(gms);
      setPersonalDebts(pds);
      setCreditCards(ccs);
      setCardInstallments(ccInsts);
      setRecurringBills(rbs);
      setHasLoadedOnce(true);

      // Never re-show FirstRunWizard if user already has transactions or configured salary!
      if (txs.length > 0 || stgs.monthly_income_goal > 0) {
        if (localStorage.getItem('aurex_first_run_done') !== '1') {
          localStorage.setItem('aurex_first_run_done', '1');
          mirrorKeyToVault('aurex_first_run_done', '1').catch(() => undefined);
        }
        setShowFirstRunWizard(false);
      }

      // Auto-drain incoming Android Bank/InstaPay/Vodafone Cash SMS messages captured in background!
      try {
        const bridge = (
          window as unknown as { AurexNativeWidget?: { drainPendingBankSms?: () => string } }
        ).AurexNativeWidget;
        const pendingSms = bridge?.drainPendingBankSms?.() || '';
        if (pendingSms.trim()) {
          const parsed = parseEgyptianSmsBatch(pendingSms, wls);
          for (const p of parsed) {
            await dataService.addTransaction({
              wallet_id: p.matchedWalletId,
              type: p.type,
              amount: p.amount,
              category: p.category,
              description: p.description,
              date: p.date,
              source: 'sms',
            });
          }
          if (parsed.length > 0) {
            setWallets(await dataService.getWallets());
            setTransactions(await dataService.getTransactions());
            sendSystemNotification(
              `تم تسجيل ${parsed.length} رسالة بنكية تلقائياً! 📲`,
              parsed.map((p) => `${p.description}: ${p.amount}`).slice(0, 2).join(' • ')
            );
          }
        }
      } catch {
        // ignore
      }

      // Notify 5 days before Credit Card interest-free grace deadline!
      const cardAlertKey = `aurex_cc_notif_${new Date().toISOString().slice(0, 10)}`;
      if (!sessionStorage.getItem(cardAlertKey)) {
        const urgentCards = ccs.filter((c) => {
          if (c.used_amount <= 0) return false;
          const { daysLeft } = computeCardInterestFreeDue(c.statement_day, c.grace_days);
          return daysLeft <= 5;
        });
        if (urgentCards.length > 0) {
          sessionStorage.setItem(cardAlertKey, '1');
          sendSystemNotification(
            `تنبيه فترة السماح لكارت المشتريات (${urgentCards.length}) 💳`,
            urgentCards.map((c) => `${c.name}: سدد ${c.used_amount} ${stgs.currency} قبل الفوائد`).join(' • ')
          );
        }
      }

      if (depositedCount > 0) {
        sendSystemNotification(
          'تم إيداع المرتب تلقائياً! 💰',
          `نزل مرتب الشهر (${stgs.monthly_income_goal} ${stgs.currency}) تلقائياً في حسابك المختار.`
        );
      }

      // Notify once per day about installments / obligations due within 3 days
      const todayKey = `aurex_due_notif_${new Date().toISOString().slice(0, 10)}`;
      if (!sessionStorage.getItem(todayKey)) {
        const dueSoon = obs.filter((o) => {
          if (o.status === 'paid') return false;
          const days = Math.ceil((new Date(o.due_date).getTime() - Date.now()) / 86400000);
          return days <= 3;
        });
        if (dueSoon.length > 0) {
          sessionStorage.setItem(todayKey, '1');
          sendSystemNotification(
            `تنبيه مواعيد الأقساط (${dueSoon.length})`,
            dueSoon.map((o) => `${o.title}: ${o.amount} ${stgs.currency}`).slice(0, 2).join(' • ')
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [sendSystemNotification]);

  useEffect(() => {
    bootstrapPairingFromUrl();
    dataService.getCurrentUser().then((u) => {
      setCurrentUser(u);
      setAuthChecked(true);
      if (u) {
        loadAllUserData();
      }
    });
    const unsub = window.mizanAPI?.onDataChanged?.(() => {
      loadAllUserData();
    });
    return () => {
      if (unsub) unsub();
    };
  }, [loadAllUserData]);

  // Automatic 30s Mobile Offline->Online Two-Way Sync + Cairo Gold/USD Market Watcher
  useEffect(() => {
    if (!currentUser) return;

    // Live Cairo Gold & USD Market Watcher (startup + every 30 min)
    refreshLiveMarketRates(sendSystemNotification).catch(() => {});
    const marketTimer = setInterval(() => {
      refreshLiveMarketRates(sendSystemNotification).catch(() => {});
    }, 30 * 60 * 1000);

    // Mobile background conflict-free two-way sync
    let syncTimer: ReturnType<typeof setInterval> | null = null;
    const runBgSync = async () => {
      if (dataService.isElectron()) return;
      const synced = await dataService.tryAutoSyncBackground();
      if (synced) {
        await loadAllUserData();
      }
    };
    const onOnline = () => {
      runBgSync();
    };
    if (!dataService.isElectron()) {
      runBgSync();
      syncTimer = setInterval(runBgSync, 30 * 1000);
      window.addEventListener('online', onOnline);
    }

    // Silent Background Auto-Update across ALL platforms (iPhone PWA + Android APK + Windows Desktop!)
    const onSwUpdated = () => {
      setUpdateBanner({ kind: 'pwa' });
    };
    window.addEventListener('aurex-sw-updated', onSwUpdated);

    const checkBgReleaseUpdate = async () => {
      try {
        const res = await dataService.checkGithubUpdate();
        if (res?.hasUpdate && res.latestVersion) {
          setUpdateBanner({
            kind: 'github',
            version: res.latestVersion,
            downloadUrl: res.downloadUrl || 'https://github.com/Ezzeldeenr/Aurex/releases/latest',
          });
        }
      } catch {
        // offline
      }
    };
    const updateInitTimer = setTimeout(checkBgReleaseUpdate, 4500);
    const updateInterval = setInterval(checkBgReleaseUpdate, 6 * 60 * 60 * 1000);

    return () => {
      clearInterval(marketTimer);
      if (syncTimer) clearInterval(syncTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('aurex-sw-updated', onSwUpdated);
      clearTimeout(updateInitTimer);
      clearInterval(updateInterval);
    };
  }, [currentUser, loadAllUserData, sendSystemNotification]);

  const handlePullRefresh = useCallback(async () => {
    // 1. Trigger SW update check on iPhone/Web
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      }
    } catch {
      // ignore
    }
    // 2. Sync with PC if mobile
    if (!dataService.isElectron()) {
      await dataService.tryAutoSyncBackground().catch(() => false);
    }
    // 3. Reload live data & gold rates
    await loadAllUserData();
    refreshLiveMarketRates(sendSystemNotification, false).catch(() => undefined);
  }, [loadAllUserData, sendSystemNotification]);

  const handleLoginSuccess = async (user: AuthUser) => {
    setCurrentUser(user);
    setActiveTab('dashboard');
    await loadAllUserData();
  };

  const handleRegister = async (
    name: string,
    email: string,
    password: string,
    phone: string,
    username: string
  ) => {
    const res = await dataService.register(name, email, password, phone, username);
    if (res.ok && res.user) {
      setCurrentUser(res.user);
      setActiveTab('dashboard');
      await loadAllUserData();
    }
    return res;
  };

  const handleLogout = async () => {
    await dataService.logout();
    setCurrentUser(null);
    setDrawerPayload(null);
    setLastSuggestedPlan(null);
  };

  const analytics = useMemo(
    () => analyzeConsumption(transactions, budgets, settings.currency, obligations),
    [transactions, budgets, settings.currency, obligations]
  );

  const urgentAlertCount = useMemo(
    () => analytics.alerts.filter((a) => a.severity === 'critical' || a.severity === 'warning').length,
    [analytics.alerts]
  );

  // Sync live Balance & Today's Spent to native Android Widget + Schedule OS-Level Background Alarms (fire even when app is CLOSED!)
  useEffect(() => {
    try {
      const bridge = (
        window as unknown as {
          AurexNativeWidget?: {
            updateStats?: (b: string, t: string) => void;
            scheduleNotification?: (id: number, ms: number, title: string, body: string) => void;
          };
        }
      ).AurexNativeWidget;
      if (!bridge) return;
      if (bridge.updateStats) {
        const totalBal = wallets.reduce((s, w) => s + w.balance, 0);
        const todayStr = new Date().toISOString().slice(0, 10);
        const todaySpent = transactions
          .filter((t) => t.type === 'expense' && t.category !== 'transfer' && t.date === todayStr)
          .reduce((s, t) => s + t.amount, 0);
        bridge.updateStats(
          `${totalBal.toLocaleString('ar-EG')} ${settings.currency}`,
          `${todaySpent.toLocaleString('ar-EG')} ${settings.currency}`
        );
      }

      if (bridge.scheduleNotification) {
        const now = Date.now();
        // 1. Schedule upcoming unpaid obligations (9:00 AM on due date & 2 days prior)
        obligations
          .filter((o) => o.status !== 'paid' && o.due_date)
          .slice(0, 15)
          .forEach((o) => {
            const dueMs = new Date(`${o.due_date}T09:00:00`).getTime();
            const twoDaysBefore = dueMs - 2 * 86400000;
            if (dueMs > now) {
              bridge.scheduleNotification!(
                10000 + o.id,
                dueMs,
                `تذكير سداد اليوم: ${o.title} ⏰`,
                `المبلغ المستحق ${formatMoney(o.amount, settings.currency)} — اضغط لفتح Aurex`
              );
            }
            if (twoDaysBefore > now) {
              bridge.scheduleNotification!(
                20000 + o.id,
                twoDaysBefore,
                `قسط قادم خلال يومين: ${o.title} 📅`,
                `قيمة القسط ${formatMoney(o.amount, settings.currency)} يوم ${o.due_date}`
              );
            }
          });

        // 2. Schedule next Cairo Gold Market Open (10:00 AM) & Close (9:00 PM) alerts
        const nextHour = (hour: number) => {
          const d = new Date();
          d.setHours(hour, 0, 0, 0);
          if (d.getTime() <= now) d.setDate(d.getDate() + 1);
          return d.getTime();
        };
        bridge.scheduleNotification(
          30001,
          nextHour(10),
          'افتتاح سوق الذهب والدولار في القاهرة 🟡',
          'اضغط لمتابعة أحدث أسعار عيار 21 و24 والدولار اليوم في Aurex'
        );
        bridge.scheduleNotification(
          30002,
          nextHour(21),
          'إغلاق سوق الذهب في القاهرة 🔔',
          'اضغط لمراجعة ملخص حركة أسعار الذهب والدولار اليوم'
        );

        // 3. Schedule next Monthly Salary Payday alert (9:00 AM)
        if (settings.salary_day >= 1 && settings.salary_day <= 31) {
          const sal = new Date();
          sal.setDate(Math.min(settings.salary_day, 28));
          sal.setHours(9, 0, 0, 0);
          if (sal.getTime() <= now) sal.setMonth(sal.getMonth() + 1);
          bridge.scheduleNotification(
            30003,
            sal.getTime(),
            'يوم المرتب الشهري! 💰',
            'تم تجهيز تسميع المرتب وأقساط كروت المشتريات التلقائية في Aurex'
          );
        }

        // 4. Schedule Evening 9:00 PM "Forgot to log today's expenses?" reminder
        const todayStrCheck = new Date().toISOString().slice(0, 10);
        const hasTodayTx = transactions.some((t) => t.date === todayStrCheck);
        if (!hasTodayTx) {
          const ninePm = new Date();
          ninePm.setHours(21, 0, 0, 0);
          if (ninePm.getTime() > now) {
            bridge.scheduleNotification(
              30004,
              ninePm.getTime(),
              'نسيت تسجل مصاريف النهاردة؟ 📝',
              'سجل مصاريف اليوم سريعاً بالصوت أو بضغطة زر قبل ميعاد تقفيل اليوم في Aurex'
            );
          }
        }

        // 5. Schedule Daily Closing PDF + WhatsApp reminder (Pro)
        if (settings.daily_closing_enabled !== false) {
          const [ch, cm] = String(settings.daily_closing_time || '22:00')
            .split(':')
            .map((v) => Number(v) || 0);
          const closeDt = new Date();
          closeDt.setHours(ch, cm, 0, 0);
          if (closeDt.getTime() <= now) closeDt.setDate(closeDt.getDate() + 1);
          bridge.scheduleNotification(
            30005,
            closeDt.getTime(),
            'حان وقت تقفيل اليوم المالي 📊',
            'اضغط لإصدار تقرير تقفيل اليوم PDF وإرساله على واتساب فوراً'
          );
        }
      }
    } catch {
      // ignore
    }
  }, [
    wallets,
    transactions,
    obligations,
    settings.currency,
    settings.salary_day,
    settings.daily_closing_enabled,
    settings.daily_closing_time,
  ]);

  // Foreground Evening 9:00 PM reminder & Daily Closing Time check (for Desktop + iPhone PWA + Android)
  useEffect(() => {
    if (!currentUser) return;
    const checkEveningReminders = () => {
      const now = new Date();
      const todayKey = now.toISOString().slice(0, 10);
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      // 1) 9:00 PM "Forgot to log today's expenses?"
      if (now.getHours() >= 21 && localStorage.getItem('aurex_rem_9pm_date') !== todayKey) {
        const hasTodayTx = transactions.some((t) => t.date === todayKey);
        if (!hasTodayTx) {
          localStorage.setItem('aurex_rem_9pm_date', todayKey);
          sendSystemNotification(
            'نسيت تسجل مصاريف النهاردة؟ 📝',
            'سجّل مصاريف اليوم سريعاً قبل تقفيل اليوم في Aurex.'
          );
        }
      }

      // 2) Daily Closing time reminder (Pro)
      const targetTime = settings.daily_closing_time || '22:00';
      if (
        settings.daily_closing_enabled !== false &&
        hhmm >= targetTime &&
        localStorage.getItem('aurex_rem_close_date') !== todayKey
      ) {
        localStorage.setItem('aurex_rem_close_date', todayKey);
        sendSystemNotification(
          'حان وقت تقفيل اليوم المالي 📊',
          'افتح Aurex واضغط "تقفيل اليوم PDF + واتساب" لإرسال كشف حساب اليوم.'
        );
      }
    };
    checkEveningReminders();
    const id = window.setInterval(checkEveningReminders, 120000);
    return () => window.clearInterval(id);
  }, [
    currentUser,
    transactions,
    settings.daily_closing_enabled,
    settings.daily_closing_time,
    sendSystemNotification,
  ]);

  // Auto-Lock Vault after 5 min idle or when mobile app goes to background (if PIN is enabled)
  useEffect(() => {
    if (!currentUser || !getStoredPrivacyPin()) return;
    let idleTimer: number;
    const resetIdle = () => {
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (getStoredPrivacyPin()) setPinLocked(true);
      }, 5 * 60 * 1000);
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden' && getStoredPrivacyPin()) {
        setPinLocked(true);
      }
    };
    resetIdle();
    window.addEventListener('pointerdown', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [currentUser]);

  // Windows/Desktop Banking Keyboard Shortcuts (Alt+P Privacy, Alt+D Daily Closing, Alt+L Language)
  useEffect(() => {
    if (!currentUser) return;
    const onShortcut = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'p') {
        e.preventDefault();
        togglePrivacyMode();
      } else if (key === 'l') {
        e.preventDefault();
        toggleAppLang();
      } else if (key === 'd') {
        e.preventDefault();
        const closingData = computeDailyClosingData({
          transactions,
          wallets,
          budgets,
          currency: settings.currency,
          userName: settings.user_name || currentUser.name,
          userPhone: settings.user_phone || currentUser.phone || '',
        });
        setDailyClosingData(closingData);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [currentUser, transactions, wallets, budgets, settings]);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    const id = Date.now();
    setToast({ id, message, onUndo });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 5200);
  }, []);

  const handleAddTransaction = async (tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>) => {
    // Optimistic UI (0ms instant visual response!) + Haptic Feedback + 5s Undo Toast
    hapticSuccess();
    const tempId = -Date.now();
    const optimisticTx: Transaction = {
      ...tx,
      id: tempId,
      user_id: currentUser?.id || 1,
      created_at: new Date().toISOString(),
    };
    setTransactions((prev) => [optimisticTx, ...prev]);

    await dataService.addTransaction(tx);
    const [txs, wls] = await Promise.all([dataService.getTransactions(), dataService.getWallets()]);
    setTransactions(txs);
    setWallets(wls);

    const created = txs[0];
    showToast(
      `تم تسجيل ${tx.amount.toLocaleString('ar-EG')} ${settings.currency} بنجاح ✓`,
      created
        ? async () => {
            await handleDeleteTransaction(created.id);
            showToast('تم التراجع وحذف المعاملة ✓');
          }
        : undefined
    );
  };

  const handleDeleteTransaction = async (id: number) => {
    await dataService.deleteTransaction(id);
    const [txs, wls] = await Promise.all([dataService.getTransactions(), dataService.getWallets()]);
    setTransactions(txs);
    setWallets(wls);
  };

  const handleAddWallet = async (w: Omit<Wallet, 'id' | 'user_id' | 'is_default'>) => {
    setWallets(await dataService.addWallet(w));
  };

  const handleTransferWallet = async (fromId: number, toId: number, amount: number, note?: string) => {
    const wls = await dataService.transferWallet(fromId, toId, amount, note);
    setWallets(wls);
    setTransactions(await dataService.getTransactions());
  };

  const handleUpdateWalletBalance = async (id: number, amount: number, mode: 'set' | 'add') => {
    setWallets(await dataService.updateWalletBalance(id, amount, mode));
  };

  const handleDeleteWallet = async (id: number) => {
    await dataService.deleteWallet(id);
    setWallets(await dataService.getWallets());
  };

  const handleAddObligation = async (o: Omit<Obligation, 'id' | 'user_id' | 'status'>) => {
    setObligations(await dataService.addObligation(o));
  };

  const handleMarkObligationPaid = async (id: number) => {
    const obs = await dataService.markObligationPaid(id);
    const [txs, wls] = await Promise.all([dataService.getTransactions(), dataService.getWallets()]);
    setObligations(obs);
    setTransactions(txs);
    setWallets(wls);
  };

  const handleDeleteObligation = async (id: number) => {
    await dataService.deleteObligation(id);
    setObligations(await dataService.getObligations());
  };

  const handleUpsertBudget = async (b: Omit<Budget, 'id' | 'user_id'>) => {
    await dataService.upsertBudget(b);
    setBudgets(await dataService.getBudgets());
  };

  const handleDeleteBudget = async (id: number) => {
    await dataService.deleteBudget(id);
    setBudgets(await dataService.getBudgets());
  };

  const handleAddGoal = async (g: Omit<SavingsGoal, 'id' | 'user_id'>) => {
    setGoals(await dataService.addGoal(g));
  };

  const togglePrivacyMode = useCallback(() => {
    setPrivacyMasked((prev) => {
      const next = !prev;
      setPrivacyMode(next);
      return next;
    });
  }, []);

  // Alt+H privacy toggle + Ctrl+K quick search + Mobile Shake sensor
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'h' || e.key === 'H' || e.key === 'أ')) {
        e.preventDefault();
        togglePrivacyMode();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K' || e.key === 'ن')) {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    let lastShake = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity;
      if (!acc) return;
      const mag = Math.abs(acc.x || 0) + Math.abs(acc.y || 0) + Math.abs(acc.z || 0);
      if (mag > 36 && Date.now() - lastShake > 1500) {
        lastShake = Date.now();
        togglePrivacyMode();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('devicemotion', onMotion);
    };
  }, [togglePrivacyMode]);

  const handleContributeGoal = async (id: number, amount: number, contributorName?: string) => {
    setGoals(await dataService.contributeGoal(id, amount, contributorName || currentUser?.name));
  };

  const handleDeleteGoal = async (id: number) => {
    await dataService.deleteGoal(id);
    setGoals(await dataService.getGoals());
  };

  const handleAddInvestment = async (inv: Omit<Investment, 'id' | 'user_id' | 'updated_at'>) => {
    setInvestments(await dataService.addInvestment(inv));
  };

  const handleUpdateInvestmentPrice = async (id: number, price: number) => {
    setInvestments(await dataService.updateInvestmentPrice(id, price));
  };

  const handleDeleteInvestment = async (id: number) => {
    await dataService.deleteInvestment(id);
    setInvestments(await dataService.getInvestments());
  };

  const handleSendChat = async (question: string) => {
    const afterUser = await dataService.addChatMessage('user', question);
    setChat(afterUser);
    const reply = await askFinancialAdvisor(question, {
      transactions,
      budgets,
      goals,
      investments,
      obligations,
      wallets,
      settings,
    });
    setLastSuggestedPlan(reply.suggestedBudgets || null);
    const afterBot = await dataService.addChatMessage('assistant', reply.text);
    setChat(afterBot);
  };

  const handleApplyBudgetPlan = async (plan: SuggestedBudgetItem[]) => {
    for (const item of plan) {
      await dataService.upsertBudget({
        category: item.category,
        monthly_limit: item.monthly_limit,
        alert_threshold: 0.8,
        month: analytics.month,
      });
    }
    setBudgets(await dataService.getBudgets());
  };

  const handleClearChat = async () => {
    setLastSuggestedPlan(null);
    setChat(await dataService.clearChat());
  };

  const handleUpdateSettings = async (patch: Partial<UserSettings>) => {
    const updated = await dataService.updateSettings(patch);
    setSettings(updated);
    if (currentUser && (patch.user_name || patch.plan || patch.currency)) {
      setCurrentUser({
        ...currentUser,
        name: patch.user_name || currentUser.name,
        plan: patch.plan || currentUser.plan,
        currency: patch.currency || currentUser.currency,
      });
    }
    // If salary schedule was turned on or day changed, check immediately if due today!
    if (patch.salary_auto_deposit !== undefined || patch.salary_day !== undefined || patch.salary_wallet_id !== undefined) {
      const deposited = await dataService.runSalaryCheck();
      if (deposited > 0) await loadAllUserData();
    }
  };

  const handleDepositSalaryNow = async () => {
    const res = await dataService.depositSalaryNow();
    if (res.ok) {
      await loadAllUserData();
    }
    return res;
  };

  const handleAutoDistributeSalary = async () => {
    const sal = settings.monthly_income_goal || 0;
    if (sal <= 0) return;
    const allocations: Array<[string, number]> = [
      ['housing', Math.round(sal * 0.25)],
      ['groceries', Math.round(sal * 0.18)],
      ['bills', Math.round(sal * 0.1)],
      ['transport', Math.round(sal * 0.08)],
      ['food', Math.round(sal * 0.1)],
      ['entertainment', Math.round(sal * 0.09)],
    ];
    for (const [cat, limit] of allocations) {
      await dataService.upsertBudget({
        category: cat,
        monthly_limit: limit,
        alert_threshold: 0.8,
        month: analytics.month,
      });
    }
    const saveShare = Math.round(sal * 0.2);
    if (saveShare > 0 && goals[0]) {
      await dataService.contributeGoal(goals[0].id, saveShare);
    }
    await loadAllUserData();
  };

  const handleResetData = async () => {
    await dataService.resetAllData();
    await loadAllUserData();
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-4 text-amber-400 font-bold text-lg">
        <img src="./aurex-logo.png" alt="Aurex" className="w-20 h-20 rounded-3xl shadow-2xl animate-pulse" />
        <span>جاري تهيئة Aurex...</span>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen onLoginSuccess={handleLoginSuccess} onRegister={handleRegister} />;
  }

  if (pinLocked && getStoredPrivacyPin()) {
    return <PinLockScreen onUnlocked={() => setPinLocked(false)} />;
  }

  // Instant startup on mobile: never block UI with full-screen spinner once local data is ready!
  if (loading && !hasLoadedOnce && dataService.isElectron()) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-4 text-amber-400 font-bold text-lg">
        <img src="./aurex-logo.png" alt="Aurex" className="w-20 h-20 rounded-3xl shadow-2xl animate-pulse" />
        <span>جاري تحميل بيانات حسابك...</span>
      </div>
    );
  }

  const proStatus = getProStatus(settings.plan, settings.pro_expires_at, currentUser.role);
  const userPhone = settings.user_phone || currentUser.phone || '';

  const handleTriggerDailyClosing = () => {
    const closingData = computeDailyClosingData({
      transactions,
      wallets,
      budgets,
      currency: settings.currency,
      userName: settings.user_name || currentUser.name,
      userPhone,
    });
    setDailyClosingData(closingData);
  };

  const renderProGate = (title: string, desc: string) => (
    <ProGate
      featureTitle={title}
      featureDescription={desc}
      userName={settings.user_name}
      userPhone={userPhone}
      currentExpiry={settings.pro_expires_at}
      onActivated={async (patch) => {
        await handleUpdateSettings(patch);
      }}
    />
  );

  return (
    <div className="min-h-screen text-slate-100 flex">
      <Sidebar
        activeTab={activeTab}
        onSelect={navigateToTab}
        onBack={() => {
          handleGoBack();
        }}
        onOpenAlerts={() => setDrawerPayload({ kind: 'alerts' })}
        onOpenSearch={() => setSearchOpen(true)}
        onLogout={handleLogout}
        alertCount={urgentAlertCount}
        currentUser={currentUser}
        isElectron={dataService.isElectron()}
        privacyMode={privacyMasked}
        onTogglePrivacy={togglePrivacyMode}
      />

      <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-3.5 lg:px-8 mobile-main-safe">
        <PullToRefresh onRefresh={handlePullRefresh}>
        <div className="max-w-7xl mx-auto">
          {/* Silent Background Auto-Update Banner (iPhone PWA + Android APK + Windows) */}
          {updateBanner && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-gradient-to-l from-amber-500/20 via-slate-900 to-slate-900 border border-amber-500/45 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-amber-200">
                <Download className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {updateBanner.kind === 'pwa'
                    ? 'تم تحميل نسخة جديدة من Aurex في الخلفية! اضغط لتفعيل المميزات الجديدة (بياناتك محفوظة 100%).'
                    : `يتوفر إصدار جديد Aurex v${updateBanner.version}! اضغط للتحديث مع الحفاظ الكامل على بياناتك.`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {updateBanner.kind === 'pwa' ? (
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>تحديث الآن</span>
                  </button>
                ) : (
                  <a
                    href={updateBanner.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold"
                  >
                    تحميل v{updateBanner.version}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setUpdateBanner(null)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          {/* Sub-Tab Hub Switcher Pills for Grouped Navigation */}
          {(activeTab === 'wallets' || activeTab === 'transactions' || activeTab === 'ocr') && (
            <div className="flex flex-wrap gap-2 mb-5">
              {([
                ['wallets', 'المحافظ والحسابات'],
                ['transactions', 'سجل المعاملات'],
                ['ocr', 'قراءة الفواتير OCR'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                    activeTab === id
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {(activeTab === 'egyptian_hub' || activeTab === 'obligations') && (
            <div className="flex flex-wrap gap-2 mb-5">
              {([
                ['egyptian_hub', 'كروت المشتريات والاشتراكات'],
                ['obligations', 'الأقساط والالتزامات الشهرية'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                    activeTab === id
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {(activeTab === 'wealth_tools' || activeTab === 'investments') && (
            <div className="flex flex-wrap gap-2 mb-5">
              {([
                ['wealth_tools', 'الذهب والدولار والزكاة والرادار'],
                ['investments', 'محفظة الاستثمار والأصول'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                    activeTab === id
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {(activeTab === 'chat' || activeTab === 'reports') && (
            <div className="flex flex-wrap gap-2 mb-5">
              {([
                ['chat', 'المساعد الذكي AI'],
                ['reports', 'التقارير وتصدير PDF / Excel'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                    activeTab === id
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {(activeTab === 'admin' || activeTab === 'sync' || activeTab === 'backup') && (
            <div className="flex flex-wrap gap-2 mb-5">
              {(currentUser.role === 'super_admin' || (currentUser.role as string) === 'admin') &&
                ([
                  ['admin', 'المستخدمون واشتراكات Pro'],
                  ['sync', 'الربط والموبايل (Tailscale)'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                      activeTab === id
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setActiveTab('backup')}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                  activeTab === 'backup'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                النسخ الاحتياطي والتحديث
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <Dashboard
              analytics={analytics}
              wallets={wallets}
              obligations={obligations}
              transactions={transactions}
              goals={goals}
              investments={investments}
              currency={settings.currency}
              settings={settings}
              monthlySalary={settings.monthly_income_goal}
              onUpdateSettings={handleUpdateSettings}
              onUpdateMonthlySalary={(sal) => handleUpdateSettings({ monthly_income_goal: sal })}
              onDepositSalaryNow={handleDepositSalaryNow}
              onAutoDistributeSalary={handleAutoDistributeSalary}
              onMobileSyncComplete={loadAllUserData}
              onAddTransaction={handleAddTransaction}
              onTransfer={handleTransferWallet}
              onNavigate={(tab) => setActiveTab(tab)}
              onInspect={setDrawerPayload}
              privacyMode={privacyMasked}
              onTogglePrivacy={togglePrivacyMode}
              proStatus={proStatus}
              userPhone={userPhone}
              onTriggerDailyClosing={handleTriggerDailyClosing}
              onOpenProUpgrade={() => setActiveTab('reports')}
            />
          )}

          <Suspense
            fallback={
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-amber-400 text-sm font-bold">
                <RefreshCw className="w-6 h-6 animate-spin" />
                <span>جاري التحميل...</span>
              </div>
            }
          >
          {activeTab === 'wallets' && (
            <WalletsView
              wallets={wallets}
              transactions={transactions}
              currency={settings.currency}
              onAddWallet={handleAddWallet}
              onTransfer={handleTransferWallet}
              onUpdateBalance={handleUpdateWalletBalance}
              onDeleteWallet={handleDeleteWallet}
              onSelectTransaction={(tx) => setDrawerPayload({ kind: 'transaction', transaction: tx })}
              privacyMode={privacyMasked}
              onTogglePrivacy={togglePrivacyMode}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsView
              transactions={transactions}
              currency={settings.currency}
              onAdd={handleAddTransaction}
              onDelete={handleDeleteTransaction}
              onSelectTransaction={(tx) => setDrawerPayload({ kind: 'transaction', transaction: tx })}
            />
          )}

          {activeTab === 'egyptian_hub' &&
            (proStatus.active ? (
              <EgyptianHubView
              currency={settings.currency}
              wallets={wallets}
              creditCards={creditCards}
              cardInstallments={cardInstallments}
              recurringBills={recurringBills}
              salaryDay={settings.salary_day || 1}
              onAddCard={async (c) => {
                await dataService.addCreditCard(c);
                await loadAllUserData();
              }}
              onChargeCard={async (id, amount, desc) => {
                await dataService.chargeCreditCard(id, amount, desc);
                await loadAllUserData();
              }}
              onPayCard={async (id, amount, wid) => {
                await dataService.payCreditCard(id, amount, wid);
                await loadAllUserData();
              }}
              onDeleteCard={async (id) => {
                await dataService.deleteCreditCard(id);
                await loadAllUserData();
              }}
              onAddCardInstallment={async (inst) => {
                await dataService.addCardInstallment(inst);
                await loadAllUserData();
              }}
              onPayCardInstallmentNow={async (id) => {
                await dataService.payCardInstallmentNow(id);
                await loadAllUserData();
              }}
              onDeleteCardInstallment={async (id) => {
                await dataService.deleteCardInstallment(id);
                await loadAllUserData();
              }}
              onAddRecurring={async (b) => {
                await dataService.addRecurringBill(b);
                await loadAllUserData();
              }}
              onToggleRecurring={async (id, isActive) => {
                await dataService.toggleRecurringBill(id, isActive);
                await loadAllUserData();
              }}
              onPayRecurringNow={async (id) => {
                await dataService.payRecurringBillNow(id);
                await loadAllUserData();
              }}
              onDeleteRecurring={async (id) => {
                await dataService.deleteRecurringBill(id);
                await loadAllUserData();
              }}
            />
            ) : (
              renderProGate(
                'كروت المشتريات وتقسيطها التلقائي والاشتراكات',
                'إدارة كروت المشتريات، فترة السماح بدون فوائد، خصم الأقساط تلقائياً يوم المرتب وإضافتها لرصيد الكارت، ومتابعة الاشتراكات المتكررة.'
              )
            ))}

          {activeTab === 'wealth_tools' &&
            (proStatus.active ? (
              <WealthToolsView
                currency={settings.currency}
                monthlySalary={settings.monthly_income_goal}
                wallets={wallets}
                transactions={transactions}
                investments={investments}
                obligations={obligations}
                debts={personalDebts}
                gameyat={gameyat}
                creditCards={creditCards}
                recurringBills={recurringBills}
                onUpdateInvestmentPrice={handleUpdateInvestmentPrice}
                onAddTransaction={handleAddTransaction}
              />
            ) : (
              renderProGate(
                'أدوات الثروة: الذهب والدولار اللحظي والزكاة والرادار',
                'متابعة أسعار الذهب والدولار الحية مع سوق القاهرة، حاسبة الزكاة الشرعية، رادار الغلاء، محاكي الشراء، وقارئ رسائل البنوك وإنستا باي.'
              )
            ))}

          {activeTab === 'obligations' && (
            <ObligationsView
              obligations={obligations}
              currency={settings.currency}
              onAdd={handleAddObligation}
              onMarkPaid={handleMarkObligationPaid}
              onDelete={handleDeleteObligation}
            />
          )}

          {activeTab === 'ocr' &&
            (proStatus.active ? (
              <ReceiptScanner
                currency={settings.currency}
                settings={settings}
                onSaveTransaction={handleAddTransaction}
              />
            ) : (
              renderProGate(
                'قراءة الفواتير والإيصالات بالكاميرا (OCR)',
                'صوّر أي فاتورة أو إيصال ليقوم Aurex بقراءة المبلغ والتفاصيل وتسجيلها تلقائياً.'
              )
            ))}

          {activeTab === 'chat' &&
            (proStatus.active ? (
              <SmartChat
                messages={chat}
                settings={settings}
                lastSuggestedPlan={lastSuggestedPlan}
                onSend={handleSendChat}
                onClear={handleClearChat}
                onApplyPlan={handleApplyBudgetPlan}
              />
            ) : (
              renderProGate(
                'المساعد المالي الذكي (Aurex AI)',
                'استشر المساعد الذكي لتحليل مصاريفك وبناء خطط توزيع المرتب والادخار المخصصة لك.'
              )
            ))}

          {activeTab === 'budgets' && (
            <BudgetsGoalsView
              transactions={transactions}
              budgets={budgets}
              goals={goals}
              currency={settings.currency}
              onUpsertBudget={handleUpsertBudget}
              onDeleteBudget={handleDeleteBudget}
              onAddGoal={handleAddGoal}
              onContributeGoal={handleContributeGoal}
              onDeleteGoal={handleDeleteGoal}
              onSelectCategory={(categoryId) => setDrawerPayload({ kind: 'category', categoryId })}
              onSelectGoal={(goal) => setDrawerPayload({ kind: 'goal', goal })}
            />
          )}

          {activeTab === 'investments' &&
            (proStatus.active ? (
              <InvestmentsView
                investments={investments}
                currency={settings.currency}
                onAdd={handleAddInvestment}
                onUpdatePrice={handleUpdateInvestmentPrice}
                onDelete={handleDeleteInvestment}
                onSelectInvestment={(investment) => setDrawerPayload({ kind: 'investment', investment })}
              />
            ) : (
              renderProGate(
                'محفظة الاستثمار والأصول',
                'تتبع سبائك الذهب، العملات، الشهادات، والأسهم مع حساب الأرباح والخسائر اللحظية.'
              )
            ))}

          {activeTab === 'reports' &&
            (proStatus.active ? (
              <ReportsView
                transactions={transactions}
                wallets={wallets}
                investments={investments}
                analytics={analytics}
                currency={settings.currency}
                userName={currentUser.name}
                onTriggerDailyClosing={handleTriggerDailyClosing}
              />
            ) : (
              renderProGate(
                'التقارير المتقدمة وتصدير PDF / Excel',
                'تحليل مالي شامل لآخر 6 شهور، مؤشر الصحة المالية، وتصدير تقارير PDF و Excel بضغطة زر.'
              )
            ))}

          {activeTab === 'backup' && <DatabaseBackupView onRestored={loadAllUserData} />}

          {(activeTab === 'admin' || activeTab === 'sync') &&
            (currentUser.role === 'super_admin' || (currentUser.role as string) === 'admin') && (
              <AdminUsersView
                currentUser={currentUser}
                settings={settings}
                initialSection={activeTab === 'sync' ? 'sync' : 'users'}
                onUpdateSettings={handleUpdateSettings}
                onSystemLocked={handleLogout}
              />
            )}

          {activeTab === 'settings' && (
            <SettingsView
              currentUser={currentUser}
              settings={settings}
              onUpdate={handleUpdateSettings}
              onResetData={handleResetData}
              onTriggerDailyClosing={handleTriggerDailyClosing}
            />
          )}
          </Suspense>
        </div>
        </PullToRefresh>
      </main>

      <DailyClosingModal
        data={dailyClosingData}
        userPhone={userPhone}
        onClose={() => setDailyClosingData(null)}
      />

      <WelcomeOnboardingModal
        isOpen={showWelcome}
        userName={settings.user_name || currentUser.name}
        onFinish={() => {
          localStorage.setItem('aurex_welcome_v29_done', '1');
          mirrorKeyToVault('aurex_welcome_v29_done', '1').catch(() => undefined);
          setShowWelcome(false);
        }}
      />

      <ToastUndo toast={toast} onDismiss={() => setToast(null)} />

      {/* Mobile Zero-Clutter Floating Quick Action Button (FAB) */}
      <div className="lg:hidden fixed bottom-20 left-4 z-40 flex flex-col items-start gap-2">
        {fabOpen && (
          <div className="flex flex-col gap-1.5 bg-slate-900/95 backdrop-blur-md border border-amber-500/35 rounded-2xl p-2 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                hapticTap();
                setFabOpen(false);
                navigateToTab('transactions');
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-xs font-extrabold text-amber-300 text-right whitespace-nowrap"
            >
              + مصروف سريع
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap();
                setFabOpen(false);
                navigateToTab('wallets');
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-xs font-extrabold text-emerald-300 text-right whitespace-nowrap"
            >
              ⇄ محافظ وتحويل
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap();
                setFabOpen(false);
                if (proStatus.active) {
                  handleTriggerDailyClosing();
                } else {
                  navigateToTab('reports');
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-xs font-extrabold text-white text-right whitespace-nowrap"
            >
              📄 تقفيل اليوم PDF
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            hapticTap();
            setFabOpen((v) => !v);
          }}
          aria-label="إجراء سريع"
          className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-500 to-amber-400 text-slate-950 font-extrabold text-2xl shadow-xl shadow-amber-500/30 flex items-center justify-center active:scale-95 transition"
        >
          {fabOpen ? '×' : '+'}
        </button>
      </div>

      <FirstRunWizardModal
        isOpen={showFirstRunWizard}
        defaultName={settings.user_name}
        defaultSalary={settings.monthly_income_goal}
        defaultCurrency={settings.currency}
        onClose={() => {
          localStorage.setItem('aurex_first_run_done', '1');
          mirrorKeyToVault('aurex_first_run_done', '1').catch(() => undefined);
          setShowFirstRunWizard(false);
        }}
        onSaveSetup={async (data) => {
          localStorage.setItem('aurex_first_run_done', '1');
          mirrorKeyToVault('aurex_first_run_done', '1').catch(() => undefined);
          await handleUpdateSettings(data);
        }}
      />

      {/* Quick Search Modal (Ctrl+K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-start justify-center pt-16 px-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800">
              <Search className="w-5 h-5 text-amber-400 shrink-0" />
              <input
                autoFocus
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث في المعاملات، المحافظ، الكروت، أو انتقل لأي قسم..."
                className="flex-1 bg-transparent text-sm text-white outline-none placeholder-slate-500"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto p-3 space-y-3">
              {/* Quick Navigation */}
              <div>
                <p className="text-[11px] font-bold text-slate-500 px-2 mb-1.5">انتقال سريع</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {([
                    ['dashboard', 'الرئيسية'],
                    ['wallets', 'المحافظ'],
                    ['transactions', 'المعاملات'],
                    ['egyptian_hub', 'الكروت والاشتراكات'],
                    ['obligations', 'الأقساط'],
                    ['wealth_tools', 'الذهب والزكاة'],
                    ['investments', 'الاستثمار'],
                    ['chat', 'المساعد الذكي'],
                    ['reports', 'التقارير و PDF'],
                    ['budgets', 'الميزانيات'],
                    ['ocr', 'قراءة الفواتير'],
                    ['settings', 'الإعدادات'],
                  ] as const)
                    .filter(([, label]) => !searchQuery.trim() || label.includes(searchQuery.trim()))
                    .slice(0, 6)
                    .map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setActiveTab(id);
                          setSearchOpen(false);
                          setSearchQuery('');
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-950 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/40 text-xs font-bold text-slate-200 text-right transition"
                      >
                        {label}
                      </button>
                    ))}
                </div>
              </div>

              {/* Matching Transactions */}
              {searchQuery.trim() && (
                <div>
                  <p className="text-[11px] font-bold text-slate-500 px-2 mb-1.5">المعاملات المطابقة</p>
                  <div className="space-y-1">
                    {transactions
                      .filter(
                        (t) =>
                          t.description.includes(searchQuery.trim()) ||
                          String(t.amount).includes(searchQuery.trim()) ||
                          t.date.includes(searchQuery.trim())
                      )
                      .slice(0, 6)
                      .map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setDrawerPayload({ kind: 'transaction', transaction: t });
                            setSearchOpen(false);
                          }}
                          className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800/80 text-xs transition"
                        >
                          <span className="text-white font-bold truncate">{t.description}</span>
                          <span className={t.type === 'income' ? 'text-emerald-400 font-extrabold' : 'text-rose-400 font-extrabold'}>
                            {formatMoney(t.amount, settings.currency)}
                          </span>
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <DetailDrawer
        payload={drawerPayload}
        onClose={() => setDrawerPayload(null)}
        analytics={analytics}
        transactions={transactions}
        currency={settings.currency}
        onSelectPayload={setDrawerPayload}
        onDeleteTransaction={handleDeleteTransaction}
        onUpsertBudget={(catId, limit) =>
          handleUpsertBudget({
            category: catId,
            monthly_limit: limit,
            alert_threshold: 0.8,
            month: analytics.month,
          })
        }
        onContributeGoal={handleContributeGoal}
        onUpdateInvestmentPrice={handleUpdateInvestmentPrice}
      />
    </div>
  );
}
