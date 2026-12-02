import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as echarts from 'echarts/core';
import { CandlestickChart, BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  AxisPointerComponent,
  MarkLineComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import {
  X,
  ArrowLeft,
  Star,
  Loader2,
  TrendingUp,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  computeChartIndicators,
  aggregateBars,
  calcMACD,
} from '../utils/indicators';
import {
  fetchLiveStockDetail,
  fetchLiveIntraday,
  fetchLiveKlineBars,
  getCachedStockDetail,
  getCachedIntraday,
  getCachedKlineBars,
} from '../utils/liveQuotes';
import {
  toNumber,
  formatNum,
  formatPct,
  formatYi,
  getChgTextClass,
} from '../utils/format';

echarts.use([
  CandlestickChart,
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  AxisPointerComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

const UP_COLOR = '#ef4444';
const DOWN_COLOR = '#10b981';

const PERIODS = [
  { id: 'intraday', label: '分时' },
  { id: 'day', label: '日K' },
  { id: 'week', label: '周K' },
  { id: 'month', label: '月K' },
];

/**
 * Full 241-slot A-share trading session timeline: 09:30–11:30 & 13:00–15:00.
 */
function buildTradingTimeline() {
  const slots = [];
  for (let m = 9 * 60 + 30; m <= 11 * 60 + 30; m += 1) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  for (let m = 13 * 60 + 1; m <= 15 * 60; m += 1) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  return slots;
}

const FULL_TIMELINE = buildTradingTimeline();

function normalizeIntradayPoints(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((pt) => {
      if (!pt || typeof pt !== 'object') return null;
      const time = String(pt.time ?? pt.t ?? '').trim();
      const price = Number(pt.price ?? pt.p ?? pt.close);
      const avg = Number(pt.avg ?? pt.avg_price ?? pt.vwap ?? price);
      const volume = Number(pt.volume ?? pt.vol ?? pt.v ?? 0);
      if (!time || !Number.isFinite(price)) return null;
      return {
        time: time.length > 5 ? time.slice(-5) : time,
        price,
        avg: Number.isFinite(avg) ? avg : price,
        volume: Number.isFinite(volume) ? volume : 0,
      };
    })
    .filter(Boolean);
}

function formatVolShort(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '--';
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`;
  return String(Math.round(n));
}

export function KlineModal({
  stock,
  klinesData,
  isWatchlisted,
  onToggleWatchlist,
  onClose,
}) {
  const chartContainerRef = useRef(null);
  const chartInstanceRef = useRef(null);

  const [period, setPeriod] = useState('intraday');
  const [liveDetail, setLiveDetail] = useState(null);
  const [liveIntraday, setLiveIntraday] = useState(null);
  const [liveKlinesByPeriod, setLiveKlinesByPeriod] = useState({});
  const [fetchingRemote, setFetchingRemote] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [remoteFailed, setRemoteFailed] = useState(false);

  const code = String(stock?.code || '').trim();
  const localEntry = code ? klinesData?.stocks?.[code] || null : null;

  // Synchronous cache hydration on open + skip network when fresh!
  useEffect(() => {
    if (!stock || !code) return undefined;
    let cancelled = false;
    setPeriod('intraday');
    setLiveKlinesByPeriod({});
    setRemoteFailed(false);

    const cachedDetail = getCachedStockDetail(code);
    const cachedIntraday = getCachedIntraday(code);

    setLiveDetail(cachedDetail?.data || null);
    setLiveIntraday(cachedIntraday?.data || null);

    const needDetail = !cachedDetail?.isFresh;
    const needIntraday = !cachedIntraday?.isFresh;

    if (!needDetail && !needIntraday) {
      setFetchingRemote(false);
      return undefined;
    }

    const hasAnyIntraday =
      Boolean(cachedIntraday?.data?.intraday?.length) ||
      Boolean(localEntry?.intraday?.length);
    if (!hasAnyIntraday) {
      setFetchingRemote(true);
    }

    Promise.all([
      needDetail ? fetchLiveStockDetail(code, { force: false }) : Promise.resolve(cachedDetail?.data),
      needIntraday ? fetchLiveIntraday(code, { force: false }) : Promise.resolve(cachedIntraday?.data),
    ])
      .then(([detail, intra]) => {
        if (cancelled) return;
        if (detail) setLiveDetail(detail);
        if (intra && intra.intraday?.length > 0) {
          setLiveIntraday(intra);
        } else if (!hasAnyIntraday) {
          setRemoteFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled && !hasAnyIntraday) setRemoteFailed(true);
      })
      .finally(() => {
        if (!cancelled) setFetchingRemote(false);
      });

    return () => {
      cancelled = true;
    };
  }, [stock, code, localEntry]);

  // Synchronous cache check + live JSONP fetch for K-line periods
  useEffect(() => {
    if (!stock || !code || period === 'intraday') return undefined;

    const cached = getCachedKlineBars(code, period);
    if (cached?.data?.bars?.length > 0) {
      setLiveKlinesByPeriod((prev) => ({ ...prev, [period]: cached.data.bars }));
      if (cached.isFresh) {
        setFetchingRemote(false);
        return undefined;
      }
    }

    const hasLocalBars =
      Array.isArray(localEntry?.bars) && localEntry.bars.length > 0;
    if (hasLocalBars && !cached) {
      setFetchingRemote(false);
      return undefined;
    }

    let cancelled = false;
    if (!hasLocalBars && !cached?.data?.bars?.length) {
      setFetchingRemote(true);
    }
    setRemoteFailed(false);

    fetchLiveKlineBars(code, period, { force: false })
      .then((res) => {
        if (cancelled) return;
        if (res && res.bars.length > 0) {
          setLiveKlinesByPeriod((prev) => ({ ...prev, [period]: res.bars }));
        } else if (!hasLocalBars && !cached?.data?.bars?.length) {
          setRemoteFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled && !hasLocalBars && !cached?.data?.bars?.length) {
          setRemoteFailed(true);
        }
      })
      .finally(() => {
        if (!cancelled) setFetchingRemote(false);
      });

    return () => {
      cancelled = true;
    };
  }, [stock, code, period, localEntry]);

  const handleManualRefresh = async () => {
    if (!code || manualRefreshing) return;
    setManualRefreshing(true);
    try {
      const tasks = [fetchLiveStockDetail(code, { force: true })];
      if (period === 'intraday') {
        tasks.push(fetchLiveIntraday(code, { force: true }));
      } else {
        tasks.push(fetchLiveKlineBars(code, period, { force: true }));
      }
      const [detail, chartRes] = await Promise.all(tasks);
      if (detail) setLiveDetail(detail);
      if (period === 'intraday' && chartRes?.intraday?.length > 0) {
        setLiveIntraday(chartRes);
      } else if (period !== 'intraday' && chartRes?.bars?.length > 0) {
        setLiveKlinesByPeriod((prev) => ({ ...prev, [period]: chartRes.bars }));
      }
    } finally {
      setManualRefreshing(false);
    }
  };

  const localBars = useMemo(
    () => (Array.isArray(localEntry?.bars) ? localEntry.bars : []),
    [localEntry]
  );

  const localIntraday = useMemo(
    () => normalizeIntradayPoints(localEntry?.intraday),
    [localEntry]
  );

  // Prefer live full-day intraday when available; fallback to local snapshot immediately
  const intradayPoints = useMemo(() => {
    if (liveIntraday?.intraday?.length > 0) return liveIntraday.intraday;
    return localIntraday;
  }, [liveIntraday, localIntraday]);

  const activeBars = useMemo(() => {
    if (period === 'intraday') return [];
    if (liveKlinesByPeriod[period]?.length > 0) {
      return liveKlinesByPeriod[period];
    }
    if (localBars.length > 0) {
      if (period === 'week') return aggregateBars(localBars, 'week');
      if (period === 'month') return aggregateBars(localBars, 'month');
      return localBars;
    }
    return [];
  }, [period, localBars, liveKlinesByPeriod]);

  const preClose = useMemo(() => {
    const direct = toNumber(
      liveDetail?.preClose ?? liveIntraday?.pre_close ?? localEntry?.pre_close
    );
    if (direct !== null && direct > 0) return direct;
    if (localBars.length >= 2) {
      const prev = toNumber(localBars[localBars.length - 2]?.close);
      if (prev !== null && prev > 0) return prev;
    }
    if (intradayPoints.length > 0) return intradayPoints[0].price;
    return null;
  }, [liveDetail, liveIntraday, localEntry, localBars, intradayPoints]);

  const indicators = useMemo(
    () => computeChartIndicators(activeBars),
    [activeBars]
  );

  const latestBar =
    localBars.length > 0 ? localBars[localBars.length - 1] : null;
  const latestIntraday =
    intradayPoints.length > 0
      ? intradayPoints[intradayPoints.length - 1]
      : null;

  const displayName =
    liveDetail?.name ||
    stock?.name ||
    localEntry?.name ||
    liveIntraday?.name ||
    code;
  const displayBoard = stock?.board_type || localEntry?.board_type || '';
  const displayClose =
    liveDetail?.price ??
    latestIntraday?.price ??
    stock?.close ??
    stock?.price ??
    latestBar?.close;
  const displayPct =
    liveDetail?.pctChg ??
    (latestIntraday && preClose
      ? ((latestIntraday.price - preClose) / preClose) * 100
      : stock?.pct_chg ?? latestBar?.pct_chg);
  const displayChg =
    liveDetail?.chg ??
    (displayClose != null && preClose != null
      ? Number(displayClose) - Number(preClose)
      : null);

  const priceDecimals =
    displayClose != null && Number(displayClose) > 0 && Number(displayClose) < 10
      ? 3
      : indicators.priceDecimals;
  const macdDecimals = priceDecimals === 3 ? 4 : 3;

  // Intraday MACD(12, 26, 9) computed from minute prices
  const intradayMacd = useMemo(() => {
    if (intradayPoints.length === 0) return { dif: [], dea: [], macd: [] };
    const prices = intradayPoints.map((p) => p.price);
    return calcMACD(prices, 12, 26, 9, macdDecimals);
  }, [intradayPoints, macdDecimals]);

  const starred = code ? isWatchlisted?.(code) : false;

  const lastIdx = activeBars.length - 1;
  const lastMa5 = lastIdx >= 0 ? indicators.ma5[lastIdx] : null;
  const lastMa10 = lastIdx >= 0 ? indicators.ma10[lastIdx] : null;
  const lastMa20 = lastIdx >= 0 ? indicators.ma20[lastIdx] : null;
  const lastDif =
    period === 'intraday'
      ? intradayMacd.dif[intradayPoints.length - 1] ?? null
      : lastIdx >= 0
      ? indicators.dif[lastIdx]
      : null;
  const lastDea =
    period === 'intraday'
      ? intradayMacd.dea[intradayPoints.length - 1] ?? null
      : lastIdx >= 0
      ? indicators.dea[lastIdx]
      : null;
  const lastMacd =
    period === 'intraday'
      ? intradayMacd.macd[intradayPoints.length - 1] ?? null
      : lastIdx >= 0
      ? indicators.macd[lastIdx]
      : null;

  const hasChartData =
    period === 'intraday' ? intradayPoints.length > 0 : activeBars.length > 0;

  // Render ECharts
  useEffect(() => {
    if (!stock || !chartContainerRef.current || !hasChartData) return undefined;

    const el = chartContainerRef.current;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartInstanceRef.current = chart;

    if (period === 'intraday') {
      // Map intraday points onto the full 241-slot trading timeline (09:30–15:00)
      const ptByTime = new Map();
      const idxByTime = new Map();
      intradayPoints.forEach((pt, idx) => {
        ptByTime.set(pt.time, pt);
        idxByTime.set(pt.time, idx);
      });

      const timeline = FULL_TIMELINE;
      const prices = timeline.map((t) => ptByTime.get(t)?.price ?? null);
      const avgs = timeline.map((t) => ptByTime.get(t)?.avg ?? null);
      const baseClose = preClose || intradayPoints[0]?.price || 1;

      let maxDiff = 0;
      intradayPoints.forEach((p) => {
        maxDiff = Math.max(
          maxDiff,
          Math.abs(p.price - baseClose),
          Math.abs(p.avg - baseClose)
        );
      });
      if (maxDiff < baseClose * 0.01) {
        maxDiff = baseClose * 0.015;
      } else {
        maxDiff *= 1.12;
      }
      const yMin = baseClose - maxDiff;
      const yMax = baseClose + maxDiff;

      const volBars = timeline.map((t) => {
        const pt = ptByTime.get(t);
        if (!pt) return null;
        const i = idxByTime.get(t) ?? 0;
        const prevP = i > 0 ? intradayPoints[i - 1].price : baseClose;
        return {
          value: pt.volume,
          itemStyle: {
            color:
              pt.price >= prevP
                ? 'rgba(239, 68, 68, 0.72)'
                : 'rgba(16, 185, 129, 0.72)',
          },
        };
      });

      const difSeries = timeline.map((t) => {
        const i = idxByTime.get(t);
        return i !== undefined ? intradayMacd.dif[i] : null;
      });
      const deaSeries = timeline.map((t) => {
        const i = idxByTime.get(t);
        return i !== undefined ? intradayMacd.dea[i] : null;
      });
      const macdBars = timeline.map((t) => {
        const i = idxByTime.get(t);
        if (i === undefined) return null;
        const v = intradayMacd.macd[i];
        return {
          value: v,
          itemStyle: {
            color:
              (v ?? 0) >= 0
                ? 'rgba(239, 68, 68, 0.85)'
                : 'rgba(16, 185, 129, 0.85)',
          },
        };
      });

      const option = {
        backgroundColor: '#0b0f19',
        animation: false,
        axisPointer: {
          link: [{ xAxisIndex: 'all' }],
          lineStyle: {
            color: 'rgba(148, 163, 184, 0.45)',
            width: 1,
            type: 'dashed',
          },
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'cross' },
          backgroundColor: 'rgba(17, 24, 39, 0.94)',
          borderColor: 'rgba(255, 255, 255, 0.12)',
          borderWidth: 1,
          padding: [8, 10],
          textStyle: { color: '#e2e8f0', fontSize: 11 },
          confine: true,
          formatter: (params) => {
            if (!Array.isArray(params) || params.length === 0) return '';
            const slotIdx = params[0].dataIndex;
            const t = timeline[slotIdx];
            const pt = ptByTime.get(t);
            if (!pt) return '';
            const i = idxByTime.get(t) ?? 0;
            const pct = ((pt.price - baseClose) / baseClose) * 100;
            const pctColor =
              pct > 0 ? UP_COLOR : pct < 0 ? DOWN_COLOR : '#94a3b8';
            const dVal = intradayMacd.dif[i];
            const eVal = intradayMacd.dea[i];
            const mVal = intradayMacd.macd[i];
            return [
              `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${pt.time}</div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>现价</span><b style="color:${pctColor};font-variant-numeric:tabular-nums">${formatNum(pt.price, priceDecimals)}</b></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>涨跌幅</span><span style="color:${pctColor};font-weight:700;font-variant-numeric:tabular-nums">${formatPct(pct)}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>均价</span><span style="color:#f59e0b;font-variant-numeric:tabular-nums">${formatNum(pt.avg, priceDecimals)}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>成交量</span><span style="font-variant-numeric:tabular-nums">${formatVolShort(pt.volume)}</span></div>`,
              `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.08);font-variant-numeric:tabular-nums;font-size:10px">` +
                `<span style="color:#f59e0b">DIF ${dVal != null ? dVal.toFixed(macdDecimals) : '--'}</span> ` +
                `<span style="color:#38bdf8;margin-left:6px">DEA ${eVal != null ? eVal.toFixed(macdDecimals) : '--'}</span> ` +
                `<span style="color:${(mVal ?? 0) >= 0 ? UP_COLOR : DOWN_COLOR};margin-left:6px">M ${mVal != null ? mVal.toFixed(macdDecimals) : '--'}</span>` +
                `</div>`,
            ].join('');
          },
        },
        grid: [
          { left: 46, right: 44, top: '4%', height: '44%' },
          { left: 46, right: 44, top: '53%', height: '17%' },
          { left: 46, right: 44, top: '74%', height: '19%' },
        ],
        xAxis: [
          {
            type: 'category',
            gridIndex: 0,
            data: timeline,
            boundaryGap: false,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: { show: false },
            splitLine: { show: false },
          },
          {
            type: 'category',
            gridIndex: 1,
            data: timeline,
            boundaryGap: false,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: { show: false },
            splitLine: { show: false },
          },
          {
            type: 'category',
            gridIndex: 2,
            data: timeline,
            boundaryGap: false,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: {
              color: '#64748b',
              fontSize: 10,
              interval: 0,
              formatter: (val, idx) => {
                if (idx === 0) return '09:30';
                if (idx === 120) return '11:30/13:00';
                if (idx === timeline.length - 1) return '15:00';
                return '';
              },
            },
            splitLine: { show: false },
          },
        ],
        yAxis: [
          {
            type: 'value',
            gridIndex: 0,
            min: yMin,
            max: yMax,
            interval: (yMax - yMin) / 4,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
            axisLabel: {
              fontSize: 9,
              color: (val) => {
                const n = Number(val);
                if (Math.abs(n - baseClose) < 1e-6) return '#94a3b8';
                return n > baseClose ? UP_COLOR : DOWN_COLOR;
              },
              formatter: (v) => Number(v).toFixed(priceDecimals),
            },
          },
          {
            type: 'value',
            gridIndex: 0,
            position: 'right',
            min: yMin,
            max: yMax,
            interval: (yMax - yMin) / 4,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: {
              fontSize: 9,
              color: (val) => {
                const n = Number(val);
                if (Math.abs(n - baseClose) < 1e-6) return '#94a3b8';
                return n > baseClose ? UP_COLOR : DOWN_COLOR;
              },
              formatter: (v) => {
                const pct = ((Number(v) - baseClose) / baseClose) * 100;
                const sign = pct > 0.005 ? '+' : '';
                return `${sign}${pct.toFixed(1)}%`;
              },
            },
          },
          {
            type: 'value',
            gridIndex: 1,
            splitNumber: 2,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: {
              color: '#64748b',
              fontSize: 9,
              formatter: (v) => (v === 0 ? '' : formatVolShort(v)),
            },
          },
          {
            type: 'value',
            gridIndex: 2,
            splitNumber: 2,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: 'rgba(255,255,255,0.04)' } },
            axisLabel: {
              color: '#64748b',
              fontSize: 9,
              formatter: (v) => Number(v).toFixed(2),
            },
          },
        ],
        series: [
          {
            name: '分时',
            type: 'line',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: prices,
            showSymbol: false,
            connectNulls: false,
            lineStyle: { width: 1.5, color: '#f8fafc' },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(248, 250, 252, 0.14)' },
                { offset: 1, color: 'rgba(11, 15, 25, 0.0)' },
              ]),
            },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: {
                color: '#64748b',
                type: 'dashed',
                width: 1,
              },
              label: { show: false },
              data: [{ yAxis: baseClose }],
            },
          },
          {
            name: '均价',
            type: 'line',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: avgs,
            showSymbol: false,
            connectNulls: false,
            lineStyle: { width: 1.2, color: '#f59e0b' },
          },
          {
            name: '成交量',
            type: 'bar',
            xAxisIndex: 1,
            yAxisIndex: 2,
            data: volBars,
            barMaxWidth: 3,
          },
          {
            name: 'MACD',
            type: 'bar',
            xAxisIndex: 2,
            yAxisIndex: 3,
            data: macdBars,
            barMaxWidth: 3,
          },
          {
            name: 'DIF',
            type: 'line',
            xAxisIndex: 2,
            yAxisIndex: 3,
            data: difSeries,
            showSymbol: false,
            connectNulls: false,
            lineStyle: { width: 1.1, color: '#f59e0b' },
          },
          {
            name: 'DEA',
            type: 'line',
            xAxisIndex: 2,
            yAxisIndex: 3,
            data: deaSeries,
            showSymbol: false,
            connectNulls: false,
            lineStyle: { width: 1.1, color: '#38bdf8' },
          },
        ],
      };

      chart.setOption(option);
    } else {
      // 日K / 周K / 月K: 3 synchronized panels (K线+MA, VOL, MACD)
      const dates = activeBars.map((b) => String(b.date || ''));
      const ohlc = activeBars.map((b) => [
        Number(b.open),
        Number(b.close),
        Number(b.low),
        Number(b.high),
      ]);
      const volumes = activeBars.map((b) => ({
        value: Number(b.volume) || 0,
        itemStyle: {
          color:
            Number(b.close) >= Number(b.open)
              ? 'rgba(239, 68, 68, 0.72)'
              : 'rgba(16, 185, 129, 0.72)',
        },
      }));
      const macdBars = indicators.macd.map((v) => ({
        value: v,
        itemStyle: {
          color:
            (v ?? 0) >= 0
              ? 'rgba(239, 68, 68, 0.85)'
              : 'rgba(16, 185, 129, 0.85)',
        },
      }));

      const visibleCount = period === 'day' ? 40 : 30;
      const startPct =
        activeBars.length > visibleCount
          ? Math.max(0, Math.round((1 - visibleCount / activeBars.length) * 100))
          : 0;
      const pDec = indicators.priceDecimals;
      const mDec = indicators.macdDecimals;

      const option = {
        backgroundColor: '#0b0f19',
        animation: false,
        axisPointer: {
          link: [{ xAxisIndex: 'all' }],
          lineStyle: {
            color: 'rgba(148, 163, 184, 0.45)',
            width: 1,
            type: 'dashed',
          },
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'cross' },
          backgroundColor: 'rgba(17, 24, 39, 0.94)',
          borderColor: 'rgba(255, 255, 255, 0.12)',
          borderWidth: 1,
          padding: [8, 10],
          textStyle: { color: '#e2e8f0', fontSize: 11 },
          confine: true,
          formatter: (params) => {
            if (!Array.isArray(params) || params.length === 0) return '';
            const idx = params[0].dataIndex;
            const b = activeBars[idx];
            if (!b) return '';
            const pctVal = toNumber(b.pct_chg);
            const pctColor =
              pctVal === null || pctVal === 0
                ? '#94a3b8'
                : pctVal > 0
                ? UP_COLOR
                : DOWN_COLOR;
            const dVal = indicators.dif[idx];
            const eVal = indicators.dea[idx];
            const mVal = indicators.macd[idx];
            return [
              `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${b.date}</div>`,
              `<div style="display:flex;justify-content:space-between;gap:12px"><span>开 / 收</span><span style="font-variant-numeric:tabular-nums">${formatNum(b.open, pDec)} / <b style="color:${pctColor}">${formatNum(b.close, pDec)}</b></span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:12px"><span>高 / 低</span><span style="font-variant-numeric:tabular-nums">${formatNum(b.high, pDec)} / ${formatNum(b.low, pDec)}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:12px"><span>涨跌幅</span><span style="color:${pctColor};font-weight:700;font-variant-numeric:tabular-nums">${formatPct(pctVal)}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:12px"><span>成交量</span><span style="font-variant-numeric:tabular-nums">${formatVolShort(b.volume)}</span></div>`,
              `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.08);font-variant-numeric:tabular-nums;font-size:10px">` +
                `<span style="color:#f59e0b">DIF ${dVal != null ? dVal.toFixed(mDec) : '--'}</span> ` +
                `<span style="color:#38bdf8;margin-left:6px">DEA ${eVal != null ? eVal.toFixed(mDec) : '--'}</span> ` +
                `<span style="color:${(mVal ?? 0) >= 0 ? UP_COLOR : DOWN_COLOR};margin-left:6px">MACD ${mVal != null ? mVal.toFixed(mDec) : '--'}</span>` +
                `</div>`,
            ].join('');
          },
        },
        grid: [
          { left: 46, right: 10, top: '4%', height: '48%' },
          { left: 46, right: 10, top: '57%', height: '16%' },
          { left: 46, right: 10, top: '77%', height: '18%' },
        ],
        xAxis: [
          {
            type: 'category',
            gridIndex: 0,
            data: dates,
            boundaryGap: true,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: { show: false },
            splitLine: { show: false },
          },
          {
            type: 'category',
            gridIndex: 1,
            data: dates,
            boundaryGap: true,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: { show: false },
            splitLine: { show: false },
          },
          {
            type: 'category',
            gridIndex: 2,
            data: dates,
            boundaryGap: true,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: {
              color: '#64748b',
              fontSize: 10,
              formatter: (v) =>
                period === 'month'
                  ? v.slice(0, 7)
                  : v.length >= 10
                  ? v.slice(5)
                  : v,
            },
            splitLine: { show: false },
          },
        ],
        yAxis: [
          {
            scale: true,
            gridIndex: 0,
            splitNumber: 4,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: 'rgba(255,255,255,0.05)' } },
            axisLabel: {
              color: '#64748b',
              fontSize: 10,
              formatter: (v) => Number(v).toFixed(pDec === 3 ? 2 : 1),
            },
          },
          {
            scale: true,
            gridIndex: 1,
            splitNumber: 2,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: {
              color: '#64748b',
              fontSize: 9,
              formatter: (v) => (v === 0 ? '' : formatVolShort(v)),
            },
          },
          {
            scale: true,
            gridIndex: 2,
            splitNumber: 2,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: 'rgba(255,255,255,0.04)' } },
            axisLabel: {
              color: '#64748b',
              fontSize: 9,
              formatter: (v) => Number(v).toFixed(2),
            },
          },
        ],
        dataZoom: [
          {
            type: 'inside',
            xAxisIndex: [0, 1, 2],
            start: startPct,
            end: 100,
            minValueSpan: 5,
          },
        ],
        series: [
          {
            name: 'K线',
            type: 'candlestick',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: ohlc,
            itemStyle: {
              color: UP_COLOR,
              color0: DOWN_COLOR,
              borderColor: UP_COLOR,
              borderColor0: DOWN_COLOR,
            },
          },
          {
            name: 'MA5',
            type: 'line',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: indicators.ma5,
            smooth: false,
            showSymbol: false,
            lineStyle: { width: 1.2, color: '#f59e0b' },
          },
          {
            name: 'MA10',
            type: 'line',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: indicators.ma10,
            smooth: false,
            showSymbol: false,
            lineStyle: { width: 1.2, color: '#38bdf8' },
          },
          {
            name: 'MA20',
            type: 'line',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: indicators.ma20,
            smooth: false,
            showSymbol: false,
            lineStyle: { width: 1.2, color: '#c084fc' },
          },
          {
            name: 'VOL',
            type: 'bar',
            xAxisIndex: 1,
            yAxisIndex: 1,
            data: volumes,
            barMaxWidth: 10,
          },
          {
            name: 'MACD',
            type: 'bar',
            xAxisIndex: 2,
            yAxisIndex: 2,
            data: macdBars,
            barMaxWidth: 8,
          },
          {
            name: 'DIF',
            type: 'line',
            xAxisIndex: 2,
            yAxisIndex: 2,
            data: indicators.dif,
            showSymbol: false,
            lineStyle: { width: 1.2, color: '#f59e0b' },
          },
          {
            name: 'DEA',
            type: 'line',
            xAxisIndex: 2,
            yAxisIndex: 2,
            data: indicators.dea,
            showSymbol: false,
            lineStyle: { width: 1.2, color: '#38bdf8' },
          },
        ],
      };

      chart.setOption(option);
    }

    const handleResize = () => {
      chart.resize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
      chartInstanceRef.current = null;
    };
  }, [
    stock,
    period,
    hasChartData,
    intradayPoints,
    intradayMacd,
    preClose,
    activeBars,
    indicators,
    priceDecimals,
    macdDecimals,
  ]);

  if (!stock) return null;

  const chgColor = getChgTextClass(displayPct);
  const openVal = liveDetail?.open ?? latestBar?.open ?? null;
  const highVal = liveDetail?.high ?? latestBar?.high ?? null;
  const lowVal = liveDetail?.low ?? latestBar?.low ?? null;
  const turnoverRateVal = liveDetail?.turnoverRate ?? null;
  const turnoverYiVal = liveDetail?.turnoverYi ?? stock?.turnover_yi ?? null;
  const floatMvYiVal = liveDetail?.floatMvYi ?? null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg h-[92vh] sm:h-[700px] rounded-t-2xl sm:rounded-2xl bg-[#0b0f19] border-t sm:border border-white/10 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar: ← 返回 + Name/Code + Star + Close */}
        <div className="px-3 py-2.5 bg-[#111827] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 active:scale-95 text-slate-200 text-xs font-semibold flex items-center gap-1 shrink-0 transition-all"
              aria-label="返回"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[15px] font-bold text-slate-100 truncate">
                  {displayName}
                </h2>
                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                  {code}
                </span>
                {displayBoard && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70 shrink-0">
                    {displayBoard}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={manualRefreshing}
              className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 active:scale-95 text-slate-300 flex items-center justify-center transition-all disabled:opacity-60"
              aria-label="刷新行情"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-red-400 ${
                  manualRefreshing ? 'animate-spin' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() =>
                onToggleWatchlist?.({
                  code,
                  name: displayName,
                  board_type: displayBoard,
                  source: stock.source || 'K线加入',
                })
              }
              className={`h-8 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-all active:scale-95 ${
                starred
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/45'
                  : 'bg-slate-800/80 text-slate-300 border-slate-700/70 hover:text-white'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  starred ? 'fill-amber-400 text-amber-400' : ''
                }`}
              />
              <span>{starred ? '已自选' : '+自选'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors"
              aria-label="关闭K线"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Eastmoney-Style Compact Stock Quote Panel */}
        <div className="px-3.5 py-2.5 bg-[#0e1422] border-b border-white/[0.06] shrink-0">
          <div className="flex items-center justify-between gap-3">
            {/* Left: Big Price + Chg + PctChg */}
            <div className="shrink-0 tabular-nums">
              <div className={`text-2xl font-extrabold leading-none ${chgColor}`}>
                {displayClose != null
                  ? formatNum(displayClose, priceDecimals)
                  : '--'}
              </div>
              <div className={`flex items-center gap-1.5 mt-1 text-xs font-semibold ${chgColor}`}>
                <span>
                  {displayChg != null
                    ? `${displayChg > 0 ? '+' : ''}${displayChg.toFixed(
                        priceDecimals
                      )}`
                    : '--'}
                </span>
                <span>{formatPct(displayPct)}</span>
              </div>
            </div>

            {/* Right: 2x3 Crisp Grid */}
            <div className="flex-1 grid grid-cols-3 gap-x-2 gap-y-1 text-[10px] tabular-nums">
              <div className="flex justify-between gap-1">
                <span className="text-slate-500">今开</span>
                <span className="text-slate-200 font-medium">
                  {openVal != null ? formatNum(openVal, priceDecimals) : '--'}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <span className="text-slate-500">最高</span>
                <span className="text-red-400 font-medium">
                  {highVal != null ? formatNum(highVal, priceDecimals) : '--'}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <span className="text-slate-500">最低</span>
                <span className="text-emerald-400 font-medium">
                  {lowVal != null ? formatNum(lowVal, priceDecimals) : '--'}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <span className="text-slate-500">换手</span>
                <span className="text-slate-200 font-medium">
                  {turnoverRateVal != null
                    ? `${turnoverRateVal.toFixed(2)}%`
                    : '--'}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <span className="text-slate-500">额</span>
                <span className="text-slate-200 font-medium">
                  {turnoverYiVal != null ? formatYi(turnoverYiVal, false, 1) : '--'}
                </span>
              </div>
              <div className="flex justify-between gap-1">
                <span className="text-slate-500">流值</span>
                <span className="text-slate-200 font-medium">
                  {floatMvYiVal != null ? formatYi(floatMvYiVal, false, 0) : '--'}
                </span>
              </div>
            </div>
          </div>

          {/* Compact Secondary Strip */}
          <div className="mt-2 pt-1.5 border-t border-white/[0.05] flex items-center justify-between gap-2 text-[10px] text-slate-400 tabular-nums overflow-x-auto no-scrollbar">
            <span>
              昨收 {preClose != null ? formatNum(preClose, priceDecimals) : '--'}
            </span>
            <span>
              量比{' '}
              {liveDetail?.volRatio != null
                ? liveDetail.volRatio.toFixed(2)
                : '--'}
            </span>
            <span>
              振幅{' '}
              {liveDetail?.amplitude != null
                ? `${liveDetail.amplitude.toFixed(2)}%`
                : '--'}
            </span>
            <span className="text-red-400/90">
              涨停{' '}
              {liveDetail?.limitUp != null
                ? formatNum(liveDetail.limitUp, priceDecimals)
                : '--'}
            </span>
            <span className="text-emerald-400/90">
              跌停{' '}
              {liveDetail?.limitDown != null
                ? formatNum(liveDetail.limitDown, priceDecimals)
                : '--'}
            </span>
            <span>
              PE {liveDetail?.pe != null ? liveDetail.pe.toFixed(1) : '--'}
            </span>
          </div>
        </div>

        {/* 4-Segment Period Bar: 分时 (default) | 日K | 周K | 月K */}
        <div className="px-3.5 py-1.5 bg-[#111827]/80 border-b border-white/[0.06] shrink-0">
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-xl bg-[#0b0f19] border border-white/[0.06]">
            {PERIODS.map((p) => {
              const active = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`py-1 rounded-lg text-xs font-semibold transition-all ${
                    active
                      ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Indicator Legend Strip */}
        {hasChartData && (
          <div className="px-3.5 py-1 bg-[#0e1422] border-b border-white/[0.05] flex items-center justify-between gap-2 text-[10px] tabular-nums overflow-x-auto no-scrollbar shrink-0">
            {period === 'intraday' ? (
              <>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-slate-100">
                    现价{' '}
                    {latestIntraday
                      ? formatNum(latestIntraday.price, priceDecimals)
                      : '--'}
                  </span>
                  <span className="text-amber-400">
                    均价{' '}
                    {latestIntraday
                      ? formatNum(latestIntraday.avg, priceDecimals)
                      : '--'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-amber-400">
                    DIF{' '}
                    {lastDif != null ? formatNum(lastDif, macdDecimals) : '--'}
                  </span>
                  <span className="text-sky-400">
                    DEA{' '}
                    {lastDea != null ? formatNum(lastDea, macdDecimals) : '--'}
                  </span>
                  <span
                    className={
                      (lastMacd ?? 0) >= 0 ? 'text-red-400' : 'text-emerald-400'
                    }
                  >
                    M{' '}
                    {lastMacd != null
                      ? formatNum(lastMacd, macdDecimals)
                      : '--'}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-amber-400">
                    MA5{' '}
                    {lastMa5 != null
                      ? formatNum(lastMa5, indicators.priceDecimals)
                      : '--'}
                  </span>
                  <span className="text-sky-400">
                    MA10{' '}
                    {lastMa10 != null
                      ? formatNum(lastMa10, indicators.priceDecimals)
                      : '--'}
                  </span>
                  <span className="text-purple-400">
                    MA20{' '}
                    {lastMa20 != null
                      ? formatNum(lastMa20, indicators.priceDecimals)
                      : '--'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-amber-400">
                    DIF{' '}
                    {lastDif != null
                      ? formatNum(lastDif, indicators.macdDecimals)
                      : '--'}
                  </span>
                  <span className="text-sky-400">
                    DEA{' '}
                    {lastDea != null
                      ? formatNum(lastDea, indicators.macdDecimals)
                      : '--'}
                  </span>
                  <span
                    className={
                      (lastMacd ?? 0) >= 0 ? 'text-red-400' : 'text-emerald-400'
                    }
                  >
                    M{' '}
                    {lastMacd != null
                      ? formatNum(lastMacd, indicators.macdDecimals)
                      : '--'}
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Chart Area */}
        <div className="flex-1 relative min-h-0 bg-[#0b0f19]">
          {hasChartData ? (
            <div
              ref={chartContainerRef}
              className="w-full h-full"
              data-testid="kline-echarts-container"
            />
          ) : fetchingRemote ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-red-400" />
              <span>
                正在拉取 {code} {period === 'intraday' ? '分时' : 'K线'}数据...
              </span>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center">
              <div className="w-11 h-11 rounded-2xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center mb-3">
                {remoteFailed ? (
                  <AlertCircle className="w-5 h-5 text-amber-400" />
                ) : (
                  <TrendingUp className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <div className="text-sm font-semibold text-slate-200">
                暂无 {displayName} ({code}){' '}
                {period === 'intraday' ? '分时' : 'K线'}数据
              </div>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                本地 klines.json 未收录该标的，且直连行情接口暂不可达。可切换周期或稍后重试。
              </p>
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-1.5 bg-[#111827] border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-500 safe-bottom shrink-0">
          <span>
            {period === 'intraday'
              ? '分时 · 均价(VWAP) · 成交量 · MACD(12,26,9)'
              : '双指缩放 / 左右拖拽 · 长按显示十字光标'}
          </span>
          <span className="tabular-nums">
            {period === 'intraday'
              ? intradayPoints.length > 0
                ? `${intradayPoints.length}/241分`
                : ''
              : activeBars.length > 0
              ? `${activeBars.length}根`
              : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
