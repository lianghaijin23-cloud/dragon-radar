import React, { useEffect, useState, useMemo } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Star,
  Loader2,
  Eye,
  EyeOff,
  Inbox,
} from 'lucide-react';
import {
  fetchLiveSectorStocks,
  getCachedSectorStocks,
} from '../utils/liveQuotes';
import {
  formatNum,
  formatPct,
  formatYi,
  getChgTextClass,
  getAnchorType,
  isStockNonTradable,
} from '../utils/format';
import {
  resolveStockAttributes,
  RoleBadges,
  ConceptPills,
} from './StockBadges';

const SORT_MODES = [
  { id: 'desc', label: '涨幅榜' },
  { id: 'asc', label: '跌幅榜' },
  { id: 'amount', label: '成交额' },
];

export function SectorModal({
  sector,
  stockProfiles,
  isWatchlisted,
  onToggleWatchlist,
  onOpenKline,
  onClose,
}) {
  const [sortMode, setSortMode] = useState('desc');
  const [include20cm, setInclude20cm] = useState(true);
  const [stocks, setStocks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const bkCode = String(sector?.code || '').trim();

  // Reset sortMode when a different sector opens
  useEffect(() => {
    if (sector) {
      setSortMode(sector.initialSort === 'asc' ? 'asc' : 'desc');
    }
  }, [sector]);

  // Load sector constituents (synchronous cache first, then live JSONP)
  useEffect(() => {
    if (!sector || !bkCode) return undefined;
    let cancelled = false;

    const cached = getCachedSectorStocks(bkCode, sortMode);
    if (cached?.data) {
      setStocks(cached.data);
      if (cached.isFresh) {
        setLoading(false);
        return undefined;
      }
    } else {
      setStocks([]);
      setLoading(true);
    }

    fetchLiveSectorStocks(bkCode, sortMode, { force: false })
      .then((list) => {
        if (!cancelled && Array.isArray(list)) {
          setStocks(list);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sector, bkCode, sortMode]);

  const handleManualRefresh = async () => {
    if (!bkCode || refreshing) return;
    setRefreshing(true);
    try {
      const list = await fetchLiveSectorStocks(bkCode, sortMode, {
        force: true,
      });
      if (Array.isArray(list)) setStocks(list);
    } finally {
      setRefreshing(false);
    }
  };

  const filteredStocks = useMemo(() => {
    return stocks
      .filter((st) => include20cm || !isStockNonTradable(st))
      .map((st) => ({
        ...st,
        _attrs: resolveStockAttributes(st, stockProfiles),
      }));
  }, [stocks, include20cm, stockProfiles]);

  if (!sector) return null;

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg h-[90vh] sm:h-[680px] rounded-t-2xl sm:rounded-2xl bg-[#0b0f19] border-t sm:border border-white/10 flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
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
                  {sector.name}
                </h2>
                {bkCode && (
                  <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                    {bkCode}
                  </span>
                )}
                <span
                  className={`text-xs font-bold tabular-nums shrink-0 ${getChgTextClass(
                    sector.pct_chg
                  )}`}
                >
                  {formatPct(sector.pct_chg)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 active:scale-95 text-slate-300 flex items-center justify-center shrink-0 transition-all disabled:opacity-60"
            aria-label="刷新板块个股"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-red-400 ${
                refreshing ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>

        {/* Toolbar: 3-Way Sort + 含20cm锚点 */}
        <div className="px-3.5 py-2 bg-[#0e1422] border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#0b0f19] border border-white/[0.06]">
            {SORT_MODES.map((m) => {
              const active = sortMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSortMode(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                    active
                      ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setInclude20cm((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold shrink-0 transition-all active:scale-95 ${
              include20cm
                ? 'bg-violet-500/20 text-violet-300 border-violet-400/40'
                : 'bg-slate-800/80 text-slate-400 border-slate-700/70'
            }`}
          >
            {include20cm ? (
              <Eye className="w-3 h-3 text-violet-300" />
            ) : (
              <EyeOff className="w-3 h-3 text-slate-400" />
            )}
            <span>{include20cm ? '含20cm锚点' : '仅可买主板'}</span>
          </button>
        </div>

        {/* Stock List */}
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
          {loading && filteredStocks.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-red-400" />
              <span>正在加载 {sector.name} 成分股...</span>
            </div>
          ) : !bkCode ? (
            <div className="h-48 flex flex-col items-center justify-center px-6 text-center text-xs text-slate-400">
              <Inbox className="w-6 h-6 text-slate-500 mb-2" />
              <span>当前板块缺少东方财富代码，请点击顶部「刷新」直连最新板块数据。</span>
            </div>
          ) : filteredStocks.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center px-6 text-center text-xs text-slate-400">
              <Inbox className="w-6 h-6 text-slate-500 mb-2" />
              <span>暂无符合条件的板块个股</span>
            </div>
          ) : (
            filteredStocks.map((st) => {
              const anchor = getAnchorType(st.code);
              const starred = isWatchlisted?.(st.code);
              const metaParts = [];
              if (st.turnover_yi != null) {
                metaParts.push(`额 ${formatYi(st.turnover_yi, false, 1)}`);
              }
              if (st.turnover_rate != null) {
                metaParts.push(`换手 ${st.turnover_rate.toFixed(1)}%`);
              }

              return (
                <div
                  key={st.code}
                  onClick={() =>
                    onOpenKline?.({
                      code: st.code,
                      name: st.name,
                      close: st.close,
                      pct_chg: st.pct_chg,
                      turnover_yi: st.turnover_yi,
                      source: sector.name,
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenKline?.({
                        code: st.code,
                        name: st.name,
                        close: st.close,
                        pct_chg: st.pct_chg,
                        turnover_yi: st.turnover_yi,
                        source: sector.name,
                      });
                    }
                  }}
                  className="px-3.5 py-2.5 hover:bg-white/[0.02] active:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  {/* Line 1 */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-[13px] font-bold text-slate-100 truncate">
                        {st.name}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {st.code}
                      </span>
                      {anchor.isAnchor && (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold leading-none shrink-0 ${anchor.badgeCls}`}
                        >
                          {anchor.label}
                        </span>
                      )}
                      <RoleBadges roles={st._attrs.roles} max={1} />
                    </div>

                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <div className="text-right">
                        <div className="text-xs font-semibold text-slate-200 leading-none">
                          {formatNum(st.close, 2)}
                        </div>
                        <div
                          className={`text-xs font-bold mt-0.5 leading-none ${getChgTextClass(
                            st.pct_chg
                          )}`}
                        >
                          {formatPct(st.pct_chg)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist?.({
                            code: st.code,
                            name: st.name,
                            source: sector.name,
                          });
                        }}
                        className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                          starred
                            ? 'text-amber-400'
                            : 'text-slate-500 hover:text-amber-300'
                        }`}
                        aria-label={starred ? '取消自选' : '加入自选'}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            starred ? 'fill-amber-400' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Line 2 */}
                  <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[10px] text-slate-400">
                    {metaParts.length > 0 && (
                      <span className="tabular-nums">
                        {metaParts.join(' · ')}
                      </span>
                    )}
                    <ConceptPills concepts={st._attrs.concepts} max={2} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-1.5 bg-[#111827] border-t border-white/[0.06] flex items-center justify-between text-[10px] text-slate-500 safe-bottom shrink-0">
          <span>点击个股直接查看分时 / K线 / MACD</span>
          <span className="tabular-nums">共 {filteredStocks.length} 只</span>
        </div>
      </div>
    </div>
  );
}
