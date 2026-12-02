import { useState, useEffect, useCallback } from 'react';

const ENDPOINTS = {
  meta: './data/meta.json',
  market: './data/market.json',
  ladders: './data/ladders.json',
  lhb: './data/lhb.json',
  seats: './data/seats.json',
  klines: './data/klines.json',
  news: './data/news.json',
};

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

export function useRadarData() {
  const [data, setData] = useState({
    meta: null,
    market: null,
    ladders: null,
    lhb: null,
    seats: null,
    klines: null,
    news: null,
  });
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

    setData((prev) => ({
      meta: nextData.meta ?? prev.meta,
      market: nextData.market ?? prev.market,
      ladders: nextData.ladders ?? prev.ladders,
      lhb: nextData.lhb ?? prev.lhb,
      seats: nextData.seats ?? prev.seats,
      klines: nextData.klines ?? prev.klines,
      news: nextData.news ?? prev.news,
    }));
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
    loading,
    refreshing,
    errors,
    lastFetchedAt,
    refresh: () => loadAll(true),
  };
}
