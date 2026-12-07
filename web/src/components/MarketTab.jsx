import React, { useState } from 'react';
import {
  Flame,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Radio,
  Star,
  Newspaper,
  ChevronRight,
  CandlestickChart,
} from 'lucide-react';
import {
  toNumber,
  formatPct,
  formatNum,
  formatYi,
  getChgTextClass,
  getChgBadgeClass,
  getPhaseStyle,
} from '../utils/format';
import { EmptyState } from './EmptyState';

function normalizeRate(val) {
  const n = toNumber(val);
  if (n === null) return null;
  if (n > 0 && n <= 1) return n * 100;
  return n;
}

export function MarketTab({
  market,
  news,
  onRetry,
  isWatchlisted,
  onToggleWatchlist,
  onOpenKline,
  onSelectSector,
  onGoNews,
}) {
  const [sectorKind, setSectorKind] = useState('industry');
  if (!market) {
    return (
      <EmptyState
        title="情绪数据暂未就绪"
        subtitle="未能读取到 market.json，请点击刷新或稍后再试。"
        onRetry={onRetry}
      />
    );
  }

  const phaseName = market.temp_state || market.phase || market.sentiment_phase || '未知';
  const phaseStyle = getPhaseStyle(market.phase_level, phaseName);
  const indices = Array.isArray(market.indices) ? market.indices : [];
  const turnoverObj = market.turnover || {};
  const totalYi = turnoverObj.total_yi ?? market.turnover_yi;
  const deltaYiRaw = turnoverObj.delta_yi ?? market.turnover_delta_yi;
  const prevYi = turnoverObj.prev_yi ?? market.prev_turnover_yi;
  const breadth = market.breadth || {};
  const etfRadar = Array.isArray(market.etf_radar) ? [...market.etf_radar] : [];
  if (!etfRadar.some((etf) => etf.code === '512800')) {
    etfRadar.push({ code: '512800', name: '银行ETF', role: '银行红利权重锚' });
  }
  const sectorBoards = market.sector_boards || null;
  const hotSectors =
    sectorKind === 'concept' && Array.isArray(sectorBoards?.concept?.hot)
      ? sectorBoards.concept.hot
      : sectorKind === 'industry' && Array.isArray(sectorBoards?.industry?.hot)
      ? sectorBoards.industry.hot
      : Array.isArray(market.hot_sectors)
      ? market.hot_sectors
      : [];
  const coldSectors =
    sectorKind === 'concept' && Array.isArray(sectorBoards?.concept?.cold)
      ? sectorBoards.concept.cold
      : sectorKind === 'industry' && Array.isArray(sectorBoards?.industry?.cold)
      ? sectorBoards.industry.cold
      : Array.isArray(market.cold_sectors)
      ? market.cold_sectors
      : [];

  const up = toNumber(breadth.up) ?? 0;
  const flat = toNumber(breadth.flat) ?? 0;
  const down = toNumber(breadth.down) ?? 0;
  const totalBreadth = up + flat + down;
  const upPct = totalBreadth > 0 ? (up / totalBreadth) * 100 : 0;
  const flatPct = totalBreadth > 0 ? (flat / totalBreadth) * 100 : 0;
  const downPct = totalBreadth > 0 ? (down / totalBreadth) * 100 : 0;

  const limitUp = toNumber(breadth.limit_up);
  const limitDown = toNumber(breadth.limit_down);
  const brokenBoards = toNumber(breadth.broken_boards);
  const sealRatePct = normalizeRate(breadth.seal_rate);
  const promotionRatePct = normalizeRate(breadth.promotion_rate);

  let brokenRatePct = null;
  if (sealRatePct !== null) {
    brokenRatePct = Math.max(0, 100 - sealRatePct);
  } else if (
    brokenBoards !== null &&
    limitUp !== null &&
    brokenBoards + limitUp > 0
  ) {
    brokenRatePct = (brokenBoards / (brokenBoards + limitUp)) * 100;
  }

  const deltaYi = toNumber(deltaYiRaw);

  return (
    <div className="space-y-3">
      {/* 1. Sentiment Phase Hero Card */}
      <section className={`rounded-xl bg-gradient-to-br ${phaseStyle.card} border px-3 py-2.5 shadow-lg`}>
        <div className="flex items-center gap-1.5 min-w-0">
          <Flame className={`h-3.5 w-3.5 shrink-0 ${phaseStyle.accent}`} />
          <span className="text-sm font-extrabold text-slate-50 shrink-0">{phaseName}</span>
          <span className="truncate rounded-full border border-white/10 bg-black/20 px-2 py-0.5 text-[10px] text-slate-300">{market.quadrant || '未知'}</span>
          <span className="ml-auto shrink-0 rounded border border-amber-400/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">{market.risk_gate?.posture || '未知'}</span>
        </div>
        <div className="mt-1 truncate text-[11px] leading-4 text-slate-300">{market.risk_gate?.headline || market.position_advice || '等待有效情绪数据'}</div>
        {market.weight_support_alert && <div className="mt-1 truncate rounded bg-amber-500/10 px-2 py-1 text-[10px] text-amber-300">沪深300/红利权重托举提示 · {market.weight_support_alert}</div>}
      </section>

      {/* 2. 5-Index Cards */}
      {indices.length > 0 && (
        <section>
          <div className="grid grid-cols-3 gap-2">
            {indices.map((idx, i) => {
              const pct = toNumber(idx.pct_chg);
              const isLastRowSpan =
                indices.length === 5 && i >= 3 ? '' : '';
              return (
                <div
                  key={idx.code || idx.name || i}
                  className={`rounded-xl bg-[#111827] border border-white/[0.06] px-2.5 py-2.5 ${isLastRowSpan}`}
                >
                  <div className="text-[11px] text-slate-400 font-medium truncate">
                    {idx.name || idx.code}
                  </div>
                  <div
                    className={`text-sm font-bold tabular-nums mt-1 ${getChgTextClass(
                      pct
                    )}`}
                  >
                    {formatNum(idx.close, 2)}
                  </div>
                  <div
                    className={`text-xs font-semibold tabular-nums mt-0.5 ${getChgTextClass(
                      pct
                    )}`}
                  >
                    {formatPct(pct)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Turnover Card */}
      <section className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-medium">
              <BarChart3 className="w-3.5 h-3.5 text-slate-400" />
              <span>两市成交额</span>
            </div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-bold text-slate-100 tabular-nums">
                {formatYi(totalYi, false, 0)}
              </span>
              {prevYi != null && (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  昨日 {formatYi(prevYi, false, 0)}
                </span>
              )}
            </div>
          </div>

          {deltaYi !== null && (
            <div
              className={`px-2.5 py-1.5 rounded-xl border text-right ${getChgBadgeClass(
                deltaYi
              )}`}
            >
              <div className="text-[10px] opacity-80 leading-none">
                {deltaYi >= 0 ? '较昨日放量' : '较昨日缩量'}
              </div>
              <div className="text-xs font-bold tabular-nums mt-1">
                {formatYi(deltaYi, true, 0)}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Breadth Progress Bar + 4 KPI Pills */}
      <section className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3.5 space-y-3">
        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="text-red-400 font-semibold tabular-nums">
              涨 {up}
            </span>
            <span className="text-slate-400 text-[11px] tabular-nums">
              平 {flat}
            </span>
            <span className="text-emerald-400 font-semibold tabular-nums">
              跌 {down}
            </span>
          </div>
          <div className="h-2.5 rounded-full overflow-hidden flex bg-slate-800 gap-[2px]">
            <div
              style={{ width: `${upPct}%` }}
              className="bg-red-500 transition-all duration-500"
            />
            {flatPct > 0 && (
              <div
                style={{ width: `${flatPct}%` }}
                className="bg-slate-500 transition-all duration-500"
              />
            )}
            <div
              style={{ width: `${downPct}%` }}
              className="bg-emerald-500 transition-all duration-500"
            />
          </div>
        </div>

        {/* 4 KPI Pills */}
        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-xl bg-[#0b0f19] border border-red-500/20 px-2 py-2 text-center">
            <div className="text-[10px] text-slate-400">涨停</div>
            <div className="text-base font-bold text-red-500 tabular-nums mt-0.5">
              {limitUp ?? '--'}
            </div>
          </div>

          <div className="rounded-xl bg-[#0b0f19] border border-emerald-500/20 px-2 py-2 text-center">
            <div className="text-[10px] text-slate-400">跌停</div>
            <div className="text-base font-bold text-emerald-500 tabular-nums mt-0.5">
              {limitDown ?? '--'}
            </div>
          </div>

          <div className="rounded-xl bg-[#0b0f19] border border-white/[0.06] px-2 py-2 text-center">
            <div className="text-[10px] text-slate-400">炸板率</div>
            <div
              className={`text-base font-bold tabular-nums mt-0.5 ${
                brokenRatePct !== null && brokenRatePct >= 35
                  ? 'text-emerald-400'
                  : 'text-amber-400'
              }`}
            >
              {brokenRatePct !== null ? `${brokenRatePct.toFixed(0)}%` : '--'}
            </div>
            {brokenBoards !== null && (
              <div className="text-[9px] text-slate-500 tabular-nums leading-none mt-0.5">
                {brokenBoards}家炸板
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#0b0f19] border border-white/[0.06] px-2 py-2 text-center">
            <div className="text-[10px] text-slate-400">晋级率</div>
            <div
              className={`text-base font-bold tabular-nums mt-0.5 ${
                promotionRatePct !== null && promotionRatePct >= 30
                  ? 'text-red-400'
                  : 'text-slate-200'
              }`}
            >
              {promotionRatePct !== null
                ? `${promotionRatePct.toFixed(0)}%`
                : '--'}
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-white/[0.06] bg-[#111827] px-2.5 py-2">
          <div className="text-[10px] font-semibold text-slate-400">分层晋级率</div>
          <div className="mt-1 flex justify-between gap-1 text-[11px] tabular-nums text-slate-200">
            {['1to2','2to3','3plus'].map((key, i) => <span key={key}>{['1→2','2→3','3→4+'][i]} <b>{market.promotion_tiers?.[key]?.rate == null ? '--' : `${market.promotion_tiers[key].rate}%`}</b></span>)}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.06] bg-[#111827] px-2.5 py-2">
          <div className="text-[10px] font-semibold text-slate-400">昨板溢价 · 跌停拆分</div>
          <div className="mt-1 text-[10px] leading-4 tabular-nums text-slate-200">首板 {market.prev_zt_perf?.first_board_avg_pct == null ? '--' : formatPct(market.prev_zt_perf.first_board_avg_pct)} · 连板 {market.prev_zt_perf?.multi_board_avg_pct == null ? '--' : formatPct(market.prev_zt_perf.multi_board_avg_pct)} · 红盘 {market.prev_zt_perf?.red_rate == null ? '--' : `${(market.prev_zt_perf.red_rate * 100).toFixed(0)}%`} · 大面 {market.prev_zt_perf?.coverage > 0 ? market.prev_zt_perf.big_loss_count : '--'}</div>
          <div className="truncate text-[9px] text-slate-500">高标退潮 {market.limit_down_breakdown?.core_retreat ?? '--'} · 事件/ST {market.limit_down_breakdown?.st_or_event ?? '--'}</div>
        </div>
      </section>

      {/* 5. ETF Radar */}
      {etfRadar.length > 0 && (
        <section className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Radio className="w-3.5 h-3.5 text-red-400" />
              <span>ETF 风向标</span>
            </div>
            <span className="text-[10px] text-slate-500">点击看K线</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {etfRadar.map((etf, idx) => {
              const pct = toNumber(etf.pct_chg);
              const priceVal = etf.price ?? etf.close;
              const starred = etf.code ? isWatchlisted?.(etf.code) : false;
              return (
                <div
                  key={etf.code || etf.name || idx}
                  onClick={() =>
                    onOpenKline?.({
                      code: etf.code,
                      name: etf.name,
                      board_type: 'ETF',
                      close: priceVal,
                      pct_chg: pct,
                      source: 'ETF风向标',
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenKline?.({
                        code: etf.code,
                        name: etf.name,
                        board_type: 'ETF',
                        close: priceVal,
                        pct_chg: pct,
                        source: 'ETF风向标',
                      });
                    }
                  }}
                  className="rounded-xl bg-[#0b0f19] border border-white/[0.06] hover:border-white/15 active:scale-[0.99] p-2.5 cursor-pointer transition-all"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {etf.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleWatchlist?.({
                          code: etf.code,
                          name: etf.name,
                          board_type: 'ETF',
                          source: 'ETF风向标',
                        });
                      }}
                      className="p-0.5 rounded text-slate-400 hover:text-amber-400 shrink-0"
                      aria-label={starred ? '取消自选' : '加入自选'}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          starred ? 'fill-amber-400 text-amber-400' : ''
                        }`}
                      />
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums mt-0.5">
                    <span>{etf.code}</span>
                    <span className="inline-flex items-center gap-0.5 text-red-400/75">
                      <CandlestickChart className="w-2.5 h-2.5" />
                      K线
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mt-1.5">
                    <span className="text-sm font-bold text-slate-200 tabular-nums">
                      {formatNum(priceVal, 3)}
                    </span>
                    <span
                      className={`text-xs font-bold tabular-nums ${getChgTextClass(
                        pct
                      )}`}
                    >
                      {formatPct(pct)}
                    </span>
                  </div>
                  {(etf.role || etf.signal) && (
                    <div className="mt-1.5 text-[10px] text-slate-400 bg-slate-800/70 rounded px-1.5 py-0.5 leading-snug line-clamp-2">
                      {etf.role || etf.signal}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5.5 Domestic & International Major News Preview */}
      {(() => {
        const allNews = Array.isArray(news?.items) ? news.items : [];
        const highNews = allNews.filter((n) => n.importance === 'high');
        const previewNews = (highNews.length > 0 ? highNews : allNews).slice(0, 2);
        if (previewNews.length === 0) return null;
        return (
          <section className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3.5">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Newspaper className="w-3.5 h-3.5 text-red-400" />
                <span>国内外重磅快讯</span>
              </div>
              <button
                type="button"
                onClick={onGoNews}
                className="inline-flex items-center gap-0.5 text-[11px] font-medium text-red-400 hover:text-red-300"
              >
                <span>查看全部</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-2">
              {previewNews.map((item, idx) => {
                const isIntl = item.region === 'international';
                const sent = String(item.sentiment || '').toLowerCase();
                const sentCls =
                  sent === 'bullish'
                    ? 'text-red-400 bg-red-500/15 border-red-500/30'
                    : sent === 'bearish'
                    ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30'
                    : 'text-slate-300 bg-slate-700/60 border-slate-600/50';
                const sentLabel =
                  sent === 'bullish' ? '利好' : sent === 'bearish' ? '利空' : '中性';
                return (
                  <button
                    key={item.id || idx}
                    type="button"
                    onClick={onGoNews}
                    className="w-full text-left rounded-xl bg-[#0b0f19] border border-white/[0.05] hover:border-white/10 p-2.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${
                            isIntl
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                              : 'bg-orange-500/15 text-orange-300 border-orange-500/35'
                          }`}
                        >
                          {isIntl ? '国际' : '国内'}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border font-semibold ${sentCls}`}
                        >
                          {sentLabel}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 tabular-nums">
                        {item.time || '--'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-100 leading-snug line-clamp-2">
                      {item.title}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* 6. Hot vs Cold Sectors (Eastmoney 行业板块 / 概念板块 + Clickable) */}
      {(hotSectors.length > 0 || coldSectors.length > 0) && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#111827] border border-white/[0.07]">
              <button
                type="button"
                onClick={() => setSectorKind('industry')}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                  sectorKind === 'industry'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                行业板块
              </button>
              <button
                type="button"
                onClick={() => setSectorKind('concept')}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                  sectorKind === 'concept'
                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                概念板块
              </button>
            </div>
            <span className="text-[10px] text-slate-500">点击板块看成分股</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {/* Hot Sectors */}
            <div className="rounded-2xl bg-[#111827] border border-red-500/20 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-red-400 mb-2">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>领涨主线</span>
              </div>
              <div className="space-y-1">
                {hotSectors.length === 0 ? (
                  <div className="text-xs text-slate-500">暂无数据</div>
                ) : (
                  hotSectors.map((sec, idx) => (
                    <button
                      key={sec.code || sec.name || idx}
                      type="button"
                      onClick={() =>
                        onSelectSector?.({
                          code: sec.code || '',
                          name: sec.name,
                          pct_chg: sec.pct_chg,
                          initialSort: 'desc',
                        })
                      }
                      className="w-full text-left flex items-center justify-between gap-1 py-1.5 px-1 -mx-1 rounded-lg hover:bg-white/[0.04] active:bg-white/[0.07] border-b border-white/[0.04] last:border-0 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">
                          {sec.name}
                        </div>
                        {(sec.tag || sec.leader || sec.limit_up_count != null) && (
                          <div className="text-[10px] text-red-400/80 truncate">
                            {sec.tag ||
                              [
                                sec.leader ? `领涨 ${sec.leader}` : null,
                                sec.limit_up_count != null
                                  ? `${sec.limit_up_count}涨停`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-xs font-bold text-red-500 tabular-nums">
                          {formatPct(sec.pct_chg)}
                        </span>
                        <ChevronRight className="w-3 h-3 text-slate-600" />
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Cold Sectors */}
            <div className="rounded-2xl bg-[#111827] border border-emerald-500/20 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 mb-2">
                <TrendingDown className="w-3.5 h-3.5" />
                <span>退潮领跌</span>
              </div>
              <div className="space-y-1">
                {coldSectors.length === 0 ? (
                  <div className="text-xs text-slate-500">暂无数据</div>
                ) : (
                  coldSectors.map((sec, idx) => (
                    <button
                      key={sec.code || sec.name || idx}
                      type="button"
                      onClick={() =>
                        onSelectSector?.({
                          code: sec.code || '',
                          name: sec.name,
                          pct_chg: sec.pct_chg,
                          initialSort: 'asc',
                        })
                      }
                      className="w-full text-left flex items-center justify-between gap-1 py-1.5 px-1 -mx-1 rounded-lg hover:bg-white/[0.04] active:bg-white/[0.07] border-b border-white/[0.04] last:border-0 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">
                          {sec.name}
                        </div>
                        {(sec.tag || sec.laggard || sec.limit_down_count != null) && (
                          <div className="text-[10px] text-emerald-400/80 truncate">
                            {sec.tag ||
                              [
                                sec.laggard ? `领跌 ${sec.laggard}` : null,
                                sec.limit_down_count != null
                                  ? `${sec.limit_down_count}跌停`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <span className="text-xs font-bold text-emerald-500 tabular-nums">
                          {formatPct(sec.pct_chg)}
                        </span>
                        <ChevronRight className="w-3 h-3 text-slate-600" />
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
