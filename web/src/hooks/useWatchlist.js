import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'dragon_radar_watchlist_v1';

const DEFAULT_SEEDS = [
  {
    code: '002261',
    name: '拓维信息',
    board_type: '主板',
    source: '核心自选',
    addedAt: 1,
  },
  {
    code: '000158',
    name: '常山北明',
    board_type: '主板',
    source: '核心自选',
    addedAt: 2,
  },
  {
    code: '002281',
    name: '光迅科技',
    board_type: '主板',
    source: '核心自选',
    addedAt: 3,
  },
  {
    code: '588000',
    name: '科创50ETF',
    board_type: 'ETF',
    source: 'ETF风向标',
    addedAt: 4,
  },
];

export function inferBoardType(code, fallback) {
  if (fallback) return fallback;
  const c = String(code || '').trim();
  if (c.startsWith('688')) return '科创雷达';
  if (c.startsWith('300') || c.startsWith('301')) return '创业板';
  if (
    c.startsWith('588') ||
    c.startsWith('510') ||
    c.startsWith('512') ||
    c.startsWith('515') ||
    c.startsWith('159')
  ) {
    return 'ETF';
  }
  if (c.startsWith('8') || c.startsWith('4') || c.startsWith('92')) {
    return '北交所';
  }
  return '主板';
}

function loadInitialWatchlist() {
  if (typeof window === 'undefined') return DEFAULT_SEEDS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SEEDS));
      return DEFAULT_SEEDS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return DEFAULT_SEEDS;
  }
}

export function useWatchlist() {
  const [watchlist, setWatchlist] = useState(loadInitialWatchlist);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(watchlist));
    } catch {
      // Ignore storage quota errors
    }
  }, [watchlist]);

  const isWatchlisted = useCallback(
    (code) => {
      const clean = String(code || '').trim();
      return watchlist.some((item) => item.code === clean);
    },
    [watchlist]
  );

  const addWatchlist = useCallback((item) => {
    const code = String(item?.code || '').trim();
    if (!code) return false;
    let added = false;
    setWatchlist((prev) => {
      if (prev.some((x) => x.code === code)) return prev;
      added = true;
      return [
        {
          code,
          name: String(item.name || '').trim() || code,
          board_type: inferBoardType(code, item.board_type),
          source: item.source || '自选关注',
          addedAt: Date.now(),
        },
        ...prev,
      ];
    });
    return added;
  }, []);

  const addManyWatchlist = useCallback((items) => {
    if (!Array.isArray(items) || items.length === 0) return 0;
    let addedCount = 0;
    setWatchlist((prev) => {
      const existing = new Set(prev.map((x) => x.code));
      const toInsert = [];
      items.forEach((item) => {
        const code = String(item?.code || '').trim();
        if (!code || existing.has(code)) return;
        existing.add(code);
        addedCount += 1;
        toInsert.push({
          code,
          name: String(item.name || '').trim() || code,
          board_type: inferBoardType(code, item.board_type),
          source: item.source || 'S级龙虎榜',
          addedAt: Date.now(),
        });
      });
      return toInsert.length > 0 ? [...toInsert, ...prev] : prev;
    });
    return addedCount;
  }, []);

  const removeWatchlist = useCallback((code) => {
    const clean = String(code || '').trim();
    setWatchlist((prev) => prev.filter((item) => item.code !== clean));
  }, []);

  const toggleWatchlist = useCallback((item) => {
    const code = String(item?.code || '').trim();
    if (!code) return;
    setWatchlist((prev) => {
      if (prev.some((x) => x.code === code)) {
        return prev.filter((x) => x.code !== code);
      }
      return [
        {
          code,
          name: String(item.name || '').trim() || code,
          board_type: inferBoardType(code, item.board_type),
          source: item.source || '自选关注',
          addedAt: Date.now(),
        },
        ...prev,
      ];
    });
  }, []);

  return {
    watchlist,
    isWatchlisted,
    addWatchlist,
    addManyWatchlist,
    removeWatchlist,
    toggleWatchlist,
  };
}
