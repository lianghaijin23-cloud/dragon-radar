import { useState, useEffect, useCallback, useRef } from 'react';
import {
  toTencentSymbol,
  fetchLiveTencentQuotes,
  fetchLiveEmSectors,
  fetchLiveSinaSectors,
  fetchLiveEmBreadth,
  fetchLiveEmPools,
  fetchLiveSinaNews,
  fetchLiveEmLhb,
  getShanghaiDateInfo,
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
  themeEtfs: './data/theme_etfs.json',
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

    const nextEtfRadar = (Array.isArray(nextMarket.etf_radar) ? nextMarket.etf_radar : []).map((etf) => {
      const q = getStockQuote(etf.code);
      if (!q) return etf;
      return { ...etf, price: q.price, close: q.price, pct_chg: q.pctChg ?? etf.pct_chg };
    });
    if (!nextEtfRadar.some((etf) => etf.code === '512800')) {
      const quote = getStockQuote('512800');
      nextEtfRadar.push({
        code: '512800',
        name: '银行ETF',
        price: quote?.price,
        pct_chg: quote?.pctChg,
        role: '银行红利权重锚',
      });
    }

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
          lhb_pct_chg: st.lhb_pct_chg ?? st.pct_chg,
          live_price: q.price,
          live_pct_chg: q.pctChg ?? st.pct_chg,
          live_turnover_yi:
            q.turnoverYi > 0 ? Number(q.turnoverYi.toFixed(2)) : st.turnover_yi,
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
    themeEtfs: null,
  });
  const [liveQuotes, setLiveQuotes] = useState({});
  const [isLiveOverlay, setIsLiveOverlay] = useState(false);
  const [liveUpdatedAt, setLiveUpdatedAt] = useState(null);
  const [liveTradeDate, setLiveTradeDate] = useState(null);
  const [refreshNotice, setRefreshNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errors, setErrors] = useState({});
  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const noticeTimerRef = useRef(null);

  const showNotice = useCallback((msg) => {
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setRefreshNotice(msg);
    noticeTimerRef.current = window.setTimeout(() => {
      setRefreshNotice('');
    }, 2500);
  }, []);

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

    // Commit static JSON immediately so first paint is instant (never blocked by JSONP timeouts!)
    setData((prev) => ({
      meta: nextData.meta ?? prev.meta,
      market: nextData.market ?? prev.market,
      ladders: nextData.ladders ?? prev.ladders,
      lhb: nextData.lhb ?? prev.lhb,
      seats: nextData.seats ?? prev.seats,
      klines: nextData.klines ?? prev.klines,
      news: nextData.news ?? prev.news,
      stockProfiles: nextData.stockProfiles ?? prev.stockProfiles,
      themeEtfs: nextData.themeEtfs ?? prev.themeEtfs,
    }));
    setErrors(nextErrors);
    setLastFetchedAt(new Date());
    if (!isManual) {
      setLoading(false);
    }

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
    const themeEtfs = nextData.themeEtfs?.themes || {};
    Object.values(themeEtfs).flat().forEach((etf) => {
      if (etf?.code) symbols.push(toTencentSymbol(etf.code, false));
    });
    symbols.push(toTencentSymbol('512800', false));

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

    const shDate = getShanghaiDateInfo();
    const [
      quotesBySym,
      emSectors,
      liveBreadth,
      livePools,
      liveNews,
      liveLhb,
    ] = await Promise.all([
      fetchLiveTencentQuotes(symbols, 4500),
      fetchLiveEmSectors(4500).then((res) =>
        res ? res : fetchLiveSinaSectors(3500)
      ),
      fetchLiveEmBreadth(4500),
      shDate.isAfterOpen
        ? fetchLiveEmPools(shDate.yyyymmdd, 5000)
        : Promise.resolve(null),
      fetchLiveSinaNews(4500),
      fetchLiveEmLhb(nextData.seats, nextData.stockProfiles, {
        force: isManual,
        timeoutMs: 6000,
      }),
    ]);

    const hasEmDualSectors = Boolean(
      emSectors && (emSectors.industry || emSectors.concept)
    );
    const hasSinaFallbackSectors = Boolean(
      emSectors &&
        Array.isArray(emSectors.hot_sectors) &&
        emSectors.hot_sectors.length > 0
    );
    const hasLiveSectors = hasEmDualSectors || hasSinaFallbackSectors;
    const hasLiveBreadth = Boolean(liveBreadth);
    const hasLivePools = Boolean(
      livePools && Array.isArray(livePools.ladders) && livePools.ladders.length > 0
    );
    const hasLiveNews = Boolean(
      liveNews && Array.isArray(liveNews.items) && liveNews.items.length > 0
    );
    const hasLiveLhb = Boolean(
      liveLhb && Array.isArray(liveLhb.items) && liveLhb.items.length > 0
    );

    // Fetch today's live Tencent quotes for any newly fetched LHB stocks missing from quotesBySym
    let mergedQuotesBySym = quotesBySym;
    if (hasLiveLhb) {
      const missingSyms = [];
      liveLhb.items.forEach((st) => {
        if (!st?.code) return;
        const sym = toTencentSymbol(st.code, false);
        if (sym && !mergedQuotesBySym[sym]) {
          missingSyms.push(sym);
        }
      });
      if (missingSyms.length > 0) {
        const extraQuotes = await fetchLiveTencentQuotes(missingSyms, 4500);
        if (extraQuotes && Object.keys(extraQuotes).length > 0) {
          mergedQuotesBySym = { ...mergedQuotesBySym, ...extraQuotes };
        }
      }
    }

    const hasLiveQuotes = Object.keys(mergedQuotesBySym).length > 0;
    const hasLive =
      hasLiveQuotes ||
      hasLiveSectors ||
      hasLiveBreadth ||
      hasLivePools ||
      hasLiveNews ||
      hasLiveLhb;

    if (hasLiveQuotes) {
      const stockQuotesByCode = {};
      Object.entries(mergedQuotesBySym).forEach(([sym, q]) => {
        if (!q || sym === 'sh000001') return;
        stockQuotesByCode[sym.slice(2)] = q;
      });
      setLiveQuotes(stockQuotesByCode);
    }

    const nowHMS = formatNowHMS();
    if (hasLive) {
      setIsLiveOverlay(true);
      setLiveUpdatedAt(nowHMS);
      if (hasLiveQuotes || hasLivePools) {
        setLiveTradeDate(shDate.dateStr);
      }
      if (isManual) {
        showNotice(`已直连最新行情 ${nowHMS}`);
      }
    } else {
      setIsLiveOverlay(false);
      if (isManual) {
        showNotice('已刷新云端数据');
      }
    }

    setData((prev) => {
      const combined = {
        meta: nextData.meta ?? prev.meta,
        market: nextData.market ?? prev.market,
        ladders: nextData.ladders ?? prev.ladders,
        lhb: hasLiveLhb ? liveLhb : nextData.lhb ?? prev.lhb,
        seats: nextData.seats ?? prev.seats,
        klines: nextData.klines ?? prev.klines,
        news: nextData.news ?? prev.news,
        stockProfiles: nextData.stockProfiles ?? prev.stockProfiles,
        themeEtfs: nextData.themeEtfs ?? prev.themeEtfs,
      };
      let next = hasLiveQuotes
        ? applyLiveOverlay(combined, mergedQuotesBySym).merged
        : combined;

      if (next.market) {
        let nextMarket = { ...next.market };
        if (hasEmDualSectors) {
          nextMarket.sector_boards = emSectors;
          if (emSectors.industry?.hot?.length > 0) {
            nextMarket.hot_sectors = emSectors.industry.hot;
          }
          if (emSectors.industry?.cold?.length > 0) {
            nextMarket.cold_sectors = emSectors.industry.cold;
          }
        } else if (hasSinaFallbackSectors) {
          nextMarket.hot_sectors = emSectors.hot_sectors;
          nextMarket.cold_sectors = emSectors.cold_sectors;
        }
        if (hasLiveBreadth || hasLivePools) {
          nextMarket.breadth = {
            ...(nextMarket.breadth || {}),
            ...(hasLiveBreadth ? liveBreadth : {}),
            ...(hasLivePools
              ? {
                  limit_up: livePools.limit_up,
                  limit_down: livePools.limit_down,
                  broken_boards: livePools.broken_boards,
                  ...(livePools.seal_rate != null
                    ? { seal_rate: livePools.seal_rate }
                    : {}),
                }
              : {}),
          };
        }
        next = { ...next, market: nextMarket };
      }

      if (hasLivePools) {
        const profilesMap =
          next.stockProfiles?.stocks || next.stockProfiles || {};
        const maxB = livePools.max_boards;
        const enrichedLadders = livePools.ladders.map((grp) => ({
          ...grp,
          stocks: grp.stocks.map((st) => {
            const prof = profilesMap[st.code] || null;
            const roles = [];
            if (grp.boards === maxB && maxB >= 3) roles.push('情绪龙头');
            else if (grp.boards >= 3) roles.push('板块龙头');
            if (Array.isArray(prof?.base_roles)) {
              prof.base_roles.forEach((r) => {
                if (!roles.includes(r)) roles.push(r);
              });
            }
            if ((st.turnover_yi ?? 0) >= 30 && !roles.includes('容量中军')) {
              roles.push('容量中军');
            }
            return {
              ...st,
              roles,
              concepts: prof?.concepts || (st.sector ? [st.sector] : []),
              themes: prof?.theme_l1 || prof?.themes || [],
              l2_theme: Array.isArray(prof?.theme_l2) ? prof.theme_l2[0] : '',
            };
          }),
        }));

        next = {
          ...next,
          ladders: {
            ...(next.ladders || {}),
            trade_date: shDate.dateStr,
            max_boards: livePools.max_boards,
            ladders: enrichedLadders,
            radar_688: livePools.radar_688,
            limit_down_list: livePools.limit_down_list,
          },
        };
      }

      if (hasLiveNews) {
        next = { ...next, news: liveNews };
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
    liveTradeDate,
    refreshNotice,
    loading,
    refreshing,
    errors,
    lastFetchedAt,
    refresh: () => loadAll(true),
  };
}
