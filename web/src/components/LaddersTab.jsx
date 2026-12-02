import React, { useState, useMemo } from 'react';
import {
  Flame,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  EyeOff,
  Eye,
  Skull,
  Radar,
  Star,
  CandlestickChart,
  Layers,
  LayoutGrid,
} from 'lucide-react';
import {
  toNumber,
  formatPct,
  formatYi,
  getChgTextClass,
  isStock688,
} from '../utils/format';
import { mapSectorToTheme } from '../utils/sectorThemes';
import { EmptyState } from './EmptyState';

function getAbnormalBadge(risk, pct10d) {
  const r = String(risk || '').toLowerCase();
  const pct = toNumber(pct10d);

  if (
    r === 'high' ||
    r === 'danger' ||
    r === 'red' ||
    r.includes('高') ||
    r.includes('触发') ||
    (pct !== null && pct >= 90)
  ) {
    return {
      cls: 'bg-red-500/20 text-red-300 border-red-500/45',
      text:
        pct !== null
          ? `10日异动预警 ${pct.toFixed(0)}%`
          : '10日异动高危',
    };
  }
  if (
    r === 'medium' ||
    r === 'warn' ||
    r === 'warning' ||
    r === 'amber' ||
    r.includes('中') ||
    r.includes('临近') ||
    (pct !== null && pct >= 70)
  ) {
    return {
      cls: 'bg-amber-500/20 text-amber-300 border-amber-500/45',
      text:
        pct !== null
          ? `10日异动预警 ${pct.toFixed(0)}%`
          : '10日异动预警',
    };
  }
  return null;
}

