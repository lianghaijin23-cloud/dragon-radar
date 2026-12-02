import { useState, useEffect, useCallback } from 'react';
import {
  toTencentSymbol,
  fetchLiveTencentQuotes,
  fetchLiveSinaSectors,
} from '../utils/liveQuotes';

const ENDPOINTS = {
  meta: './data/meta.json',
  market: './data/market.json',
  ladders: './data/ladders.json',
  lhb: './data/lhb.json',
  seats: './data/seats.json',
  klines: './data/klines.json',
  news: './data/news.json',
  stockProfiles: './data/stock_profiles.json',
};

const WATCHLIST_STORAGE_KEY = 'dragon_radar_watchlist_v1';

async function fetchJsonSafe(url, ts) {
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}t=${ts}`, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

function readWatchlistCodesFromStorage() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => String(item?.code || '').trim())
      .filter((c) => /^\d{6}$/.test(c));
  } catch {
    return [];
  }
}

function formatNowHMS() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function applyLiveOverlay(baseData, quotesBySym) {
  if (!quotesBySym || Object.keys(quotesBySym).length === 0) {
    return { merged: baseData, stockQuotesByCode: {} };
  }

  const getIndexQuote = (code) => quotesBySym[toTencentSymbol(code, true)];
  const getStockQuote = (code) => quotesBySym[toTencentSymbol(code, false)];

  // Build non-index lookup by 6-digit code for WatchlistTab & modals
  const stockQuotesByCode = {};
  Object.entries(quotesBySym).forEach(([sym, q]) => {
    if (!q) return;
    // Skip sh000001 so it doesn't overwrite sz000001 (平安银行) if present
    if (sym === 'sh000001') return;
    const code = sym.slice(2);
    stockQuotesByCode[code] = q;
  });

  // 1. Overlay market.json (indices, total turnover, etf_radar)
  let nextMarket = baseData.market;
  if (nextMarket) {
    const nextIndices = Array.isArray(nextMarket.indices)
      ? nextMarket.indices.map((idx) => {
          const q = getIndexQuote(idx.code);
          if (!q) return idx;
          return {
            ...idx,
            close: q.price,
            pct_chg: q.pctChg ?? idx.pct_chg,
          };
        })
      : nextMarket.indices;

    const shQ = quotesBySym.sh000001;
    const szQ = quotesBySym.sz399001;
    let nextTurnover = nextMarket.turnover;
    let nextTurnoverYi = nextMarket.turnover_yi;
    let nextTurnoverDeltaYi = nextMarket.turnover_delta_yi;

    if (shQ?.turnoverYi > 0 && szQ?.turnoverYi > 0) {
      const totalYi = Number((shQ.turnoverYi + szQ.turnoverYi).toFixed(2));
      const prevYi =
        nextMarket.turnover?.prev_yi ?? nextMarket.prev_turnover_yi ?? null;
      const deltaYi =
        prevYi != null ? Number((totalYi - Number(prevYi)).toFixed(2)) : null;

      nextTurnoverYi = totalYi;
      if (deltaYi !== null) nextTurnoverDeltaYi = deltaYi;
      if (nextTurnover && typeof nextTurnover === 'object') {
        nextTurnover = {
          ...nextTurnover,
          total_yi: totalYi,
          ...(deltaYi !== null ? { delta_yi: deltaYi } : {}),
        };
      }
    }

    const nextEtfRadar = Array.isArray(nextMarket.etf_radar)
      ? nextMarket.etf_radar.map((etf) => {
          const q = getStockQuote(etf.code);
          if (!q) return etf;
          return {
            ...etf,
            price: q.price,
            close: q.price,
            pct_chg: q.pctChg ?? etf.pct_chg,
          };
        })
      : nextMarket.etf_radar;

    nextMarket = {
      ...nextMarket,
      indices: nextIndices,
      turnover: nextTurnover,
      turnover_yi: nextTurnoverYi,
      turnover_delta_yi: nextTurnoverDeltaYi,
      etf_radar: nextEtfRadar,
    };
  }

  // 2. Overlay ladders.json
  let nextLadders = baseData.ladders;
  if (nextLadders) {
    const nextGroups = Array.isArray(nextLadders.ladders)
      ? nextLadders.ladders.map((grp) => ({
          ...grp,
          stocks: Array.isArray(grp.stocks)
            ? grp.stocks.map((st) => {
                const q = getStockQuote(st.code);
                if (!q) return st;
                return {
                  ...st,
                  close: q.price,
                  pct_chg: q.pctChg ?? st.pct_chg,
                  turnover_yi:
                    q.turnoverYi > 0
                      ? Number(q.turnoverYi.toFixed(2))
                      : st.turnover_yi,
                };
              })
            : grp.stocks,
        }))
      : nextLadders.ladders;

    const nextRadar688 = Array.isArray(nextLadders.radar_688)
      ? nextLadders.radar_688.map((st) => {
          const q = getStockQuote(st.code);
          if (!q) return st;
          return { ...st, close: q.price, pct_chg: q.pctChg ?? st.pct_chg };
        })
      : nextLadders.radar_688;

    const nextLimitDown = Array.isArray(nextLadders.limit_down_list)
      ? nextLadders.limit_down_list.map((st) => {
          const q = getStockQuote(st.code);
          if (!q) return st;
          return { ...st, close: q.price, pct_chg: q.pctChg ?? st.pct_chg };
        })
      : nextLadders.limit_down_list;

    const nextBrokenWatch = Array.isArray(nextLadders.broken_watch)
      ? nextLadders.broken_watch.map((st) => {
          const q = getStockQuote(st.code);
          if (!q) return st;
          return {
            ...st,
            close: q.price,
            pct_chg: q.pctChg ?? st.pct_chg,
            turnover_yi:
              q.turnoverYi > 0
                ? Number(q.turnoverYi.toFixed(2))
                : st.turnover_yi,
          };
        })
      : nextLadders.broken_watch;

    nextLadders = {
      ...nextLadders,
      ladders: nextGroups,
      radar_688: nextRadar688,
      limit_down_list: nextLimitDown,
      broken_watch: nextBrokenWatch,
    };
  }

  // 3. Overlay lhb.json
  let nextLhb = baseData.lhb;
  if (nextLhb && Array.isArray(nextLhb.items)) {
    nextLhb = {
      ...nextLhb,
      items: nextLhb.items.map((st) => {
        const q = getStockQuote(st.code);
        if (!q) return st;
        return {
          ...st,
          close: q.price,
          pct_chg: q.pctChg ?? st.pct_chg,
          turnover_yi:
            q.turnoverYi > 0 ? Number(q.turnoverYi.toFixed(2)) : st.turnover_yi,
        };
      }),
    };
  }

  return {
    merged: {
      ...baseData,
      market: nextMarket,
      ladders: nextLadders,
      lhb: nextLhb,
    },
    stockQuotesByCode,
  };
}

export function useRadarData() {
  const [data, setData] = useState({
    meta: null,
    market: null,
    ladders: null,
    lhb: null,
    seats: null,
    klines: null,
    news: null,
    stockProfiles: null,
  });
  const [liveQuotes, setLiveQuotes] = useState({});
  const [isLiveOverlay, setIsLiveOverlay] = useState(false);
  const [liveUpdatedAt, setLiveUpdatedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errors, setErrors] = useState({});
  const [lastFetchedAt, setLastFetchedAt] = useState(null);

  const loadAll = useCallback(async (isManual = false) => {
    if (isManual) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    const ts = Date.now();
    const keys = Object.keys(ENDPOINTS);
    const settled = await Promise.allSettled(
      keys.map((key) => fetchJsonSafe(ENDPOINTS[key], ts))
    );

    const nextData = {};
    const nextErrors = {};
    settled.forEach((result, idx) => {
      const key = keys[idx];
      if (result.status === 'fulfilled') {
        nextData[key] = result.value;
      } else {
        nextData[key] = null;
        nextErrors[key] = result.reason?.message || '加载失败';
      }
    });

    // Collect all symbols for live Tencent quotes
    const symbols = [
      'sh000001',
      'sz399001',
      'sz399006',
      'sh000688',
      'bj899050',
      'sh588000',
      'sh510300',
    ];

    if (Array.isArray(nextData.market?.indices)) {
      nextData.market.indices.forEach((idx) => {
        if (idx?.code) symbols.push(toTencentSymbol(idx.code, true));
      });
    }
    if (Array.isArray(nextData.market?.etf_radar)) {
      nextData.market.etf_radar.forEach((etf) => {
        if (etf?.code) symbols.push(toTencentSymbol(etf.code, false));
      });
    }
    if (Array.isArray(nextData.ladders?.ladders)) {
      nextData.ladders.ladders.forEach((grp) => {
        (Array.isArray(grp.stocks) ? grp.stocks : []).forEach((st) => {
          if (st?.code) symbols.push(toTencentSymbol(st.code, false));
        });
      });
    }
    if (Array.isArray(nextData.ladders?.radar_688)) {
      nextData.ladders.radar_688.forEach((st) => {
        if (st?.code) symbols.push(toTencentSymbol(st.code, false));
      });
    }
    if (Array.isArray(nextData.ladders?.limit_down_list)) {
      nextData.ladders.limit_down_list.forEach((st) => {
        if (st?.code) symbols.push(toTencentSymbol(st.code, false));
      });
    }
    if (Array.isArray(nextData.ladders?.broken_watch)) {
      nextData.ladders.broken_watch.forEach((st) => {
        if (st?.code) symbols.push(toTencentSymbol(st.code, false));
      });
    }
    if (Array.isArray(nextData.lhb?.items)) {
      nextData.lhb.items.forEach((st) => {
        if (st?.code) symbols.push(toTencentSymbol(st.code, false));
      });
    }
    readWatchlistCodesFromStorage().forEach((code) => {
      symbols.push(toTencentSymbol(code, false));
    });

    const [quotesBySym, liveSectors] = await Promise.all([
      fetchLiveTencentQuotes(symbols, 4500),
      fetchLiveSinaSectors(4500),
    ]);
    const hasLiveQuotes = Object.keys(quotesBySym).length > 0;
    const hasLiveSectors = Boolean(
      liveSectors &&
        Array.isArray(liveSectors.hot_sectors) &&
        liveSectors.hot_sectors.length > 0
    );
    const hasLive = hasLiveQuotes || hasLiveSectors;

    if (hasLiveQuotes) {
      const stockQuotesByCode = {};
      Object.entries(quotesBySym).forEach(([sym, q]) => {
        if (!q || sym === 'sh000001') return;
        stockQuotesByCode[sym.slice(2)] = q;
      });
      setLiveQuotes(stockQuotesByCode);
    }

    if (hasLive) {
      setIsLiveOverlay(true);
      setLiveUpdatedAt(formatNowHMS());
    } else {
      setIsLiveOverlay(false);
    }

    setData((prev) => {
      const combined = {
        meta: nextData.meta ?? prev.meta,
        market: nextData.market ?? prev.market,
        ladders: nextData.ladders ?? prev.ladders,
        lhb: nextData.lhb ?? prev.lhb,
        seats: nextData.seats ?? prev.seats,
        klines: nextData.klines ?? prev.klines,
        news: nextData.news ?? prev.news,
        stockProfiles: nextData.stockProfiles ?? prev.stockProfiles,
      };
      let next = hasLiveQuotes
        ? applyLiveOverlay(combined, quotesBySym).merged
        : combined;

      if (hasLiveSectors && next.market) {
        next = {
          ...next,
          market: {
            ...next.market,
            hot_sectors: liveSectors.hot_sectors,
            cold_sectors: liveSectors.cold_sectors,
          },
        };
      }
      return next;
    });

    setErrors(nextErrors);
    setLastFetchedAt(new Date());
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  return {
    data,
    liveQuotes,
    isLiveOverlay,
    liveUpdatedAt,
    loading,
    refreshing,
    errors,
    lastFetchedAt,
    refresh: () => loadAll(true),
  };
}
