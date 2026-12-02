import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as echarts from 'echarts/core';
import { CandlestickChart, BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  AxisPointerComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { X, Star, Loader2, TrendingUp, AlertCircle } from 'lucide-react';
import { computeChartIndicators } from '../utils/indicators';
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
  CanvasRenderer,
]);

const UP_COLOR = '#ef4444';
const DOWN_COLOR = '#10b981';

function buildEastmoneySecid(code) {
  const c = String(code || '').trim();
  if (c.startsWith('6') || c.startsWith('5')) {
    return `1.${c}`;
  }
  return `0.${c}`;
}

async function fetchEastmoneyKline(code, signal) {
  const secid = buildEastmoneySecid(code);
  const url =
    `https://push2his.eastmoney.com/api/qt/stock/kline/get` +
    `?secid=${encodeURIComponent(secid)}` +
    `&fields1=f1,f2,f3,f4,f5,f6` +
    `&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61` +
    `&klt=101&fqt=1&lmt=60&end=20500101`;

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

  const [remoteStock, setRemoteStock] = useState(null);
  const [fetchingRemote, setFetchingRemote] = useState(false);
  const [remoteFailed, setRemoteFailed] = useState(false);

  const code = String(stock?.code || '').trim();
  const localEntry = code ? klinesData?.stocks?.[code] || null : null;

  useEffect(() => {
    if (!stock || !code) return undefined;
    setRemoteStock(null);
    setRemoteFailed(false);

    if (localEntry && Array.isArray(localEntry.bars) && localEntry.bars.length > 0) {
      setFetchingRemote(false);
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    setFetchingRemote(true);

    fetchEastmoneyKline(code, controller.signal)
      .then((res) => {
        if (res && res.bars.length > 0) {
          setRemoteStock(res);
        } else {
          setRemoteFailed(true);
        }
      })
      .catch(() => {
        setRemoteFailed(true);
      })
      .finally(() => {
        window.clearTimeout(timer);
        setFetchingRemote(false);
      });

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [stock, code, localEntry]);

  const resolvedEntry =
    localEntry && Array.isArray(localEntry.bars) && localEntry.bars.length > 0
      ? localEntry
      : remoteStock;

  const bars = useMemo(
    () => (Array.isArray(resolvedEntry?.bars) ? resolvedEntry.bars : []),
    [resolvedEntry]
  );

  const indicators = useMemo(() => computeChartIndicators(bars), [bars]);

  const latestBar = bars.length > 0 ? bars[bars.length - 1] : null;
  const displayName = stock?.name || resolvedEntry?.name || code;
  const displayBoard = stock?.board_type || resolvedEntry?.board_type || '';
  const displayClose = stock?.close ?? stock?.price ?? latestBar?.close;
  const displayPct = stock?.pct_chg ?? latestBar?.pct_chg;
  const starred = code ? isWatchlisted?.(code) : false;

  const lastIdx = bars.length - 1;
  const lastMa5 = lastIdx >= 0 ? indicators.ma5[lastIdx] : null;
  const lastMa10 = lastIdx >= 0 ? indicators.ma10[lastIdx] : null;
  const lastMa20 = lastIdx >= 0 ? indicators.ma20[lastIdx] : null;
  const lastDif = lastIdx >= 0 ? indicators.dif[lastIdx] : null;
  const lastDea = lastIdx >= 0 ? indicators.dea[lastIdx] : null;
  const lastMacd = lastIdx >= 0 ? indicators.macd[lastIdx] : null;

  useEffect(() => {
    if (!stock || !chartContainerRef.current || bars.length === 0) return undefined;

    const el = chartContainerRef.current;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartInstanceRef.current = chart;

    const dates = bars.map((b) => String(b.date || ''));
    const ohlc = bars.map((b) => [
      Number(b.open),
      Number(b.close),
      Number(b.low),
      Number(b.high),
    ]);
    const volumes = bars.map((b) => ({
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

    const startPct = bars.length > 35 ? Math.max(0, Math.round((1 - 35 / bars.length) * 100)) : 0;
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
          const b = bars[idx];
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
            formatter: (v) => (v.length >= 10 ? v.slice(5) : v),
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
          minValueSpan: 10,
        },
      ],
      series: [
        {
          name: '日K',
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

    const handleResize = () => {
      chart.resize();
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.dispose();
      chartInstanceRef.current = null;
    };
  }, [stock, bars, indicators]);

  if (!stock) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg h-[88vh] sm:h-[640px] rounded-t-2xl sm:rounded-2xl bg-[#0b0f19] border-t sm:border border-white/10 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-4 py-3 bg-[#111827] border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-base font-bold text-slate-100 truncate">
                {displayName}
              </h2>
              <span className="text-xs text-slate-400 tabular-nums">
                {code}
              </span>
              {displayBoard && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70">
                  {displayBoard}
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-2.5 mt-0.5 tabular-nums">
              <span
                className={`text-sm font-bold ${getChgTextClass(displayPct)}`}
              >
                {displayClose != null
                  ? formatNum(displayClose, indicators.priceDecimals)
                  : '--'}
              </span>
              <span
                className={`text-xs font-semibold ${getChgTextClass(
                  displayPct
                )}`}
              >
                {formatPct(displayPct)}
              </span>
              <span className="text-[10px] text-slate-500">
                日K · VOL · MACD(12,26,9)
              </span>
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

        {/* Indicator Legend Strip */}
        {bars.length > 0 && (
          <div className="px-3.5 py-1.5 bg-[#0e1422] border-b border-white/[0.05] flex items-center justify-between gap-2 text-[10px] tabular-nums overflow-x-auto no-scrollbar shrink-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-amber-400">
                MA5 {lastMa5 != null ? formatNum(lastMa5, indicators.priceDecimals) : '--'}
              </span>
              <span className="text-sky-400">
                MA10 {lastMa10 != null ? formatNum(lastMa10, indicators.priceDecimals) : '--'}
              </span>
              <span className="text-purple-400">
                MA20 {lastMa20 != null ? formatNum(lastMa20, indicators.priceDecimals) : '--'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-amber-400">
                DIF {lastDif != null ? formatNum(lastDif, indicators.macdDecimals) : '--'}
              </span>
              <span className="text-sky-400">
                DEA {lastDea != null ? formatNum(lastDea, indicators.macdDecimals) : '--'}
              </span>
              <span
                className={
                  (lastMacd ?? 0) >= 0 ? 'text-red-400' : 'text-emerald-400'
                }
              >
                M {lastMacd != null ? formatNum(lastMacd, indicators.macdDecimals) : '--'}
              </span>
            </div>
          </div>
        )}

        {/* Chart Area */}
        <div className="flex-1 relative min-h-0 bg-[#0b0f19]">
          {bars.length > 0 ? (
            <div
              ref={chartContainerRef}
              className="w-full h-full"
              data-testid="kline-echarts-container"
            />
          ) : fetchingRemote ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-red-400" />
              <span>正在拉取 {code} 日K线数据...</span>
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
                暂无 {displayName} ({code}) K线数据
              </div>
              <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                本地 klines.json 未收录该标的，且浏览器直连行情接口不可达。可等待定时任务更新或稍后重试。
              </p>
            </div>
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2 bg-[#111827] border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-500 safe-bottom shrink-0">
          <span>双指缩放 / 左右拖拽查看历史K线 · 长按显示十字光标</span>
          <span className="tabular-nums">{bars.length > 0 ? `${bars.length}日` : ''}</span>
        </div>
      </div>
    </div>
  );
}
