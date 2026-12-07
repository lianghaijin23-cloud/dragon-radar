import React, { useState, useMemo } from 'react';
import {
  Flame,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Eye,
  Skull,
  Radar,
  Star,
  Layers,
  LayoutGrid,
  RotateCcw,
} from 'lucide-react';
import {
  toNumber,
  formatPct,
  formatYi,
  getChgTextClass,
  getAnchorType,
  isStockNonTradable,
} from '../utils/format';
import {
  normalizeThemeName,
  mapSectorToTheme,
  inferSubChain,
  getSubChainOrder,
  isFallbackTheme,
} from '../utils/sectorThemes';
import {
  resolveStockAttributes,
  getRolePriority,
  RoleBadges,
  ConceptPills,
  MultiBoardBadge,
  WatchTypeBadge,
} from './StockBadges';
import { EmptyState } from './EmptyState';

function isAbnormalRisk(risk, pct10d) {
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
    return 'high';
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
    return 'warn';
  }
  return null;
}

/**
 * Clean 2-line stock row for mobile scanning:
 * Line 1: Name + Code + max 2 compact badges (board/M天N板 + primary role) | pct_chg + Star
 * Line 2: Quiet inline metadata (turnover · seal time) + max 2 muted concept pills + tiny warning icon
 */
function LadderStockRow({
  st,
  boards,
  roles,
  concepts,
  multiBoardTag,
  isBrokenActive,
  showBoardBadge,
  isWatchlisted,
  onToggleWatchlist,
  onOpenKline,
}) {
  const move10d = toNumber(st.abnormal_10d_pct);
  const headroom = toNumber(st.abnormal_10d_headroom) ?? (move10d === null ? null : 100 - move10d);
  const abnormalLevel = isAbnormalRisk(st.abnormal_risk, move10d);
  const starred = st.code ? isWatchlisted?.(st.code) : false;
  const anchorInfo = getAnchorType(st.code);

  const openStock = () =>
    onOpenKline?.({
      code: st.code,
      name: st.name,
      board_type: st.board_type,
      close: st.close,
      pct_chg: st.pct_chg,
      source: isBrokenActive
        ? st.watch_type || '断板活口'
        : boards === 1
        ? '首板梯队'
        : `${boards}板梯队`,
    });

  // Compact board badge: prefer M天N板 if present, else X板 / 首板 / 断板活口
  const primaryBoardLabel = isBrokenActive
    ? multiBoardTag || `昨${st.prev_boards ?? st.yesterday_boards ?? boards}板`
    : multiBoardTag || (boards === 1 ? '首板' : `${boards}板`);

  const metaParts = [];
  if (st.turnover_yi != null) {
    metaParts.push(formatYi(st.turnover_yi, false, 1));
  }
  if (!isBrokenActive && st.first_seal_time) {
    metaParts.push(String(st.first_seal_time).slice(0, 5));
  }
  if (isBrokenActive && st.watch_type) {
    metaParts.push(st.watch_type);
  }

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
          {showBoardBadge &&
            (isBrokenActive ? (
              <MultiBoardBadge label={primaryBoardLabel} />
            ) : (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums leading-none shrink-0 ${
                  boards >= 4
                    ? 'bg-red-500 text-white'
                    : boards >= 2
                    ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                    : 'bg-orange-500/15 text-orange-300 border border-orange-500/30'
                }`}
              >
                {primaryBoardLabel}
              </span>
            ))}
          {anchorInfo.isAnchor && (
            <span
              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold leading-none shrink-0 ${anchorInfo.badgeCls}`}
            >
              {anchorInfo.label}
            </span>
          )}
          <RoleBadges roles={roles} max={1} />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-[13px] font-bold tabular-nums ${getChgTextClass(
              st.pct_chg
            )}`}
          >
            {formatPct(st.pct_chg)}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchlist?.({
                code: st.code,
                name: st.name,
                board_type: st.board_type,
                source: isBrokenActive
                  ? st.watch_type || '断板活口'
                  : boards === 1
                  ? '首板梯队'
                  : `${boards}板梯队`,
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
              className={`w-3.5 h-3.5 ${starred ? 'fill-amber-400' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Line 2 */}
      <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[10px] text-slate-400">
        {metaParts.length > 0 && (
          <span className="tabular-nums text-slate-400">
            {metaParts.join(' · ')}
          </span>
        )}
        <ConceptPills concepts={concepts} max={2} />
        {abnormalLevel && (
          <span
            className={`inline-flex items-center gap-0.5 ${
              abnormalLevel === 'high' ? 'text-red-400' : 'text-amber-400'
            }`}
            title={st.risk_note || '10日异动预警'}
          >
            <AlertTriangle className="w-3 h-3" />
          </span>
        )}
        {move10d !== null && boards >= 2 && (
          <span className="shrink-0 tabular-nums text-[9px] text-amber-300/80">
            {st.abnormal_basis !== 'kline_real' ? '估' : ''}10日{formatPct(move10d, 0)} · 距红线{formatPct(headroom, 0)}
          </span>
        )}
        {isBrokenActive && (st.verify_gate || ['主动绕异动', '卡异动'].includes(st.watch_type)) && <span className="basis-full truncate text-[9px] text-slate-500">仅观察·需竞价+承接+助攻三重验证</span>}
      </div>
    </div>
  );
}

