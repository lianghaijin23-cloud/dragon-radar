import React, { useState, useMemo } from 'react';
import {
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Filter,
  Sparkles,
  Bot,
  Star,
  CandlestickChart,
} from 'lucide-react';
import {
  toNumber,
  formatPct,
  formatNum,
  formatYi,
  formatWan,
  getChgTextClass,
  getCampStyle,
  getAnchorType,
  isStockNonTradable,
} from '../utils/format';
import { getShanghaiDateInfo } from '../utils/liveQuotes';
import { EmptyState } from './EmptyState';
import {
  resolveStockAttributes,
  RoleBadges,
  ConceptPills,
} from './StockBadges';

function getGradeStyle(grade) {
  const g = String(grade || '').toUpperCase().trim();
  if (g === 'S') {
    return {
      badge: 'bg-gradient-to-br from-red-500 to-orange-500 text-white shadow-sm shadow-red-900/40',
      border: 'border-red-500/35',
      label: 'S级',
    };
  }
  if (g === 'A') {
    return {
      badge: 'bg-amber-500/20 text-amber-300 border border-amber-500/45',
      border: 'border-amber-500/25',
      label: 'A级',
    };
  }
  if (g === 'C') {
    return {
      badge: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/35',
      border: 'border-white/[0.06]',
      label: 'C级',
    };
  }
  return {
    badge: 'bg-slate-700 text-slate-200',
    border: 'border-white/[0.06]',
    label: g || '-',
  };
}