function LadderStockRow({
  st,
  boards,
  showBoardBadge,
  showSectorPill,
  isWatchlisted,
  onToggleWatchlist,
  onOpenKline,
}) {
  const abnormal = getAbnormalBadge(st.abnormal_risk, st.abnormal_10d_pct);
  const unTradable = isStock688(st);
  const openCount = toNumber(st.open_count);
  const starred = st.code ? isWatchlisted?.(st.code) : false;

  const openStock = () =>
    onOpenKline?.({
      code: st.code,
      name: st.name,
      board_type: st.board_type,
      pct_chg: st.pct_chg,
      source: `${boards}板梯队`,
    });

  return (
    <div
      onClick={openStock}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openStock();
        }
      }}
      className="p-3.5 hover:bg-white/[0.02] active:bg-white/[0.04] transition-colors cursor-pointer"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {showBoardBadge && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold tabular-nums ${
                  boards >= 4
                    ? 'bg-red-500 text-white'
                    : 'bg-red-500/15 text-red-400 border border-red-500/30'
                }`}
              >
                {boards}板
              </span>
            )}
            <span className="text-sm font-bold text-slate-100">{st.name}</span>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {st.code}
            </span>
            {st.board_type && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70">
                {st.board_type}
              </span>
            )}
            {unTradable && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                不可买
              </span>
            )}
            <span className="inline-flex items-center gap-0.5 text-[10px] text-red-400/80">
              <CandlestickChart className="w-3 h-3" />
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap mt-1.5 text-[11px] text-slate-400">
            {showSectorPill && st.sector && (
              <span className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-300/90 border border-red-500/20 font-medium">
                {st.sector}
              </span>
            )}
            {st.turnover_yi != null && (
              <span className="tabular-nums">
                额 {formatYi(st.turnover_yi, false, 1)}
              </span>
            )}
            {st.first_seal_time && (
              <span className="inline-flex items-center gap-0.5 tabular-nums">
                <Clock className="w-3 h-3 text-slate-500" />
                首封 {st.first_seal_time}
              </span>
            )}
            {openCount !== null && openCount > 0 && (
              <span className="text-amber-400 tabular-nums">
                开板{openCount}次
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`text-sm font-bold tabular-nums ${getChgTextClass(
              st.pct_chg
            )}`}
          >
            {formatPct(st.pct_chg)}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchlist?.({
                code: st.code,
                name: st.name,
                board_type: st.board_type,
                source: `${boards}板梯队`,
              });
            }}
            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
              starred
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                : 'bg-slate-800/70 border-white/[0.06] text-slate-400 hover:text-amber-300'
            }`}
            aria-label={starred ? '取消自选' : '加入自选'}
          >
            <Star
              className={`w-3.5 h-3.5 ${starred ? 'fill-amber-400' : ''}`}
            />
          </button>
        </div>
      </div>

      {(abnormal || st.risk_note) && (
        <div className="mt-2.5 flex flex-col gap-1.5">
          {abnormal && (
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold tabular-nums ${abnormal.cls}`}
              >
                <AlertTriangle className="w-3 h-3" />
                {abnormal.text}
              </span>
            </div>
          )}
          {st.risk_note && (
            <div className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5 leading-relaxed">
              {st.risk_note}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function LaddersTab({
  ladders,
  onRetry,
  isWatchlisted,
  onToggleWatchlist,
  onOpenKline,
}) {
  // Default: 按主线板块 + 隐藏688仅看可买
  const [groupMode, setGroupMode] = useState('sector');
  const [hide688, setHide688] = useState(true);
  const [themeExpanded, setThemeExpanded] = useState({});
  const [showRadar688, setShowRadar688] = useState(false);
  const [showLimitDown, setShowLimitDown] = useState(false);

  const rawGroups = useMemo(() => {
    if (!ladders || !Array.isArray(ladders.ladders)) return [];
    return [...ladders.ladders].sort(
      (a, b) => (toNumber(b.boards) ?? 0) - (toNumber(a.boards) ?? 0)
    );
  }, [ladders]);

  const { filteredGroups, sectorGroups, hiddenCount } = useMemo(() => {
    let hidden = 0;
    const flatStocks = [];

    const heightGroups = rawGroups
      .map((grp) => {
        const boards = toNumber(grp.boards) ?? 0;
        const stocks = Array.isArray(grp.stocks) ? grp.stocks : [];
        const kept = stocks.filter((st) => {
          if (hide688 && isStock688(st)) {
            hidden += 1;
            return false;
          }
          flatStocks.push({ ...st, _boards: boards });
          return true;
        });
        return { ...grp, boards, stocks: kept };
      })
      .filter((grp) => grp.stocks.length > 0);

    // Group by broad main theme for 按主线板块
    const byTheme = new Map();
    flatStocks.forEach((st) => {
      const theme = mapSectorToTheme(st.sector);
      if (!byTheme.has(theme.id)) {
        byTheme.set(theme.id, { id: theme.id, themeName: theme.name, stocks: [] });
      }
      byTheme.get(theme.id).stocks.push(st);
    });

    const sectors = Array.from(byTheme.values())
      .map(({ id, themeName, stocks }) => {
        const sorted = [...stocks].sort((a, b) => {
          if (b._boards !== a._boards) return b._boards - a._boards;
          return (toNumber(b.turnover_yi) ?? 0) - (toNumber(a.turnover_yi) ?? 0);
        });
        const maxBoards = sorted.length > 0 ? sorted[0]._boards : 0;
        return {
          id,
          sector: themeName,
          maxBoards,
          count: sorted.length,
          stocks: sorted,
        };
      })
      .sort((a, b) => {
        // Keep 其他独立题材 at the bottom unless it's the only group
        if (a.id === 'other' && b.id !== 'other') return 1;
        if (b.id === 'other' && a.id !== 'other') return -1;
        if (b.count !== a.count) return b.count - a.count;
        if (b.maxBoards !== a.maxBoards) return b.maxBoards - a.maxBoards;
        return a.sector.localeCompare(b.sector, 'zh-CN');
      });

    return {
      filteredGroups: heightGroups,
      sectorGroups: sectors,
      hiddenCount: hidden,
    };
  }, [rawGroups, hide688]);

  const isThemeOpen = (themeId, idx) => {
    if (themeId in themeExpanded) return themeExpanded[themeId];
    return idx < 2; // Top 2 strongest themes expanded by default
  };

  const allThemesExpanded =
    sectorGroups.length > 0 &&
    sectorGroups.every((g, idx) => isThemeOpen(g.id, idx));

  const toggleAllThemes = () => {
    const nextVal = !allThemesExpanded;
    const nextMap = {};
    sectorGroups.forEach((g) => {
      nextMap[g.id] = nextVal;
    });
    setThemeExpanded(nextMap);
  };

  const toggleSingleTheme = (themeId, idx) => {
    const current = isThemeOpen(themeId, idx);
    setThemeExpanded((prev) => ({ ...prev, [themeId]: !current }));
  };

  if (!ladders) {
    return (
      <EmptyState
        title="连板梯队暂未就绪"
        subtitle="未能读取到 ladders.json，请点击刷新或稍后再试。"
        onRetry={onRetry}
      />
    );
  }

  const radar688 = Array.isArray(ladders.radar_688) ? ladders.radar_688 : [];
  const limitDownList = Array.isArray(ladders.limit_down_list)
    ? ladders.limit_down_list
    : [];

  return (
    <div className="space-y-3">
      {/* Top Control Bar: Max Boards + Hide 688 Toggle */}
      <div className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-red-500" />
            </div>
            <div>
              <div className="text-[10px] text-slate-400">当前最高空间</div>
              <div className="text-base font-extrabold text-red-400 tabular-nums leading-tight">
                {ladders.max_boards ?? '--'}板
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setHide688((v) => !v)}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition-all active:scale-95 ${
              hide688
                ? 'bg-red-500/15 text-red-300 border-red-500/40'
                : 'bg-slate-800/80 text-slate-300 border-slate-700/70'
            }`}
          >
            {hide688 ? (
              <EyeOff className="w-3.5 h-3.5 text-red-400" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>隐藏688仅看可买</span>
            <span
              className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors ${
                hide688 ? 'bg-red-500 justify-end' : 'bg-slate-600 justify-start'
              }`}
            >
              <span className="w-3 h-3 rounded-full bg-white shadow" />
            </span>
          </button>
        </div>

        {/* 2-Way Segmented Toggle + Expand/Collapse All */}
        <div className="flex items-center gap-2">
          <div className="flex-1 grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[#0b0f19] border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setGroupMode('sector')}
              className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                groupMode === 'sector'
                  ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>按主线板块</span>
            </button>
            <button
              type="button"
              onClick={() => setGroupMode('height')}
              className={`py-1.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                groupMode === 'height'
                  ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>按连板高度</span>
            </button>
          </div>

          {groupMode === 'sector' && sectorGroups.length > 0 && (
            <button
              type="button"
              onClick={toggleAllThemes}
              className="px-2.5 py-2 rounded-xl bg-[#0b0f19] hover:bg-slate-800 border border-white/[0.08] text-[11px] font-medium text-slate-300 shrink-0 transition-colors"
            >
              {allThemesExpanded ? '全部折叠' : '全部展开'}
            </button>
          )}
        </div>
      </div>

      {hide688 && hiddenCount > 0 && (
        <div className="text-[11px] text-slate-400 px-1">
          已过滤 {hiddenCount} 只 688/不可买标的（可在下方「688科创雷达区」观察情绪风向）
        </div>
      )}

      {/* Ladder Body: Sector Mode OR Height Mode */}
      {filteredGroups.length === 0 ? (
        <EmptyState
          title="当前筛选下无连板标的"
          subtitle={
            hide688
              ? '可尝试关闭「隐藏688仅看可买」查看全部梯队。'
              : '暂无连板数据。'
          }
        />
      ) : groupMode === 'sector' ? (
        <div className="space-y-2.5">
          {sectorGroups.map((secGrp, sIdx) => {
            const isLead = sIdx === 0 && secGrp.id !== 'other';
            const expanded = isThemeOpen(secGrp.id, sIdx);
            return (
              <section
                key={secGrp.id}
                className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden"
              >
                {/* Collapsible Theme Accordion Header */}
                <button
                  type="button"
                  onClick={() => toggleSingleTheme(secGrp.id, sIdx)}
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors ${
                    expanded ? 'border-b border-white/[0.06]' : ''
                  } ${
                    isLead
                      ? 'bg-gradient-to-r from-red-500/20 via-red-950/20 to-transparent'
                      : 'bg-[#151d2f]/70 hover:bg-[#1a243a]/70'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-extrabold text-slate-100 truncate">
                      {secGrp.sector}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                        secGrp.maxBoards >= 4
                          ? 'bg-red-500 text-white'
                          : 'bg-red-500/15 text-red-400 border border-red-500/30'
                      }`}
                    >
                      最高{secGrp.maxBoards}板
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-semibold text-slate-300 tabular-nums">
                      {secGrp.count}只
                    </span>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {/* Stocks in Theme (sorted highest board -> lowest, keeping fine-grained sector pill) */}
                {expanded && (
                  <div className="divide-y divide-white/[0.05]">
                    {secGrp.stocks.map((st, stIdx) => (
                      <LadderStockRow
                        key={st.code || st.name || stIdx}
                        st={st}
                        boards={st._boards}
                        showBoardBadge
                        showSectorPill
                        isWatchlisted={isWatchlisted}
                        onToggleWatchlist={onToggleWatchlist}
                        onOpenKline={onOpenKline}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredGroups.map((grp, grpIdx) => {
            const isTop = grpIdx === 0;
            return (
              <section
                key={grp.boards ?? grpIdx}
                className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden"
              >
                {/* Height Header */}
                <div
                  className={`px-3.5 py-2 flex items-center justify-between border-b border-white/[0.06] ${
                    isTop
                      ? 'bg-gradient-to-r from-red-500/20 via-red-950/20 to-transparent'
                      : 'bg-[#151d2f]/70'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-extrabold tabular-nums ${
                        isTop
                          ? 'bg-red-500 text-white'
                          : 'bg-red-500/15 text-red-400 border border-red-500/30'
                      }`}
                    >
                      {grp.boards}板
                    </span>
                    {isTop && (
                      <span className="text-[10px] font-semibold text-red-300">
                        空间龙梯队
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {grp.stocks.length}只
                  </span>
                </div>

                {/* Stock Rows */}
                <div className="divide-y divide-white/[0.05]">
                  {grp.stocks.map((st, stIdx) => (
                    <LadderStockRow
                      key={st.code || st.name || stIdx}
                      st={st}
                      boards={grp.boards}
                      showBoardBadge={false}
                      showSectorPill
                      isWatchlisted={isWatchlisted}
                      onToggleWatchlist={onToggleWatchlist}
                      onOpenKline={onOpenKline}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Collapsible 688 Radar Zone */}
      <section className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRadar688((v) => !v)}
          className="w-full px-3.5 py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors"
        >
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-purple-400" />
            <span className="text-xs font-bold text-slate-200">
              688科创雷达区
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30 tabular-nums">
              {radar688.length}
            </span>
            <span className="text-[10px] text-slate-500">仅观察风向</span>
          </div>
          {showRadar688 ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showRadar688 && (
          <div className="border-t border-white/[0.06] divide-y divide-white/[0.05]">
            {radar688.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">
                今日暂无科创板高标观察
              </div>
            ) : (
              radar688.map((item, idx) => {
                const starred = item.code ? isWatchlisted?.(item.code) : false;
                return (
                  <div
                    key={item.code || idx}
                    onClick={() =>
                      onOpenKline?.({
                        code: item.code,
                        name: item.name,
                        board_type: '科创雷达',
                        pct_chg: item.pct_chg,
                        source: '688雷达',
                      })
                    }
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenKline?.({
                          code: item.code,
                          name: item.name,
                          board_type: '科创雷达',
                          pct_chg: item.pct_chg,
                          source: '688雷达',
                        });
                      }
                    }}
                    className="p-3 hover:bg-white/[0.02] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-100 truncate">
                          {item.name}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {item.code}
                        </span>
                        {item.sector && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 truncate">
                            {item.sector}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-bold tabular-nums ${getChgTextClass(
                            item.pct_chg
                          )}`}
                        >
                          {formatPct(item.pct_chg)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleWatchlist?.({
                              code: item.code,
                              name: item.name,
                              board_type: '科创雷达',
                              source: '688雷达',
                            });
                          }}
                          className="p-1 rounded text-slate-400 hover:text-amber-400"
                          aria-label={starred ? '取消自选' : '加入自选'}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              starred ? 'fill-amber-400 text-amber-400' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                    {item.note && (
                      <div className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                        {item.note}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Collapsible Limit Down / Ebb Risk Zone */}
      <section className="rounded-2xl bg-[#111827] border border-emerald-500/20 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLimitDown((v) => !v)}
          className="w-full px-3.5 py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors"
        >
          <div className="flex items-center gap-2">
            <Skull className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-bold text-slate-200">
              跌停 / 退潮雷区
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 tabular-nums">
              {limitDownList.length}
            </span>
          </div>
          {showLimitDown ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {showLimitDown && (
          <div className="border-t border-white/[0.06] divide-y divide-white/[0.05]">
            {limitDownList.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">
                今日暂无跌停退潮警示标的
              </div>
            ) : (
              limitDownList.map((item, idx) => (
                <div
                  key={item.code || idx}
                  onClick={() =>
                    onOpenKline?.({
                      code: item.code,
                      name: item.name,
                      board_type: item.board_type,
                      pct_chg: item.pct_chg,
                      source: '跌停警示',
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenKline?.({
                        code: item.code,
                        name: item.name,
                        board_type: item.board_type,
                        pct_chg: item.pct_chg,
                        source: '跌停警示',
                      });
                    }
                  }}
                  className="p-3 hover:bg-white/[0.02] cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-slate-100 truncate">
                        {item.name}
                      </span>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {item.code}
                      </span>
                      {item.board_type && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                          {item.board_type}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold text-emerald-500 tabular-nums shrink-0">
                      {formatPct(item.pct_chg)}
                    </span>
                  </div>
                  {item.reason && (
                    <div className="text-[11px] text-emerald-300/80 mt-1 leading-relaxed">
                      {item.reason}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