export function LaddersTab({
  ladders,
  stockProfiles,
  onRetry,
  isWatchlisted,
  onToggleWatchlist,
  onOpenKline,
  themeEtfs,
  liveQuotes = {},
}) {
  // Default: 按主线板块 + ALL Level-1 themes COLLAPSED + 含688锚点 ON + 含首板 ON
  const [groupMode, setGroupMode] = useState('sector');
  const [include688Anchors, setInclude688Anchors] = useState(true);
  const [includeFirstBoard, setIncludeFirstBoard] = useState(true);
  const [themeExpanded, setThemeExpanded] = useState({});
  const [firstBoardHeightExpanded, setFirstBoardHeightExpanded] = useState(false);
  // Secondary cards collapsed by default for clean 390px overview
  const [showBrokenWatch, setShowBrokenWatch] = useState(false);
  const [showRadar688, setShowRadar688] = useState(false);
  const [showLimitDown, setShowLimitDown] = useState(false);

  const rawGroups = useMemo(() => {
    if (!ladders || !Array.isArray(ladders.ladders)) return [];
    return [...ladders.ladders].sort(
      (a, b) => (toNumber(b.boards) ?? 0) - (toNumber(a.boards) ?? 0)
    );
  }, [ladders]);

  const brokenWatchList = useMemo(() => {
    const raw = Array.isArray(ladders?.broken_watch)
      ? ladders.broken_watch
      : [];
    return raw
      .filter((st) => include688Anchors || !isStockNonTradable(st))
      .map((st) => ({
        ...st,
        _attrs: resolveStockAttributes(st, stockProfiles),
      }));
  }, [ladders, include688Anchors, stockProfiles]);

  const { filteredGroups, themeGroups, hiddenCount } = useMemo(() => {
    let hidden = 0;
    const flatStocks = [];
    const seenInFlat = new Set();

    const heightGroups = rawGroups
      .filter((grp) => {
        const boards = toNumber(grp.boards) ?? 0;
        if (!includeFirstBoard && boards <= 1) return false;
        return true;
      })
      .map((grp) => {
        const boards = toNumber(grp.boards) ?? 0;
        const stocks = Array.isArray(grp.stocks) ? grp.stocks : [];
        const kept = stocks
          .filter((st) => {
            if (!include688Anchors && isStockNonTradable(st)) {
              hidden += 1;
              return false;
            }
            return true;
          })
          .map((st) => {
            const attrs = resolveStockAttributes(st, stockProfiles);
            const enriched = {
              ...st,
              _boards: boards,
              _attrs: attrs,
              _isBrokenActive: false,
            };
            if (st.code) seenInFlat.add(st.code);
            flatStocks.push(enriched);
            return enriched;
          })
          .sort((a, b) => {
            const pa = getRolePriority(a._attrs.roles, a._boards);
            const pb = getRolePriority(b._attrs.roles, b._boards);
            if (pb !== pa) return pb - pa;
            return (toNumber(b.turnover_yi) ?? 0) - (toNumber(a.turnover_yi) ?? 0);
          });
        return { ...grp, boards, stocks: kept };
      })
      .filter((grp) => grp.stocks.length > 0);

    // When 含688锚点 is ON, merge ladders.radar_688 (deduplicated by code) into the mainline pool!
    if (include688Anchors && Array.isArray(ladders?.radar_688)) {
      ladders.radar_688.forEach((r688) => {
        const code = String(r688?.code || '').trim();
        if (!code || seenInFlat.has(code)) return;
        seenInFlat.add(code);
        const attrs = resolveStockAttributes(r688, stockProfiles);
        flatStocks.push({
          ...r688,
          tradable: false,
          board_type: r688.board_type || '科创板',
          _boards: toNumber(r688.boards) ?? 1,
          _attrs: attrs,
          _isBrokenActive: false,
        });
      });
    }

    // Also include active multi-board broken_watch stocks (prev_boards >= 2 or multi_board_tag) inside mainlines
    brokenWatchList.forEach((bw) => {
      const prevB = toNumber(bw.prev_boards ?? bw.yesterday_boards ?? bw.boards) ?? 0;
      if (prevB >= 2 || bw._attrs.multiBoardTag) {
        flatStocks.push({
          ...bw,
          _boards: prevB,
          _isBrokenActive: true,
        });
      }
    });

    // Level-1 Theme -> Level-2 SubChain grouping
    const hasTaxonomy = Array.isArray(stockProfiles?.theme_taxonomy);
    const byTheme = new Map();
    flatStocks.forEach((st) => {
      const rawThemes =
        st._attrs.themes.length > 0
          ? hasTaxonomy
            ? st._attrs.themes
            : st._attrs.themes.map(normalizeThemeName)
          : [mapSectorToTheme(st.sector).name];
      const uniqueThemes = Array.from(new Set(rawThemes.filter(Boolean)));

      uniqueThemes.forEach((themeName) => {
        if (!byTheme.has(themeName)) {
          byTheme.set(themeName, {
            id: themeName,
            sector: themeName,
            stocks: [],
            seenCodes: new Set(),
          });
        }
        const bucket = byTheme.get(themeName);
        const key = `${st.code || st.name}-${st._isBrokenActive ? 'bw' : 'ld'}`;
        if (!bucket.seenCodes.has(key)) {
          bucket.seenCodes.add(key);
          const subChain =
            st._attrs.subChain ||
            inferSubChain(themeName, st, st._attrs.concepts);
          bucket.stocks.push({ ...st, _subChain: subChain });
        }
      });
    });

    const themes = Array.from(byTheme.values())
      .map(({ id, sector, stocks }) => {
        // Group stocks into Level-2 sub_chains ordered 上游 → 中游 → 下游
        const subMap = new Map();
        stocks.forEach((st) => {
          const sc = st._subChain || '核心标的';
          if (!subMap.has(sc)) subMap.set(sc, []);
          subMap.get(sc).push(st);
        });

        const subChains = Array.from(subMap.entries())
          .map(([name, list]) => {
            const sorted = [...list].sort((a, b) => {
              const pa = getRolePriority(a._attrs.roles, a._boards);
              const pb = getRolePriority(b._attrs.roles, b._boards);
              if (pb !== pa) return pb - pa;
              if (b._boards !== a._boards) return b._boards - a._boards;
              return (
                (toNumber(b.turnover_yi) ?? 0) - (toNumber(a.turnover_yi) ?? 0)
              );
            });
            return { name, stocks: sorted };
          })
          .sort(
            (a, b) =>
              getSubChainOrder(sector, a.name) -
              getSubChainOrder(sector, b.name)
          );

        const maxBoards = stocks.reduce(
          (acc, s) => Math.max(acc, s._isBrokenActive ? 0 : s._boards),
          0
        );
        const maxAnyBoards = stocks.reduce(
          (acc, s) => Math.max(acc, s._boards),
          0
        );

        return {
          id,
          sector,
          maxBoards: maxBoards || maxAnyBoards,
          count: stocks.length,
          subChains,
        };
      })
      .sort((a, b) => {
        const aFb = isFallbackTheme(a.sector);
        const bFb = isFallbackTheme(b.sector);
        if (aFb && !bFb) return 1;
        if (bFb && !aFb) return -1;
        if (b.count !== a.count) return b.count - a.count;
        if (b.maxBoards !== a.maxBoards) return b.maxBoards - a.maxBoards;
        return a.sector.localeCompare(b.sector, 'zh-CN');
      });

    return {
      filteredGroups: heightGroups,
      themeGroups: themes,
      hiddenCount: hidden,
    };
  }, [
    rawGroups,
    brokenWatchList,
    ladders,
    include688Anchors,
    includeFirstBoard,
    stockProfiles,
  ]);

  // ALL Level-1 themes collapsed by default!
  const isThemeOpen = (themeId) => Boolean(themeExpanded[themeId]);

  const allThemesExpanded =
    themeGroups.length > 0 && themeGroups.every((g) => isThemeOpen(g.id));

  const toggleAllThemes = () => {
    const nextVal = !allThemesExpanded;
    const nextMap = {};
    themeGroups.forEach((g) => {
      nextMap[g.id] = nextVal;
    });
    setThemeExpanded(nextMap);
  };

  const toggleSingleTheme = (themeId) => {
    setThemeExpanded((prev) => ({ ...prev, [themeId]: !prev[themeId] }));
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
    <div className="space-y-2.5">
      {/* Compact Top Control Bar */}
      <div className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-red-500 shrink-0" />
            <span className="text-xs text-slate-400">空间高度</span>
            <span className="text-sm font-extrabold text-red-400 tabular-nums">
              {ladders.max_boards ?? '--'}板
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIncludeFirstBoard((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all active:scale-95 ${
                includeFirstBoard
                  ? 'bg-orange-500/15 text-orange-300 border-orange-500/35'
                  : 'bg-slate-800/80 text-slate-400 border-slate-700/70'
              }`}
            >
              {includeFirstBoard ? '含首板' : '仅连板'}
            </button>

            <button
              type="button"
              onClick={() => setInclude688Anchors((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all active:scale-95 ${
                include688Anchors
                  ? 'bg-violet-500/20 text-violet-300 border-violet-400/40'
                  : 'bg-slate-800/80 text-slate-400 border-slate-700/70'
              }`}
            >
              {include688Anchors ? (
                <Eye className="w-3 h-3 text-violet-300" />
              ) : (
                <EyeOff className="w-3 h-3 text-slate-400" />
              )}
              <span>{include688Anchors ? '含20cm锚点' : '仅可买主板'}</span>
            </button>
          </div>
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

          {groupMode === 'sector' && themeGroups.length > 0 && (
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

      {!include688Anchors && hiddenCount > 0 && (
        <div className="text-[10px] text-slate-500 px-1">
          已隐藏 {hiddenCount} 只 20cm/30cm 非主板标的
        </div>
      )}

      {/* Ladder Body: 2-Level Mainlines (Default ALL Collapsed) OR Height Mode */}
      {themeGroups.length === 0 ? (
        <EmptyState
          title="当前筛选下无梯队标的"
          subtitle="可尝试开启「含首板」或关闭「隐藏688」。"
        />
      ) : groupMode === 'sector' ? (
        <div className="space-y-2">
          {themeGroups.map((secGrp, sIdx) => {
            const isLead = sIdx === 0 && !isFallbackTheme(secGrp.sector);
            const expanded = isThemeOpen(secGrp.id);
            return (
              <section
                key={secGrp.id}
                className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden"
              >
                {/* Level-1 Theme Header (Collapsed by default) */}
                <button
                  type="button"
                  onClick={() => toggleSingleTheme(secGrp.id)}
                  className={`w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left transition-colors ${
                    expanded ? 'border-b border-white/[0.06]' : ''
                  } ${
                    isLead
                      ? 'bg-gradient-to-r from-red-500/15 via-[#111827] to-[#111827]'
                      : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[13px] font-bold text-slate-100 truncate">
                      {secGrp.sector}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums shrink-0 ${
                        secGrp.maxBoards >= 4
                          ? 'bg-red-500 text-white'
                          : 'bg-red-500/15 text-red-400 border border-red-500/30'
                      }`}
                    >
                      最高{secGrp.maxBoards}板
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-semibold text-slate-400 tabular-nums">
                      {secGrp.count}只
                    </span>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {/* Level-2 Sub-Chains (上游 → 中游 → 下游) */}
                {expanded && (
                  <div>
                    {(themeEtfs?.themes?.[secGrp.sector] || []).length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.04] bg-[#0e1422] px-3.5 py-1.5">
                        <span className="shrink-0 text-[9px] text-slate-500">平替ETF</span>
                        {(themeEtfs.themes[secGrp.sector] || []).map((etf) => {
                          const q = liveQuotes[etf.code];
                          const pct = q?.pctChg ?? q?.pct_chg;
                          return <button key={etf.code} type="button" onClick={() => onOpenKline?.({ code: etf.code, name: etf.name, board_type: 'ETF', close: q?.price, pct_chg: pct, source: '主线平替ETF' })} className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] text-slate-300">{etf.name} <span className={getChgTextClass(pct)}>{pct == null ? '--' : formatPct(pct)}</span></button>;
                        })}
                      </div>
                    )}
                    {secGrp.subChains.map((sc) => (
                      <div key={sc.name}>
                        <div className="px-3.5 py-1.5 bg-[#0e1422] border-y border-white/[0.04] flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="w-0.5 h-3 rounded-full bg-red-400/70" />
                            <span className="text-[11px] font-semibold text-slate-300">
                              {sc.name}
                            </span>
                          </div>
                          <span className="text-[10px] text-slate-500 tabular-nums">
                            {sc.stocks.length}只
                          </span>
                        </div>
                        <div className="divide-y divide-white/[0.04]">
                          {sc.stocks.map((st, stIdx) => (
                            <LadderStockRow
                              key={`${secGrp.id}-${sc.name}-${st.code || stIdx}`}
                              st={st}
                              boards={st._boards}
                              roles={st._attrs.roles}
                              concepts={st._attrs.concepts}
                              multiBoardTag={st._attrs.multiBoardTag}
                              isBrokenActive={st._isBrokenActive}
                              showBoardBadge
                              isWatchlisted={isWatchlisted}
                              onToggleWatchlist={onToggleWatchlist}
                              onOpenKline={onOpenKline}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredGroups.map((grp, grpIdx) => {
            const isTop = grpIdx === 0 && grp.boards >= 2;
            const isFirstBoard = grp.boards === 1;
            const collapsibleFirst = isFirstBoard && grp.stocks.length > 5;
            const firstOpen = !collapsibleFirst || firstBoardHeightExpanded;

            return (
              <section
                key={grp.boards ?? grpIdx}
                className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden"
              >
                <div
                  onClick={
                    collapsibleFirst
                      ? () => setFirstBoardHeightExpanded((v) => !v)
                      : undefined
                  }
                  role={collapsibleFirst ? 'button' : undefined}
                  tabIndex={collapsibleFirst ? 0 : undefined}
                  className={`px-3.5 py-2.5 flex items-center justify-between ${
                    firstOpen ? 'border-b border-white/[0.06]' : ''
                  } ${collapsibleFirst ? 'cursor-pointer hover:bg-white/[0.02]' : ''} ${
                    isTop
                      ? 'bg-gradient-to-r from-red-500/15 via-[#111827] to-[#111827]'
                      : ''
                  }`}
                >
                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-extrabold tabular-nums ${
                      isTop
                        ? 'bg-red-500 text-white'
                        : isFirstBoard
                        ? 'bg-orange-500/15 text-orange-300 border border-orange-500/30'
                        : 'bg-red-500/15 text-red-400 border border-red-500/30'
                    }`}
                  >
                    {isFirstBoard ? '首板 (1板)' : `${grp.boards}板`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-400 tabular-nums">
                      {grp.stocks.length}只
                    </span>
                    {collapsibleFirst &&
                      (firstOpen ? (
                        <ChevronUp className="w-4 h-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-400" />
                      ))}
                  </div>
                </div>

                {firstOpen && (
                  <div className="divide-y divide-white/[0.04]">
                    {grp.stocks.map((st, stIdx) => (
                      <LadderStockRow
                        key={st.code || st.name || stIdx}
                        st={st}
                        boards={grp.boards}
                        roles={st._attrs.roles}
                        concepts={st._attrs.concepts}
                        multiBoardTag={st._attrs.multiBoardTag}
                        isBrokenActive={false}
                        showBoardBadge={Boolean(st._attrs.multiBoardTag)}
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
      )}

      {/* Secondary Collapsible Section: 断板与多板活口 (Collapsed by default) */}
      {brokenWatchList.length > 0 && (
        <section className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowBrokenWatch((v) => !v)}
            className="w-full px-3.5 py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors"
          >
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-slate-200">
                断板与多板活口
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 tabular-nums">
                {brokenWatchList.length}
              </span>
            </div>
            {showBrokenWatch ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showBrokenWatch && (
            <div className="border-t border-white/[0.06] divide-y divide-white/[0.04]">
              {brokenWatchList.map((st, idx) => (
                <LadderStockRow
                  key={st.code || idx}
                  st={st}
                  boards={toNumber(st.prev_boards ?? st.yesterday_boards ?? st.boards) ?? 0}
                  roles={st._attrs.roles}
                  concepts={st._attrs.concepts}
                  multiBoardTag={st._attrs.multiBoardTag}
                  isBrokenActive
                  showBoardBadge
                  isWatchlisted={isWatchlisted}
                  onToggleWatchlist={onToggleWatchlist}
                  onOpenKline={onOpenKline}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Secondary Collapsible Section: 688科创雷达区 (only shown when 含688锚点 is OFF) */}
      {!include688Anchors && (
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
            </div>
            {showRadar688 ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showRadar688 && (
            <div className="border-t border-white/[0.06] divide-y divide-white/[0.04]">
              {radar688.length === 0 ? (
                <div className="p-4 text-xs text-slate-500 text-center">
                  今日暂无科创板高标观察
                </div>
              ) : (
                radar688.map((item, idx) => (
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
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.02] cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold text-slate-100 truncate">
                        {item.name}
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {item.code}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-bold tabular-nums shrink-0 ${getChgTextClass(
                        item.pct_chg
                      )}`}
                    >
                      {formatPct(item.pct_chg)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      )}

      {/* Secondary Collapsible Section: 跌停 / 退潮雷区 */}
      <section className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden">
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
          <div className="border-t border-white/[0.06] divide-y divide-white/[0.04]">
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
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.02] cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-xs font-bold text-slate-100 truncate">
                      {item.name}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {item.code}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-emerald-500 tabular-nums shrink-0">
                    {formatPct(item.pct_chg)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}
