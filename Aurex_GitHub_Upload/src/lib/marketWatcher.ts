export interface LiveMarketRates {
  usdToEgp: number;
  sarToEgp: number;
  eurToEgp: number;
  gold24Egp: number;
  gold21Egp: number;
  gold18Egp: number;
  goldPoundEgp: number;
  deltaGold24: number;
  deltaGold21: number;
  deltaUsd: number;
  updatedAt: string;
  source: 'live' | 'cached';
}

export const RATES_LS_KEY = 'aurex_market_rates_v2';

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
    gold24Egp: 4685,
    gold21Egp: 4100,
    gold18Egp: 3514,
    goldPoundEgp: 32800,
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
 * Fetches live USD/SAR/EUR & Gold XAU -> EGP rates, computes exact price deltas,
 * and returns any notification alerts (Market Open, Market Close, or Up/Down price swing!).
 */
export async function refreshLiveMarketRates(
  onNotify?: (title: string, body: string) => void
): Promise<LiveMarketRates> {
  const prev = loadCachedMarketRates();
  try {
    const fxRes = await fetch('https://open.er-api.com/v6/latest/USD');
    const fxData = fxRes.ok ? await fxRes.json() : null;
    const usdToEgp = +(Number(fxData?.rates?.EGP) || prev.usdToEgp).toFixed(2);
    const sarRate = Number(fxData?.rates?.SAR) || 3.75;
    const eurRate = Number(fxData?.rates?.EUR) || 0.94;
    const sarToEgp = +(usdToEgp / sarRate).toFixed(2);
    const eurToEgp = +(usdToEgp / eurRate).toFixed(2);

    let xauUsd = 0;
    try {
      const gRes = await fetch('https://api.gold-api.com/price/XAU');
      if (gRes.ok) {
        const gJson = await gRes.json();
        xauUsd = Number(gJson?.price) || 0;
      }
    } catch {
      // keep fallback
    }

    const gold24Egp = xauUsd > 0 ? Math.round((xauUsd * usdToEgp) / 31.1035) : prev.gold24Egp;
    const gold21Egp = Math.round((gold24Egp * 21) / 24);
    const gold18Egp = Math.round((gold24Egp * 18) / 24);
    const goldPoundEgp = gold21Egp * 8;

    const deltaGold24 = prev.source === 'live' ? gold24Egp - prev.gold24Egp : 0;
    const deltaGold21 = prev.source === 'live' ? gold21Egp - prev.gold21Egp : 0;
    const deltaUsd = prev.source === 'live' ? +(usdToEgp - prev.usdToEgp).toFixed(2) : 0;

    const updated: LiveMarketRates = {
      usdToEgp,
      sarToEgp,
      eurToEgp,
      gold24Egp,
      gold21Egp,
      gold18Egp,
      goldPoundEgp,
      deltaGold24,
      deltaGold21,
      deltaUsd,
      updatedAt: new Date().toLocaleString('ar-EG'),
      source: 'live',
    };
    saveMarketRates(updated);

    if (onNotify) {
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

      // 3) Up / Down Price Swing Alerts!
      if (Math.abs(deltaGold21) >= 15) {
        const up = deltaGold21 > 0;
        onNotify(
          up ? `📈 ارتفاع سعر الذهب عيار 21 (+${deltaGold21} ج.م)` : `📉 انخفاض سعر الذهب عيار 21 (${deltaGold21} ج.م)`,
          `السعر الفعلي الآن: عيار 21 = ${gold21Egp} ج.م • عيار 24 = ${gold24Egp} ج.م`
        );
      }
      if (Math.abs(deltaUsd) >= 0.15) {
        const up = deltaUsd > 0;
        onNotify(
          up ? `📈 ارتفاع سعر الدولار (+${deltaUsd} ج.م)` : `📉 انخفاض سعر الدولار (${deltaUsd} ج.م)`,
          `سعر الدولار الآن: ${usdToEgp} ج.م`
        );
      }
    }

    return updated;
  } catch {
    return prev;
  }
}
