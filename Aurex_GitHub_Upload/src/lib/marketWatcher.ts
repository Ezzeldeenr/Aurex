export interface LiveMarketRates {
  usdToEgp: number;
  sarToEgp: number;
  eurToEgp: number;
  xauUsd?: number;
  saghaUsd?: number;
  gold24Egp: number;
  gold24BuyEgp?: number;
  gold21Egp: number;
  gold21BuyEgp?: number;
  gold18Egp: number;
  gold18BuyEgp?: number;
  goldPoundEgp: number;
  goldPoundBuyEgp?: number;
  deltaGold24: number;
  deltaGold21: number;
  deltaUsd: number;
  updatedAt: string;
  source: 'live' | 'cached';
  providerLabel?: string;
}

export interface GoldApiQuotaStatus {
  month: string;
  used: number;
  limit: number;
  remaining: number;
  lastCallAt: number;
}

export const RATES_LS_KEY = 'aurex_market_rates_v3';
const GOLD_API_QUOTA_KEY = 'aurex_gold_api_quota_v1';
const GOLD_API_ENDPOINT = 'https://api.goldprice.dev/v1/spot/XAU-USD-SPOT';
const GOLD_API_KEY = 'ga_live_iX9GXceHzl5a681aIZk5hBKXDm3bANKxd_JMzSRi';
export const MAX_MONTHLY_GOLD_API_CALLS = 4500;
// Minimum 10 minutes between automatic background refreshes (~144/day <= 4500/month)
const AUTO_REFRESH_MIN_INTERVAL_MS = 10 * 60 * 1000;

function currentYearMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getGoldApiQuotaStatus(): GoldApiQuotaStatus {
  const ym = currentYearMonth();
  try {
    const raw = localStorage.getItem(GOLD_API_QUOTA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.month === ym) {
        const used = Math.max(0, Number(parsed.used) || 0);
        return {
          month: ym,
          used,
          limit: MAX_MONTHLY_GOLD_API_CALLS,
          remaining: Math.max(0, MAX_MONTHLY_GOLD_API_CALLS - used),
          lastCallAt: Number(parsed.lastCallAt) || 0,
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    month: ym,
    used: 0,
    limit: MAX_MONTHLY_GOLD_API_CALLS,
    remaining: MAX_MONTHLY_GOLD_API_CALLS,
    lastCallAt: 0,
  };
}

function recordGoldApiCall(): GoldApiQuotaStatus {
  const st = getGoldApiQuotaStatus();
  const next: GoldApiQuotaStatus = {
    month: st.month,
    used: st.used + 1,
    limit: MAX_MONTHLY_GOLD_API_CALLS,
    remaining: Math.max(0, MAX_MONTHLY_GOLD_API_CALLS - (st.used + 1)),
    lastCallAt: Date.now(),
  };
  try {
    localStorage.setItem(GOLD_API_QUOTA_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getCairoMarketStatus(): {
  isOpen: boolean;
  cairoHour: number;
  label: string;
  phase: 'open' | 'closed' | 'opening_window' | 'closing_window';
} {
  try {
    const cairoHour = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo',
        hour: 'numeric',
        hour12: false,
      }).format(new Date())
    );
    const isOpen = cairoHour >= 10 && cairoHour < 21;
    const phase =
      cairoHour === 10
        ? 'opening_window'
        : cairoHour === 21
        ? 'closing_window'
        : isOpen
        ? 'open'
        : 'closed';
    return {
      isOpen,
      cairoHour,
      phase,
      label: isOpen
        ? 'سوق الصاغة المصري مفتوح الآن (10 ص – 9 م)'
        : 'سوق الصاغة مغلق حالياً (يفتح 10 صباحاً بتوقيت القاهرة)',
    };
  } catch {
    return { isOpen: true, cairoHour: 12, phase: 'open', label: 'سوق الصاغة المصري' };
  }
}

export function loadCachedMarketRates(): LiveMarketRates {
  try {
    const raw = localStorage.getItem(RATES_LS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    usdToEgp: 50.65,
    sarToEgp: 13.5,
    eurToEgp: 53.4,
    xauUsd: 3770.66,
    gold24Egp: 6140,
    gold21Egp: 5373,
    gold18Egp: 4605,
    goldPoundEgp: 42984,
    deltaGold24: 0,
    deltaGold21: 0,
    deltaUsd: 0,
    updatedAt: new Date().toLocaleString('ar-EG'),
    source: 'cached',
  };
}

export function saveMarketRates(rates: LiveMarketRates): void {
  try {
    localStorage.setItem(RATES_LS_KEY, JSON.stringify(rates));
  } catch {
    // ignore
  }
}

/**
 * Fetches live USD/SAR/EUR & real Gold Spot price via goldprice.dev (capped strictly at 4,500 calls/month),
 * computes exact EGP prices (24K, 21K, 18K, Gold Pound) and price deltas, and fires notifications.
 */
function parseIsaghaHtml(html: string): {
  gold24Sell: number;
  gold24Buy: number;
  gold21Sell: number;
  gold21Buy: number;
  gold18Sell: number;
  gold18Buy: number;
  xauUsd?: number;
} | null {
  if (!html || !html.includes('prices-strip__name')) return null;
  const parts = html.split('prices-strip__name');
  const map: Record<string, { buy: number; sell: number }> = {};
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i].slice(0, 1800);
    const nm = p.match(/^[^>]*>([^<]+)</);
    const buyM = p.match(/price--buy[\s\S]{0,450}price-figure[^>]*>([0-9.,]+)</);
    const sellM = p.match(/price--sell[\s\S]{0,450}price-figure[^>]*>([0-9.,]+)</);
    if (nm && (buyM || sellM)) {
      map[nm[1].trim()] = {
        buy: buyM ? parseFloat(buyM[1].replace(/,/g, '')) : 0,
        sell: sellM ? parseFloat(sellM[1].replace(/,/g, '')) : 0,
      };
    }
  }
  const k21 = map['عيار 21'];
  const k18 = map['عيار 18'];
  const oz = map['أوقية الذهب'];
  if (!k21 || !(k21.sell > 1000)) return null;
  const gold21Sell = Math.round(k21.sell);
  const gold21Buy = Math.round(k21.buy || k21.sell * 0.99);
  const gold24Sell = Math.round((k21.sell * 24) / 21);
  const gold24Buy = Math.round((gold21Buy * 24) / 21);
  const gold18Sell = Math.round(k18?.sell || (k21.sell * 18) / 21);
  const gold18Buy = Math.round(k18?.buy || (gold21Buy * 18) / 21);
  return {
    gold24Sell,
    gold24Buy,
    gold21Sell,
    gold21Buy,
    gold18Sell,
    gold18Buy,
    xauUsd: oz?.sell || oz?.buy || undefined,
  };
}

export async function refreshLiveMarketRates(
  onNotify?: (title: string, body: string) => void,
  force = false
): Promise<LiveMarketRates> {
  const prev = loadCachedMarketRates();
  const quota = getGoldApiQuotaStatus();

  // Respect monthly hard cap (4,500 calls/month) & 10-min throttle on automatic background checks
  const withinThrottle = !force && prev.source === 'live' && Date.now() - quota.lastCallAt < AUTO_REFRESH_MIN_INTERVAL_MS;
  if (withinThrottle) {
    return prev;
  }

  try {
    const fxRes = await fetch('https://open.er-api.com/v6/latest/USD');
    const fxData = fxRes.ok ? await fxRes.json() : null;
    const usdToEgp = +(Number(fxData?.rates?.EGP) || prev.usdToEgp).toFixed(2);
    const sarRate = Number(fxData?.rates?.SAR) || 3.75;
    const eurRate = Number(fxData?.rates?.EUR) || 0.94;
    const sarToEgp = +(usdToEgp / sarRate).toFixed(2);
    const eurToEgp = +(usdToEgp / eurRate).toFixed(2);

    let xauUsd = prev.xauUsd || 0;
    let directEgpGram24 = 0;
    let goldFetchedLive = false;
    let providerLabel = prev.providerLabel || 'الصاغة المصرية (iSagha)';
    let saghaResult: {
      gold24Sell: number;
      gold24Buy: number;
      gold21Sell: number;
      gold21Buy: number;
      gold18Sell: number;
      gold18Buy: number;
      xauUsd?: number;
    } | null = null;

    const electronGoldApi = (
      window as unknown as {
        aurexAPI?: {
          fetchGoldSpot?: (key: string) => Promise<{
            xauUsd?: number;
            egpPerGram24?: number;
            sagha?: typeof saghaResult;
            provider?: string;
          }>;
        };
      }
    ).aurexAPI?.fetchGoldSpot;

    const androidBridge = (
      window as unknown as { AurexNativeWidget?: { fetchSaghaHtml?: () => string } }
    ).AurexNativeWidget;

    if (quota.used < MAX_MONTHLY_GOLD_API_CALLS) {
      // 1) Windows Electron Main Process -> Direct Live Egyptian Sagha (iSagha) + Global Spot!
      if (electronGoldApi) {
        try {
          const res = await electronGoldApi(GOLD_API_KEY);
          if (res?.sagha) {
            saghaResult = res.sagha;
            goldFetchedLive = true;
            providerLabel = res.provider || 'الصاغة المصرية (iSagha)';
          }
          if (res?.xauUsd && res.xauUsd > 500) {
            xauUsd = res.xauUsd;
            goldFetchedLive = true;
            recordGoldApiCall();
          }
          if (res?.egpPerGram24 && res.egpPerGram24 > 1000) {
            directEgpGram24 = res.egpPerGram24;
          }
        } catch {
          // fallback below
        }
      }

      // 2) Android Native Bridge -> Direct Live Egyptian Sagha (ZERO CORS!)
      if (!saghaResult && androidBridge?.fetchSaghaHtml) {
        try {
          const html = androidBridge.fetchSaghaHtml();
          const parsed = parseIsaghaHtml(html);
          if (parsed) {
            saghaResult = parsed;
            if (parsed.xauUsd) xauUsd = parsed.xauUsd;
            goldFetchedLive = true;
            providerLabel = 'الصاغة المصرية (iSagha)';
          }
        } catch {
          // fallback below
        }
      }

      // 3) iPhone PWA / Web -> CORS-safe iSagha via AllOrigins proxy
      if (!saghaResult && !electronGoldApi) {
        try {
          const rProxy = await fetch(
            `https://api.allorigins.win/raw?url=${encodeURIComponent('https://market.isagha.com/prices')}`
          );
          if (rProxy.ok) {
            const html = await rProxy.text();
            const parsed = parseIsaghaHtml(html);
            if (parsed) {
              saghaResult = parsed;
              if (parsed.xauUsd) xauUsd = parsed.xauUsd;
              goldFetchedLive = true;
              providerLabel = 'الصاغة المصرية (iSagha)';
            }
          }
        } catch {
          // fallback below
        }
      }

      // 4) Global Spot fallback if iSagha unreachable
      if (!goldFetchedLive) {
        try {
          const rFree = await fetch('https://api.gold-api.com/price/XAU');
          if (rFree.ok) {
            const jFree = await rFree.json();
            const pFree = parseFloat(String(jFree?.price ?? '0'));
            if (!isNaN(pFree) && pFree > 500) {
              xauUsd = pFree;
              goldFetchedLive = true;
              providerLabel = 'البورصة العالمية';
            }
          }
        } catch {
          // ignore
        }
      }
    }

    const gold24Egp = saghaResult
      ? saghaResult.gold24Sell
      : directEgpGram24 > 1000
      ? directEgpGram24
      : xauUsd > 0
      ? Math.round(((xauUsd * usdToEgp) / 31.1035) * 1.034)
      : prev.gold24Egp;
    const gold24BuyEgp = saghaResult ? saghaResult.gold24Buy : Math.round(gold24Egp * 0.992);
    const gold21Egp = saghaResult ? saghaResult.gold21Sell : Math.round((gold24Egp * 21) / 24);
    const gold21BuyEgp = saghaResult ? saghaResult.gold21Buy : Math.round(gold21Egp * 0.992);
    const gold18Egp = saghaResult ? saghaResult.gold18Sell : Math.round((gold24Egp * 18) / 24);
    const gold18BuyEgp = saghaResult ? saghaResult.gold18Buy : Math.round(gold18Egp * 0.992);
    const goldPoundEgp = gold21Egp * 8;
    const goldPoundBuyEgp = gold21BuyEgp * 8;
    const saghaUsd = xauUsd > 500 ? +((gold24Egp * 31.1035) / xauUsd).toFixed(2) : undefined;

    const deltaGold24 = prev.source === 'live' ? gold24Egp - prev.gold24Egp : 0;
    const deltaGold21 = prev.source === 'live' ? gold21Egp - prev.gold21Egp : 0;
    const deltaUsd = prev.source === 'live' ? +(usdToEgp - prev.usdToEgp).toFixed(2) : 0;

    const updated: LiveMarketRates = {
      usdToEgp,
      sarToEgp,
      eurToEgp,
      xauUsd: xauUsd > 0 ? +xauUsd.toFixed(2) : undefined,
      saghaUsd,
      gold24Egp,
      gold24BuyEgp,
      gold21Egp,
      gold21BuyEgp,
      gold18Egp,
      gold18BuyEgp,
      goldPoundEgp,
      goldPoundBuyEgp,
      deltaGold24,
      deltaGold21,
      deltaUsd,
      updatedAt: new Date().toLocaleString('ar-EG'),
      source: goldFetchedLive || fxData ? 'live' : 'cached',
      providerLabel,
    };
    saveMarketRates(updated);

    if (onNotify && updated.source === 'live') {
      const todayKey = new Date().toISOString().slice(0, 10);
      const market = getCairoMarketStatus();

      // 1) Market Open notification (10:00 AM Cairo)
      if (market.phase === 'opening_window' && localStorage.getItem(`aurex_mkt_open_${todayKey}`) !== '1') {
        localStorage.setItem(`aurex_mkt_open_${todayKey}`, '1');
        onNotify(
          '🟢 فتح سوق الذهب والدولار في مصر',
          `عيار 21: ${gold21Egp} ج.م • عيار 24: ${gold24Egp} ج.م • الدولار: ${usdToEgp} ج.م`
        );
      }

      // 2) Market Close notification (9:00 PM Cairo)
      if (market.phase === 'closing_window' && localStorage.getItem(`aurex_mkt_close_${todayKey}`) !== '1') {
        localStorage.setItem(`aurex_mkt_close_${todayKey}`, '1');
        onNotify(
          '🔴 إغلاق سوق الذهب اليوم',
          `إغلاق عيار 21: ${gold21Egp} ج.م • الدولار: ${usdToEgp} ج.م`
        );
      }

      // 3) Up / Down Price Swing Alerts! (Any meaningful change >= 5 EGP gold or >= 0.05 EGP USD)
      if (Math.abs(deltaGold21) >= 5) {
        const up = deltaGold21 > 0;
        onNotify(
          up ? `ارتفاع سعر الذهب عيار 21 (+${deltaGold21} ج.م)` : `انخفاض سعر الذهب عيار 21 (${deltaGold21} ج.م)`,
          `الصاغة الآن: عيار 21 = ${gold21Egp} ج.م • عيار 24 = ${gold24Egp} ج.م`
        );
      }
      if (Math.abs(deltaUsd) >= 0.05) {
        const up = deltaUsd > 0;
        onNotify(
          up ? `ارتفاع سعر الدولار (+${deltaUsd} ج.م)` : `انخفاض سعر الدولار (${deltaUsd} ج.م)`,
          `سعر الدولار الآن: ${usdToEgp} ج.م`
        );
      }
    }

    return updated;
  } catch {
    return prev;
  }
}