function SeatTable({ title, seats, side }) {
  const list = Array.isArray(seats) ? seats : [];
  const isBuy = side === 'buy';

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span
          className={`text-[11px] font-bold ${
            isBuy ? 'text-red-400' : 'text-emerald-400'
          }`}
        >
          {title}
        </span>
        <span className="text-[10px] text-slate-500">买 / 卖 / 净额</span>
      </div>

      {list.length === 0 ? (
        <div className="text-[11px] text-slate-500 py-2 text-center bg-[#0b0f19] rounded-lg">
          暂无席位明细
        </div>
      ) : (
        <div className="space-y-1.5">
          {list.map((seat, idx) => {
            const campStyle = getCampStyle(seat.camp, seat.color);
            const netVal = toNumber(seat.net_wan);
            return (
              <div
                key={`${seat.name || idx}-${idx}`}
                className="rounded-xl bg-[#0b0f19] border border-white/[0.05] px-2.5 py-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${campStyle.dot}`}
                      />
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border leading-none ${campStyle.badge}`}
                      >
                        {seat.alias || campStyle.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 mt-1 leading-snug break-all">
                      {seat.name || '未知营业部'}
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <div
                      className={`text-xs font-bold ${
                        netVal === null
                          ? 'text-slate-300'
                          : netVal >= 0
                          ? 'text-red-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {formatWan(seat.net_wan, true)}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      <span className="text-red-400/80">
                        {formatWan(seat.buy_wan)}
                      </span>
                      <span className="mx-0.5">/</span>
                      <span className="text-emerald-400/80">
                        {formatWan(seat.sell_wan)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LhbTab({
  lhb,
  liveQuotes = {},
  stockProfiles,
  onRetry,
  isWatchlisted,
  onToggleWatchlist,
  onOpenKline,
}) {
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [tradableOnly, setTradableOnly] = useState(false);
  const [expandedMap, setExpandedMap] = useState({});

  const todayDateStr = useMemo(() => getShanghaiDateInfo().dateStr, []);
  const isHistoricalLhb = Boolean(
    lhb?.trade_date && lhb.trade_date !== todayDateStr
  );

  const items = useMemo(
    () => (Array.isArray(lhb?.items) ? lhb.items : []),
    [lhb]
  );

  const summary = useMemo(() => {
    const s = lhb?.summary || {};
    const total = s.total ?? items.length;
    const sCount =
      s.s_count ??
      items.filter((i) => String(i.grade || '').toUpperCase() === 'S').length;
    const aCount =
      s.a_count ??
      items.filter((i) => String(i.grade || '').toUpperCase() === 'A').length;
    const cCount =
      s.c_count ??
      items.filter((i) => String(i.grade || '').toUpperCase() === 'C').length;
    return { total, sCount, aCount, cCount };
  }, [lhb, items]);

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (gradeFilter !== 'ALL') {
        if (String(item.grade || '').toUpperCase() !== gradeFilter) {
          return false;
        }
      }
      if (tradableOnly && isStockNonTradable(item)) {
        return false;
      }
      return true;
    });
  }, [items, gradeFilter, tradableOnly]);

  if (!lhb) {
    return (
      <EmptyState
        title="龙虎榜数据暂未就绪"
        subtitle="未能读取到 lhb.json，盘后龙虎榜数据通常于 17:00 后更新。"
        onRetry={onRetry}
      />
    );
  }

  const toggleExpand = (key) => {
    setExpandedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-3">
      {/* Summary Strip */}
      <section className="grid grid-cols-4 gap-2">
        <div className="rounded-xl bg-[#111827] border border-white/[0.06] py-2.5 px-2 text-center">
          <div className="text-[10px] text-slate-400">上榜总数</div>
          <div className="text-base font-extrabold text-slate-100 tabular-nums mt-0.5">
            {summary.total}
          </div>
        </div>
        <div className="rounded-xl bg-[#111827] border border-red-500/25 py-2.5 px-2 text-center">
          <div className="text-[10px] text-red-300">S级精选</div>
          <div className="text-base font-extrabold text-red-500 tabular-nums mt-0.5">
            {summary.sCount}
          </div>
        </div>
        <div className="rounded-xl bg-[#111827] border border-amber-500/25 py-2.5 px-2 text-center">
          <div className="text-[10px] text-amber-300">A级关注</div>
          <div className="text-base font-extrabold text-amber-400 tabular-nums mt-0.5">
            {summary.aCount}
          </div>
        </div>
        <div className="rounded-xl bg-[#111827] border border-emerald-500/20 py-2.5 px-2 text-center">
          <div className="text-[10px] text-emerald-300">C级回避</div>
          <div className="text-base font-extrabold text-emerald-400 tabular-nums mt-0.5">
            {summary.cCount}
          </div>
        </div>
      </section>

      {/* Filter Pills */}
      <section className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {[
          { id: 'ALL', label: '全部' },
          { id: 'S', label: 'S级' },
          { id: 'A', label: 'A级' },
          { id: 'C', label: 'C级' },
        ].map((pill) => {
          const active = gradeFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setGradeFilter(pill.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 transition-all ${
                active
                  ? 'bg-red-500/20 text-red-300 border-red-500/50'
                  : 'bg-[#111827] text-slate-400 border-white/[0.07] hover:text-slate-200'
              }`}
            >
              {pill.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setTradableOnly((v) => !v)}
          className={`ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 transition-all ${
            tradableOnly
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
              : 'bg-[#111827] text-slate-400 border-white/[0.07] hover:text-slate-200'
          }`}
        >
          <Filter className="w-3 h-3" />
          <span>仅可买</span>
        </button>
      </section>

      {/* LHB Stock Cards */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title="没有符合条件的龙虎榜标的"
          subtitle="可切换评级筛选或关闭「仅可买」查看全部上榜个股。"
        />
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item, idx) => {
            const cardKey = `${item.code || idx}-${idx}`;
            const expanded = Boolean(expandedMap[cardKey]);
            const gradeStyle = getGradeStyle(item.grade);
            const netBuyVal = toNumber(item.net_buy_wan);
            const netRatio = toNumber(item.net_buy_ratio);
            const anchorInfo = getAnchorType(item.code);
            const unTradable = isStockNonTradable(item);
            const tags = Array.isArray(item.tags) ? item.tags : [];
            const reasons = Array.isArray(item.grade_reasons)
              ? item.grade_reasons
              : [];

            // Collect unique camps present in buy_seats for quick visual scan
            const buyCamps = Array.from(
              new Set(
                (Array.isArray(item.buy_seats) ? item.buy_seats : [])
                  .map((s) => s.camp)
                  .filter(Boolean)
              )
            );

            const todayQuote = item.code ? liveQuotes?.[item.code] : null;
            const hasTodayLive = Boolean(
              todayQuote || item.live_pct_chg != null
            );
            const displayPct =
              todayQuote?.pctChg ?? item.live_pct_chg ?? item.pct_chg;
            const displayClose =
              todayQuote?.price ?? item.live_price ?? item.close;
            const lhbDayPct = item.lhb_pct_chg ?? item.pct_chg;

            const openStockKline = () =>
              onOpenKline?.({
                code: item.code,
                name: item.name,
                board_type: item.board_type,
                close: displayClose,
                pct_chg: displayPct,
                source: `${String(item.grade || '').toUpperCase()}级龙虎榜`,
              });

            const starred = item.code ? isWatchlisted?.(item.code) : false;
            const attrs = resolveStockAttributes(item, stockProfiles);

            return (
              <article
                key={cardKey}
                className={`rounded-2xl bg-[#111827] border ${gradeStyle.border} overflow-hidden transition-colors`}
              >
                {/* Tappable Stock Info Header -> Opens K-line / 分时 Modal Directly */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={openStockKline}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openStockKline();
                    }
                  }}
                  className="w-full p-3.5 text-left hover:bg-white/[0.02] active:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  {/* Row 1: Grade + Stock Name + Pct/Close */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 mt-0.5 ${gradeStyle.badge}`}
                      >
                        {String(item.grade || '-').toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-bold text-slate-100">
                            {item.name}
                          </span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            {item.code}
                          </span>
                          <RoleBadges roles={attrs.roles} />
                          {item.board_type && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70">
                              {item.board_type}
                            </span>
                          )}
                          {anchorInfo.isAnchor ? (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold leading-none ${anchorInfo.badgeCls}`}
                            >
                              {anchorInfo.label}
                            </span>
                          ) : unTradable ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              不可买
                            </span>
                          ) : null}
                        </div>
                        {attrs.concepts.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap mt-1">
                            <ConceptPills concepts={attrs.concepts} max={2} />
                          </div>
                        )}
                        {/* Key Metrics Row */}
                        <div className="flex items-center gap-3 mt-1.5 text-[11px] tabular-nums flex-wrap">
                          <div>
                            <span className="text-slate-500 mr-1">净买</span>
                            <span
                              className={`font-bold ${
                                netBuyVal === null
                                  ? 'text-slate-300'
                                  : netBuyVal >= 0
                                  ? 'text-red-400'
                                  : 'text-emerald-400'
                              }`}
                            >
                              {formatWan(item.net_buy_wan, true)}
                            </span>
                          </div>
                          {netRatio !== null && (
                            <div>
                              <span className="text-slate-500 mr-1">占比</span>
                              <span
                                className={`font-semibold ${
                                  netRatio >= 0
                                    ? 'text-red-400'
                                    : 'text-emerald-400'
                                }`}
                              >
                                {formatPct(netRatio, 1, true)}
                              </span>
                            </div>
                          )}
                          {item.turnover_yi != null && (
                            <div className="text-slate-400">
                              额 {formatYi(item.turnover_yi, false, 1)}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div
                        className={`text-sm font-bold ${getChgTextClass(
                          displayPct
                        )}`}
                      >
                        {isHistoricalLhb && hasTodayLive ? '今 ' : ''}
                        {formatPct(displayPct)}
                      </div>
                      {displayClose != null && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          ¥{formatNum(displayClose, 2)}
                        </div>
                      )}
                      {isHistoricalLhb && hasTodayLive && lhbDayPct != null && (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          榜日 {formatPct(lhbDayPct)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quant Warning + Camp & Custom Tags */}
                  {(item.quant_warning ||
                    buyCamps.length > 0 ||
                    tags.length > 0) && (
                    <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                      {item.quant_warning && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/45 text-[10px] font-bold">
                          <Bot className="w-3 h-3" />
                          量化霸榜警惕
                        </span>
                      )}
                      {buyCamps.map((camp) => {
                        const cs = getCampStyle(camp);
                        return (
                          <span
                            key={camp}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${cs.badge}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${cs.dot}`} />
                            {cs.label}
                          </span>
                        );
                      })}
                      {tags.map((tag, tIdx) => (
                        <span
                          key={`${tag}-${tIdx}`}
                          className="px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300 border border-slate-700/70 text-[10px]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Grade Reasons */}
                  {reasons.length > 0 && (
                    <div className="mt-2 flex items-start gap-1.5 text-[11px] text-slate-300/90 leading-relaxed">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      <span>{reasons.join(' · ')}</span>
                    </div>
                  )}

                  {/* Action Bar: 分时/K线 + 自选 + Separate 展开席位 Toggle */}
                  <div className="mt-2.5 pt-2 border-t border-white/[0.05] flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openStockKline();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-[11px] font-semibold text-red-300 transition-colors"
                      >
                        <CandlestickChart className="w-3.5 h-3.5" />
                        <span>分时/K线</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist?.({
                            code: item.code,
                            name: item.name,
                            board_type: item.board_type,
                            source: `${String(item.grade || '').toUpperCase()}级龙虎榜`,
                          });
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                          starred
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-[#0b0f19] hover:bg-slate-800 border-white/[0.08] text-slate-300'
                        }`}
                      >
                        <Star
                          className={`w-3 h-3 ${
                            starred ? 'fill-amber-400 text-amber-400' : ''
                          }`}
                        />
                        <span>{starred ? '已自选' : '+自选'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(cardKey);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0b0f19] hover:bg-slate-800 border border-white/[0.08] text-[11px] font-medium text-slate-300 transition-colors"
                    >
                      <span>{expanded ? '收起席位' : '展开席位'}</span>
                      {expanded ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded Buy5 / Sell5 Details */}
                {expanded && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-white/[0.06] bg-[#0e1422] space-y-3.5">
                    {item.quant_warning && (
                      <div className="flex items-start gap-1.5 rounded-xl bg-purple-500/10 border border-purple-500/30 px-2.5 py-2 text-[11px] text-purple-200 leading-relaxed">
                        <AlertTriangle className="w-3.5 h-3.5 text-purple-400 shrink-0 mt-0.5" />
                        <span>
                          量化/T+0席位占比较高，次日早盘易出现高开秒砸或剧烈分歧，切忌无脑追高。
                        </span>
                      </div>
                    )}
                    <SeatTable
                      title="买入前五 (Buy 5)"
                      seats={item.buy_seats}
                      side="buy"
                    />
                    <SeatTable
                      title="卖出前五 (Sell 5)"
                      seats={item.sell_seats}
                      side="sell"
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
