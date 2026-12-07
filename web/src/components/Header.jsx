import React from 'react';
import { RefreshCw, Settings, Radar, AlertTriangle } from 'lucide-react';
import { formatUpdatedTime } from '../utils/format';

function getModeBadge(mode) {
  const m = String(mode || '').trim();
  if (m.includes('盘中') || m.toLowerCase() === 'live' || m.toLowerCase() === 'intraday') {
    return {
      text: '盘中',
      cls: 'bg-red-500/20 text-red-400 border-red-500/40',
      pulse: true,
    };
  }
  if (m.includes('盘后') || m.toLowerCase() === 'post' || m.toLowerCase() === 'after') {
    return {
      text: '盘后',
      cls: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
      pulse: false,
    };
  }
  if (m.includes('演示') || m.toLowerCase() === 'demo' || m.toLowerCase() === 'mock') {
    return {
      text: '演示',
      cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
      pulse: false,
    };
  }
  return {
    text: m || '就绪',
    cls: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
    pulse: false,
  };
}

export function Header({
  meta,
  tradeDateFallback,
  isLiveOverlay,
  liveUpdatedAt,
  liveTradeDate,
  refreshNotice,
  refreshing,
  onRefresh,
  onOpenSettings,
}) {
  const modeInfo = getModeBadge(meta?.mode);
  const tradeDate =
    (isLiveOverlay && liveTradeDate) ||
    meta?.trade_date ||
    tradeDateFallback ||
    '--';
  const updatedTime =
    (isLiveOverlay && liveUpdatedAt) || formatUpdatedTime(meta?.updated_at);
  const rawWarnings = Array.isArray(meta?.warnings) ? meta.warnings : [];
  // Hide stale GitHub Actions Eastmoney rate-limit warnings when live browser data succeeded
  const warnings = isLiveOverlay
    ? rawWarnings.filter(
        (w) => !String(w).includes('东方财富') && !String(w).includes('限流')
      )
    : rawWarnings;

  return (
    <header className="sticky top-0 z-30 bg-[#0b0f19]/92 backdrop-blur-md border-b border-white/[0.07] safe-top">
      <div className="max-w-lg mx-auto px-3.5 py-2.5 flex items-center justify-between gap-2">
        {/* Left: Brand + Trade Date + Mode */}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <div className="w-6 h-6 rounded-lg bg-red-500/15 border border-red-500/35 flex items-center justify-center shrink-0">
              <Radar className="w-3.5 h-3.5 text-red-500" />
            </div>
            <h1 className="text-[15px] font-bold tracking-tight text-slate-100 truncate">
              龙头雷达
            </h1>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 border border-red-500/25 shrink-0">
              战法4.0
            </span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap mt-1">
            <span className="text-[11px] text-slate-400 tabular-nums font-medium">
              {tradeDate}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border leading-none ${modeInfo.cls}`}
            >
              {modeInfo.pulse && (
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              )}
              {modeInfo.text}
            </span>
            {isLiveOverlay && liveUpdatedAt && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border leading-none bg-emerald-500/15 text-emerald-300 border-emerald-500/35 tabular-nums">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                实时直连 {liveUpdatedAt}
              </span>
            )}
          </div>
        </div>

        {/* Right: Updated Time + Refresh + Settings */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right mr-0.5">
            <div className="text-[10px] text-slate-500 leading-none">更新</div>
            <div className="text-[11px] text-slate-300 tabular-nums font-medium mt-0.5">
              {updatedTime}
            </div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="h-8 px-2.5 rounded-lg bg-[#151d2f] hover:bg-[#1c263d] active:scale-95 border border-white/[0.08] text-slate-200 text-xs font-medium flex items-center gap-1 transition-all disabled:opacity-60"
            aria-label="刷新数据"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-red-400 ${
                refreshing ? 'animate-spin' : ''
              }`}
            />
            <span>刷新</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-8 h-8 rounded-lg bg-[#151d2f] hover:bg-[#1c263d] active:scale-95 border border-white/[0.08] text-slate-400 hover:text-slate-200 flex items-center justify-center transition-all"
            aria-label="设置"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Brief refresh confirmation toast */}
      {refreshNotice && (
        <div className="max-w-lg mx-auto px-3.5 pb-2">
          <div className="flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 tabular-nums">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{refreshNotice}</span>
          </div>
        </div>
      )}

      {/* Optional compact warning strip */}
      {warnings.length > 0 && (
        <div className="max-w-lg mx-auto px-3.5 pb-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300/90">
            <AlertTriangle className="w-3 h-3 shrink-0 text-amber-400" />
            <span className="truncate">{warnings[0]}</span>
          </div>
        </div>
      )}
    </header>
  );
}
