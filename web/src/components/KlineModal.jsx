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
} from 'lucide-react';
import {
  computeChartIndicators,
  aggregateBars,
} from '../utils/indicators';
import {
  toNumber,
  formatNum,
  formatPct,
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

function buildEastmoneySecid(code) {
  const c = String(code || '').trim();
  if (c.startsWith('6') || c.startsWith('5')) {
    return `1.${c}`;
  }
  return `0.${c}`;
}

function buildTencentSymbol(code) {
  const c = String(code || '').trim();
  if (c.startsWith('6') || c.startsWith('5')) return `sh${c}`;
  return `sz${c}`;
}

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

async function fetchEastmoneyIntraday(code, signal) {
  const secid = buildEastmoneySecid(code);
  const url =
    `https://push2his.eastmoney.com/api/qt/stock/trends2/get` +
    `?secid=${encodeURIComponent(secid)}` +
    `&fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13` +
    `&fields2=f51,f52,f53,f54,f55,f56,f57,f58`;

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const trends = json?.data?.trends;
  if (!Array.isArray(trends) || trends.length === 0) return null;

  const points = trends
    .map((line) => {
      const parts = String(line).split(',');
      if (parts.length < 8) return null;
      const tStr = parts[0].includes(' ') ? parts[0].split(' ')[1] : parts[0];
      const price = Number(parts[2]);
      const volume = Number(parts[5]);
      const avg = Number(parts[7]);
      if (!Number.isFinite(price)) return null;
      return {
        time: tStr.slice(0, 5),
        price,
        avg: Number.isFinite(avg) && avg > 0 ? avg : price,
        volume: Number.isFinite(volume) ? volume : 0,
      };
    })
    .filter(Boolean);

  return {
    name: json?.data?.name || code,
    pre_close: Number(json?.data?.preClose) || null,
    intraday: points,
  };
}

async function fetchTencentIntraday(code, signal) {
  const sym = buildTencentSymbol(code);
  const url = `https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=${encodeURIComponent(
    sym
  )}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const node = json?.data?.[sym];
  const rawLines = node?.data?.data;
  if (!Array.isArray(rawLines) || rawLines.length === 0) return null;

  const qt = node?.qt?.[sym];
  const preClose = Array.isArray(qt) ? Number(qt[4]) : null;
  const name = Array.isArray(qt) ? qt[1] : code;

  let prevCumVol = 0;
  let cumTurnover = 0;
  const points = rawLines
    .map((line) => {
      const parts = String(line).trim().split(/\s+/);
      if (parts.length < 3) return null;
      const rawTime = parts[0];
      const time =
        rawTime.length === 4
          ? `${rawTime.slice(0, 2)}:${rawTime.slice(2, 4)}`
          : rawTime;
      const price = Number(parts[1]);
      const cumVol = Number(parts[2]);
      const vol = Math.max(0, cumVol - prevCumVol);
      prevCumVol = cumVol;
      cumTurnover += price * vol;
      const avg = cumVol > 0 ? cumTurnover / cumVol : price;
      if (!Number.isFinite(price)) return null;
      return { time, price, avg, volume: vol };
    })
    .filter(Boolean);

  return {
    name: name || code,
    pre_close: Number.isFinite(preClose) && preClose > 0 ? preClose : null,
    intraday: points,
  };
}

async function fetchEastmoneyKline(code, signal) {
  const secid = buildEastmoneySecid(code);
  const url =
    `https://push2his.eastmoney.com/api/qt/stock/kline/get` +
    `?secid=${encodeURIComponent(secid)}` +
    `&fields1=f1,f2,f3,f4,f5,f6` +
    `&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61` +
    `&klt=101&fqt=1&lmt=120&end=20500101`;

  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const rawLines = json?.data?.klines;
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    return null;
  }

  const bars = rawLines
    .map((line) => {
      const parts = String(line).split(',');
      if (parts.length < 9) return null;
      return {
        date: parts[0],
        open: Number(parts[1]),
        close: Number(parts[2]),
        high: Number(parts[3]),
        low: Number(parts[4]),
        volume: Number(parts[5]),
        pct_chg: Number(parts[8]),
      };
    })
    .filter((b) => b && Number.isFinite(b.close));

  return {
    code,
    name: json?.data?.name || code,
    bars,
  };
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
  const [remoteKline, setRemoteKline] = useState(null);
  const [remoteIntraday, setRemoteIntraday] = useState(null);
  const [fetchingRemote, setFetchingRemote] = useState(false);
  const [remoteFailed, setRemoteFailed] = useState(false);

  const code = String(stock?.code || '').trim();
  const localEntry = code ? klinesData?.stocks?.[code] || null : null;

  // Reset to 分时 whenever a different stock is opened
  useEffect(() => {
    if (stock && code) {
      setPeriod('intraday');
      setRemoteKline(null);
      setRemoteIntraday(null);
      setRemoteFailed(false);
    }
  }, [stock, code]);

  const localBars = useMemo(
    () => (Array.isArray(localEntry?.bars) ? localEntry.bars : []),
    [localEntry]
  );

  const localIntraday = useMemo(
    () => normalizeIntradayPoints(localEntry?.intraday),
    [localEntry]
  );

  // Remote fallback fetch when local data for active period is missing
  useEffect(() => {
    if (!stock || !code) return undefined;

    if (period === 'intraday') {
      if (localIntraday.length > 0 || (remoteIntraday?.intraday?.length ?? 0) > 0) {
        setFetchingRemote(false);
        return undefined;
      }
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      setFetchingRemote(true);
      setRemoteFailed(false);

      fetchEastmoneyIntraday(code, controller.signal)
        .catch(() => fetchTencentIntraday(code, controller.signal))
        .then((res) => {
          if (res && res.intraday.length > 0) {
            setRemoteIntraday(res);
          } else {
            setRemoteFailed(true);
          }
        })
        .catch(() => setRemoteFailed(true))
        .finally(() => {
          window.clearTimeout(timer);
          setFetchingRemote(false);
        });

      return () => {
        window.clearTimeout(timer);
        controller.abort();
      };
    }

    // K-line periods (day/week/month)
    if (localBars.length > 0 || (remoteKline?.bars?.length ?? 0) > 0) {
      setFetchingRemote(false);
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    setFetchingRemote(true);
    setRemoteFailed(false);

    fetchEastmoneyKline(code, controller.signal)
      .then((res) => {
        if (res && res.bars.length > 0) {
          setRemoteKline(res);
        } else {
          setRemoteFailed(true);
        }
      })
      .catch(() => setRemoteFailed(true))
      .finally(() => {
        window.clearTimeout(timer);
        setFetchingRemote(false);
      });

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [stock, code, period, localIntraday, remoteIntraday, localBars, remoteKline]);

  const dailyBars = useMemo(
    () => (localBars.length > 0 ? localBars : remoteKline?.bars || []),
    [localBars, remoteKline]
  );

  const activeBars = useMemo(() => {
    if (period === 'week') return aggregateBars(dailyBars, 'week');
    if (period === 'month') return aggregateBars(dailyBars, 'month');
    return dailyBars;
  }, [dailyBars, period]);

  const intradayPoints = useMemo(
    () =>
      localIntraday.length > 0
        ? localIntraday
        : remoteIntraday?.intraday || [],
    [localIntraday, remoteIntraday]
  );

  const preClose = useMemo(() => {
    const direct = toNumber(localEntry?.pre_close ?? remoteIntraday?.pre_close);
    if (direct !== null && direct > 0) return direct;
    if (dailyBars.length >= 2) {
      const prev = toNumber(dailyBars[dailyBars.length - 2]?.close);
      if (prev !== null && prev > 0) return prev;
    }
    if (intradayPoints.length > 0) return intradayPoints[0].price;
    return null;
  }, [localEntry, remoteIntraday, dailyBars, intradayPoints]);

  const indicators = useMemo(
    () => computeChartIndicators(activeBars),
    [activeBars]
  );

  const latestBar = dailyBars.length > 0 ? dailyBars[dailyBars.length - 1] : null;
  const latestIntraday =
    intradayPoints.length > 0
      ? intradayPoints[intradayPoints.length - 1]
      : null;

  const displayName =
    stock?.name || localEntry?.name || remoteIntraday?.name || remoteKline?.name || code;
  const displayBoard = stock?.board_type || localEntry?.board_type || '';
  const displayClose =
    stock?.close ?? stock?.price ?? latestIntraday?.price ?? latestBar?.close;
  const displayPct =
    stock?.pct_chg ??
    (latestIntraday && preClose
      ? ((latestIntraday.price - preClose) / preClose) * 100
      : latestBar?.pct_chg);
  const priceDecimals =
    displayClose != null && Number(displayClose) > 0 && Number(displayClose) < 10
      ? 3
      : indicators.priceDecimals;

  const starred = code ? isWatchlisted?.(code) : false;

  const lastIdx = activeBars.length - 1;
  const lastMa5 = lastIdx >= 0 ? indicators.ma5[lastIdx] : null;
  const lastMa10 = lastIdx >= 0 ? indicators.ma10[lastIdx] : null;
  const lastMa20 = lastIdx >= 0 ? indicators.ma20[lastIdx] : null;
  const lastDif = lastIdx >= 0 ? indicators.dif[lastIdx] : null;
  const lastDea = lastIdx >= 0 ? indicators.dea[lastIdx] : null;
  const lastMacd = lastIdx >= 0 ? indicators.macd[lastIdx] : null;

  const hasChartData =
    period === 'intraday' ? intradayPoints.length > 0 : activeBars.length > 0;

  // Render ECharts for either 分时 or 日K/周K/月K
  useEffect(() => {
    if (!stock || !chartContainerRef.current || !hasChartData) return undefined;

    const el = chartContainerRef.current;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartInstanceRef.current = chart;

    if (period === 'intraday') {
      const times = intradayPoints.map((p) => p.time);
      const prices = intradayPoints.map((p) => p.price);
      const avgs = intradayPoints.map((p) => p.avg);
      const baseClose = preClose || prices[0] || 1;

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

      const volBars = intradayPoints.map((p, i) => {
        const prevP = i > 0 ? intradayPoints[i - 1].price : baseClose;
        return {
          value: p.volume,
          itemStyle: {
            color:
              p.price >= prevP
                ? 'rgba(239, 68, 68, 0.72)'
                : 'rgba(16, 185, 129, 0.72)',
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
            const idx = params[0].dataIndex;
            const pt = intradayPoints[idx];
            if (!pt) return '';
            const pct = ((pt.price - baseClose) / baseClose) * 100;
            const pctColor =
              pct > 0 ? UP_COLOR : pct < 0 ? DOWN_COLOR : '#94a3b8';
            return [
              `<div style="font-weight:700;margin-bottom:4px;color:#f8fafc">${pt.time}</div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>现价</span><b style="color:${pctColor};font-variant-numeric:tabular-nums">${formatNum(pt.price, priceDecimals)}</b></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>涨跌幅</span><span style="color:${pctColor};font-weight:700;font-variant-numeric:tabular-nums">${formatPct(pct)}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>均价</span><span style="color:#f59e0b;font-variant-numeric:tabular-nums">${formatNum(pt.avg, priceDecimals)}</span></div>`,
              `<div style="display:flex;justify-content:space-between;gap:14px"><span>成交量</span><span style="font-variant-numeric:tabular-nums">${formatVolShort(pt.volume)}</span></div>`,
            ].join('');
          },
        },
        grid: [
          { left: 48, right: 48, top: '5%', height: '62%' },
          { left: 48, right: 48, top: '72%', height: '21%' },
        ],
        xAxis: [
          {
            type: 'category',
            gridIndex: 0,
            data: times,
            boundaryGap: false,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: { show: false },
            splitLine: { show: false },
          },
          {
            type: 'category',
            gridIndex: 1,
            data: times,
            boundaryGap: true,
            axisLine: { lineStyle: { color: '#1f2937' } },
            axisTick: { show: false },
            axisLabel: {
              color: '#64748b',
              fontSize: 10,
              interval: Math.max(1, Math.floor(times.length / 4) - 1),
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
              fontSize: 10,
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
              fontSize: 10,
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
        ],
        series: [
          {
            name: '分时',
            type: 'line',
            xAxisIndex: 0,
            yAxisIndex: 0,
            data: prices,
            showSymbol: false,
            lineStyle: { width: 1.6, color: '#f8fafc' },
            areaStyle: {
              color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                { offset: 0, color: 'rgba(248, 250, 252, 0.16)' },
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
            lineStyle: { width: 1.25, color: '#f59e0b' },
          },
          {
            name: '成交量',
            type: 'bar',
            xAxisIndex: 1,
            yAxisIndex: 2,
            data: volBars,
            barMaxWidth: 4,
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
  }, [stock, period, hasChartData, intradayPoints, preClose, activeBars, indicators, priceDecimals]);

  if (!stock) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg h-[90vh] sm:h-[660px] rounded-t-2xl sm:rounded-2xl bg-[#0b0f19] border-t sm:border border-white/10 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-3 py-3 bg-[#111827] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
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
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-[15px] font-bold text-slate-100 truncate">
                  {displayName}
                </h2>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {code}
                </span>
                {displayBoard && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70">
                    {displayBoard}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                <span
                  className={`text-sm font-bold ${getChgTextClass(displayPct)}`}
                >
                  {displayClose != null
                    ? formatNum(displayClose, priceDecimals)
                    : '--'}
                </span>
                <span
                  className={`text-xs font-semibold ${getChgTextClass(
                    displayPct
                  )}`}
                >
                  {formatPct(displayPct)}
                </span>
                {preClose != null && period === 'intraday' && (
                  <span className="text-[10px] text-slate-500">
                    昨收 {formatNum(preClose, priceDecimals)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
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

        {/* 4-Segment Period Bar: 分时 (default) | 日K | 周K | 月K */}
        <div className="px-3.5 py-2 bg-[#111827]/80 border-b border-white/[0.06] shrink-0">
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-xl bg-[#0b0f19] border border-white/[0.06]">
            {PERIODS.map((p) => {
              const active = period === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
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
          <div className="px-3.5 py-1.5 bg-[#0e1422] border-b border-white/[0.05] flex items-center justify-between gap-2 text-[10px] tabular-nums overflow-x-auto no-scrollbar shrink-0">
            {period === 'intraday' ? (
              <>
                <div className="flex items-center gap-3 shrink-0">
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
                <div className="text-slate-400 shrink-0">
                  昨收 {preClose != null ? formatNum(preClose, priceDecimals) : '--'}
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
                本地 klines.json 未收录该标的，且浏览器直连行情接口不可达。可切换周期或稍后重试。
              </p>
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2 bg-[#111827] border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-500 safe-bottom shrink-0">
          <span>
            {period === 'intraday'
              ? '白线现价 · 黄线均价(VWAP) · 虚线昨收 · 长按查看分时明细'
              : '双指缩放 / 左右拖拽查看历史K线 · 长按显示十字光标'}
          </span>
          <span className="tabular-nums">
            {period === 'intraday'
              ? intradayPoints.length > 0
                ? `${intradayPoints.length}点`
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
