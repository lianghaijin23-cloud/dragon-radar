/**
 * Technical indicators & period aggregation for A-share K-line charts:
 * - MA(5, 10, 20)
 * - MACD(12, 26, 9): DIF, DEA, MACD histogram = 2 * (DIF - DEA)
 * - aggregateBars(dailyBars, 'week' | 'month')
 */

function roundVal(val, decimals = 3) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function getIsoWeekKey(dateStr) {
  const parts = String(dateStr || '').split('-');
  if (parts.length < 3) return String(dateStr || '');
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const d = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(d.getTime())) return String(dateStr || '');
  // ISO week date: Thursday determines the week-year
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function aggregateBars(dailyBars, period) {
  const safeBars = Array.isArray(dailyBars) ? dailyBars : [];
  if (safeBars.length === 0 || (period !== 'week' && period !== 'month')) {
    return safeBars;
  }

  const buckets = [];
  let currentKey = null;
  let currentBar = null;

  for (let i = 0; i < safeBars.length; i += 1) {
    const b = safeBars[i];
    const dateStr = String(b.date || '');
    const key =
      period === 'month' ? dateStr.slice(0, 7) : getIsoWeekKey(dateStr);

    const open = Number(b.open);
    const high = Number(b.high);
    const low = Number(b.low);
    const close = Number(b.close);
    const volume = Number(b.volume) || 0;

    if (key !== currentKey || !currentBar) {
      currentKey = key;
      currentBar = {
        date: dateStr,
        open,
        high,
        low,
        close,
        volume,
        pct_chg: Number(b.pct_chg) || 0,
      };
      buckets.push(currentBar);
    } else {
      currentBar.date = dateStr;
      if (Number.isFinite(high) && high > currentBar.high) currentBar.high = high;
      if (Number.isFinite(low) && low < currentBar.low) currentBar.low = low;
      currentBar.close = close;
      currentBar.volume += volume;
    }
  }

  // Recompute period pct_chg against previous period's close
  for (let i = 0; i < buckets.length; i += 1) {
    if (i > 0 && buckets[i - 1].close > 0) {
      buckets[i].pct_chg = roundVal(
        ((buckets[i].close - buckets[i - 1].close) / buckets[i - 1].close) * 100,
        2
      );
    } else if (buckets[i].open > 0) {
      buckets[i].pct_chg = roundVal(
        ((buckets[i].close - buckets[i].open) / buckets[i].open) * 100,
        2
      );
    }
  }

  return buckets;
}

export function calcMA(closes, period, decimals = 2) {
  if (!Array.isArray(closes) || closes.length === 0) return [];
  const result = new Array(closes.length).fill(null);
  let sum = 0;
  for (let i = 0; i < closes.length; i += 1) {
    const val = Number(closes[i]);
    sum += Number.isFinite(val) ? val : 0;
    if (i >= period) {
      const prev = Number(closes[i - period]);
      sum -= Number.isFinite(prev) ? prev : 0;
    }
    if (i >= period - 1) {
      result[i] = roundVal(sum / period, decimals);
    }
  }
  return result;
}

export function calcEMA(values, period) {
  if (!Array.isArray(values) || values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema = new Array(values.length);
  let prev = Number(values[0]);
  if (!Number.isFinite(prev)) prev = 0;
  ema[0] = prev;
  for (let i = 1; i < values.length; i += 1) {
    const cur = Number(values[i]);
    const v = Number.isFinite(cur) ? cur : prev;
    prev = v * k + prev * (1 - k);
    ema[i] = prev;
  }
  return ema;
}

export function calcMACD(
  closes,
  shortPeriod = 12,
  longPeriod = 26,
  signalPeriod = 9,
  decimals = 3
) {
  if (!Array.isArray(closes) || closes.length === 0) {
    return { dif: [], dea: [], macd: [] };
  }
  const emaShort = calcEMA(closes, shortPeriod);
  const emaLong = calcEMA(closes, longPeriod);
  const difRaw = emaShort.map((s, i) => s - emaLong[i]);
  const deaRaw = calcEMA(difRaw, signalPeriod);
  const macdRaw = difRaw.map((d, i) => 2 * (d - deaRaw[i]));

  return {
    dif: difRaw.map((v) => roundVal(v, decimals)),
    dea: deaRaw.map((v) => roundVal(v, decimals)),
    macd: macdRaw.map((v) => roundVal(v, decimals)),
  };
}

export function computeChartIndicators(bars) {
  const safeBars = Array.isArray(bars) ? bars : [];
  const closes = safeBars.map((b) => Number(b.close));
  const lastClose = closes.length > 0 ? closes[closes.length - 1] : 10;
  const priceDecimals = lastClose > 0 && lastClose < 10 ? 3 : 2;
  const macdDecimals = lastClose > 0 && lastClose < 10 ? 4 : 3;

  return {
    ma5: calcMA(closes, 5, priceDecimals),
    ma10: calcMA(closes, 10, priceDecimals),
    ma20: calcMA(closes, 20, priceDecimals),
    ...calcMACD(closes, 12, 26, 9, macdDecimals),
    priceDecimals,
    macdDecimals,
  };
}
