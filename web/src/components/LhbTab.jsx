import { useMemo, useState } from 'react';
import { CandlestickChart, ChevronDown, Search, Star } from 'lucide-react';
import {
  formatNum,
  formatPct,
  formatWan,
  formatYi,
  getAnchorType,
  getCampStyle,
  isStockNonTradable,
  toNumber,
} from '../utils/format';
import { getShanghaiDateInfo } from '../utils/liveQuotes';
import { EmptyState } from './EmptyState';
import { resolveStockAttributes } from './StockBadges';

const VIEWS = [
  ['focus', '核心精选'],
  ['institution', '机构/北向'],
  ['youzi', '游资热点'],
  ['all', '全部榜单'],
];

const GRADES = {
  S: 'bg-red-500/15 text-red-400',
  A: 'bg-amber-500/15 text-amber-300',
  C: 'bg-slate-700/60 text-slate-300',
};

const FOCUS_SIZE = 10;
const NET_COLUMN = 'w-[59px] shrink-0 text-right min-[375px]:w-[72px] min-[430px]:w-[82px]';
const QUOTE_COLUMN = 'w-[60px] shrink-0 text-right min-[375px]:w-[76px] min-[430px]:w-[78px]';
const ACTION_WIDTH = 'w-[54px] shrink-0';
const ACTION_BUTTON = 'grid h-6 w-6 place-items-center rounded text-slate-400 hover:bg-white/5 hover:text-slate-200';

function asList(value) {
  return Array.isArray(value) ? value : [];
}

function amountColor(value) {
  if (value === null) return 'text-slate-400';
  return value < 0 ? 'text-[#10b981]' : 'text-[#ef4444]';
}

function institutionalSeat(seat) {
  return (
    seat.camp === 'institution' ||
    seat.camp === 'northbound' ||
    /机构专用|股通|北向/.test(`${seat.name || ''} ${seat.alias || ''}`)
  );
}

function describeStock(item, index, stockProfiles) {
  const buySeats = asList(item.buy_seats);
  const sellSeats = asList(item.sell_seats);
  const seats = [...buySeats, ...sellSeats];
  const hasInstitutionBuy = buySeats.some(institutionalSeat);
  const instNetWan = seats
    .filter(institutionalSeat)
    .reduce((total, seat) => total + (toNumber(seat.net_wan) ?? 0), 0);
  const patternSeat = buySeats.find((seat) => seat.camp === 'pattern');
  const emotionSeat = buySeats.find((seat) => seat.camp === 'emotion');
  const youziSeat = patternSeat ?? emotionSeat;
  const { concepts, themes, subChain } = resolveStockAttributes(item, stockProfiles);
  const tags = asList(item.tags);
  const lhbDayPct = toNumber(item.lhb_pct_chg ?? item.pct_chg);
  const severeSelloff = (lhbDayPct !== null && lhbDayPct <= -9) || tags.includes('机构砸盘');
  const hasInstitutionSupport = hasInstitutionBuy && instNetWan > 0;
  const youziLabel = patternSeat ? '格局游资' : emotionSeat ? '情绪游资' : '';
  const capital = hasInstitutionSupport
    ? `机构${formatWan(instNetWan, true)}`
    : youziSeat?.alias || youziLabel;
  const context = (hasInstitutionSupport && youziLabel) || (concepts[0] ?? themes[0] ?? subChain);
  const searchText = [
    item.name,
    item.code,
    item.sector,
    ...concepts,
    ...themes,
    subChain,
    ...tags,
    ...seats.flatMap((seat) => [
      seat.name,
      seat.alias,
      institutionalSeat(seat) ? '机构' : getCampStyle(seat.camp, seat.color).label,
      seat.camp === 'northbound' || /北向|股通/.test(`${seat.name || ''} ${seat.alias || ''}`) ? '北向 股通' : '',
    ]),
  ].join(' ').toLowerCase();

  return {
    item,
    key: `${item.code || 'stock'}-${index}`,
    grade: String(item.grade || '').trim().toUpperCase(),
    netBuy: toNumber(item.net_buy_wan),
    netRatio: toNumber(item.net_buy_ratio),
    untradable: isStockNonTradable(item),
    hasInstitutionBuy,
    instNetWan,
    youziSeat,
    severeSelloff,
    focusScore: Number(hasInstitutionSupport && Boolean(patternSeat)) -
      Number(Boolean(item.quant_warning)),
    capitalSummary: [...new Set([capital, context].filter(Boolean))].join(' · '),
    searchText,
    lhbDayPct,
  };
}

function descending(a, b) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

function rankNetBuy(a, b) {
  return descending(a.netBuy, b.netBuy);
}

function buildViews(rows) {
  const ranked = rows
    .filter((row) => row.grade === 'S' || (
      row.grade === 'A' && row.netBuy > 0 && !row.severeSelloff
    ))
    .sort((a, b) =>
      Number(b.grade === 'S') - Number(a.grade === 'S') ||
      b.focusScore - a.focusScore ||
      rankNetBuy(a, b)
    );
  const focus = ranked.length
    ? ranked.slice(0, FOCUS_SIZE)
    : rows.filter((row) => row.netBuy > 0).sort(rankNetBuy).slice(0, FOCUS_SIZE);

  return {
    focus,
    institution: rows
      .filter((row) => row.hasInstitutionBuy && row.instNetWan > 0)
      .sort((a, b) => descending(a.instNetWan, b.instNetWan)),
    youzi: rows.filter((row) => row.youziSeat).sort(rankNetBuy),
    all: [...rows].sort(rankNetBuy),
  };
}

function SeatTable({ title, seats, buySide }) {
  return (
    <div>
      <div className="flex items-center justify-between py-1">
        <span className={`font-semibold ${buySide ? 'text-red-400' : 'text-emerald-400'}`}>
          {title}
        </span>
        <span className="text-[10px] text-slate-400">净额 · 买 / 卖</span>
      </div>
      {seats.length === 0 ? (
        <div className="py-1 text-slate-400">暂无席位明细</div>
      ) : (
        <div className="divide-y divide-white/[0.05]">
          {seats.slice(0, 5).map((seat, i) => {
            const camp = getCampStyle(seat.camp, seat.color);
            const name = seat.name || '未知营业部';
            const shortName = name
              .replace(/股份有限公司|有限责任公司/g, '')
              .replace(/证券营业部$/, '') || name;
            const label = seat.alias || camp.label;
            const net = toNumber(seat.net_wan);

            return (
              <div key={`${name}-${i}`} className="flex min-h-[26px] items-center gap-1.5 py-1">
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${camp.dot}`} />
                  <span title={label} className={`max-w-[64px] shrink-0 truncate rounded px-1 text-[9.5px] leading-4 ${camp.badge}`}>
                    {label}
                  </span>
                  <span title={name} className="min-w-0 truncate text-slate-300">{shortName}</span>
                </div>
                <div className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap tabular-nums">
                  <span className={`font-bold ${amountColor(net)}`}>{formatWan(net, true)}</span>
                  <span className="text-[10px] text-slate-400">
                    {formatWan(seat.buy_wan)} / {formatWan(seat.sell_wan)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StockRow({ row, quote, historical, expanded, onExpand, isWatchlisted, onToggleWatchlist, onOpenKline }) {
  const { item, grade, netBuy, netRatio, capitalSummary, untradable, lhbDayPct } = row;
  const anchor = getAnchorType(item.code);
  const anchorLabel = untradable && anchor.isAnchor ? anchor.label.replace(/点$/, '') : '';
  const reasons = asList(item.grade_reasons).join(' · ');
  const starred = Boolean(item.code && isWatchlisted?.(item.code));
  const price = toNumber(quote.price);
  const historicalPct = historical && quote.hasTodayPct && lhbDayPct !== null
    ? `榜${formatPct(lhbDayPct, Number.isInteger(lhbDayPct) ? 0 : 1)}`
    : '';
  const priceLabel = price === null ? '' : `¥${historicalPct ? price : formatNum(price, 2)}`;
  const priceText = [priceLabel, historicalPct].filter(Boolean).join(' ');
  const ratioText = netRatio === null ? '' : `占${formatPct(netRatio, 1, false)}`;
  const turnoverText = toNumber(item.turnover_yi) === null ? '' : `额${formatYi(item.turnover_yi)}`;
  const stock = {
    code: item.code,
    name: item.name,
    board_type: item.board_type,
    source: `${grade}级龙虎榜`,
  };
  const openKline = () => onOpenKline?.({ ...stock, close: quote.price, pct_chg: quote.pct });
  const drawerId = `lhb-seats-${row.key}`;
  const starLabel = starred ? '移除自选' : '加入自选';
  const expandLabel = expanded ? '收起席位' : '展开席位';

  return (
    <article>
      <div onClick={openKline} className="flex min-h-[54px] cursor-pointer items-stretch px-2 hover:bg-white/[0.03]">
        <button type="button" aria-label={`${item.name}分时/K线`} className="flex min-w-0 flex-1 items-center gap-1.5 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-1px] focus-visible:outline-slate-400">
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
              <span className={`grid h-4 w-4 shrink-0 place-items-center rounded text-[10px] font-black ${GRADES[grade] || GRADES.C}`}>{grade || '-'}</span>
              <span title={item.name} className="min-w-0 truncate text-[13px] font-semibold text-slate-100">{item.name}</span>
              <span className="shrink-0 text-[10px] text-slate-400">{item.code}</span>
              {anchorLabel ? (
                <span className="hidden shrink-0 rounded bg-slate-700/60 px-0.5 text-[9px] text-slate-300 min-[375px]:inline">{anchorLabel}</span>
              ) : item.quant_warning && (
                <span title="量化席位占比较高" className="shrink-0 rounded bg-purple-500/15 px-0.5 text-[9px] text-purple-300">量</span>
              )}
            </span>
            <span title={capitalSummary} className="mt-0.5 block truncate text-[10px] text-slate-400">{capitalSummary || '—'}</span>
          </span>
          <span className={NET_COLUMN}>
            <span className={`block whitespace-nowrap text-[12px] font-bold ${amountColor(netBuy)}`}>{formatWan(netBuy, true)}</span>
            <span title={[ratioText, turnoverText].filter(Boolean).join(' · ')} className="block truncate text-[10px] text-slate-400">{ratioText || turnoverText || '—'}</span>
          </span>
          <span className={QUOTE_COLUMN}>
            <span className={`block whitespace-nowrap text-[12px] font-bold ${quote.pctValue ? amountColor(quote.pctValue) : 'text-slate-400'}`}>
              {historical && quote.hasTodayPct ? '今 ' : ''}{formatPct(quote.pct)}
            </span>
            <span title={priceText} className="block truncate text-[10px] text-slate-400">{priceText || '—'}</span>
          </span>
        </button>
        <div className={`flex items-center gap-0.5 pl-1 ${ACTION_WIDTH}`}>
          <button
            type="button"
            title={starLabel}
            aria-label={`${item.name}自选`}
            aria-pressed={starred}
            className={ACTION_BUTTON}
            onClick={(event) => {
              event.stopPropagation();
              onToggleWatchlist?.(stock);
            }}
          >
            <Star className={`h-3.5 w-3.5 ${starred ? 'fill-amber-400 text-amber-400' : ''}`} />
          </button>
          <button
            type="button"
            title={expandLabel}
            aria-label={`${expandLabel} · ${item.name}`}
            aria-expanded={expanded}
            aria-controls={expanded ? drawerId : undefined}
            className={ACTION_BUTTON}
            onClick={(event) => {
              event.stopPropagation();
              onExpand();
            }}
          >
            <ChevronDown className={`h-3.5 w-3.5 ${expanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {expanded && (
        <div id={drawerId} className="space-y-1 border-t border-white/[0.05] bg-[#0b101c] px-3 py-2.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <div title={reasons} className="min-w-0 truncate text-slate-300">{reasons || '暂无评级说明'}</div>
            <button type="button" onClick={openKline} className="flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-red-300 hover:bg-red-500/10">
              <CandlestickChart className="h-3 w-3" />
              分时/K线
            </button>
          </div>
          {item.quant_warning && <div className="text-purple-300">量化席位集中，留意次日早盘波动</div>}
          {item.expectation_calibration && <div className="flex items-center gap-2 text-slate-400"><span>{item.expectation_calibration}</span>{item.stricter_open_gate && <span className="rounded border border-amber-400/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">严控开盘承接</span>}</div>}
          <SeatTable title="买入前五" seats={asList(item.buy_seats)} buySide />
          <SeatTable title="卖出前五" seats={asList(item.sell_seats)} />
        </div>
      )}
    </article>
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
  const [view, setView] = useState('focus');
  const [gradeFilter, setGradeFilter] = useState('');
  const [sort, setSort] = useState('net');
  const [tradableOnly, setTradableOnly] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState(null);

  const isHistorical = Boolean(lhb?.trade_date && lhb.trade_date !== getShanghaiDateInfo().dateStr);
  const rows = useMemo(
    () => asList(lhb?.items).map((item, i) => describeStock(item, i, stockProfiles)),
    [lhb?.items, stockProfiles]
  );
  const viewRows = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = rows.filter((row) =>
      (!tradableOnly || !row.untradable) && terms.every((term) => row.searchText.includes(term))
    );
    return buildViews(matching);
  }, [rows, tradableOnly, query]);
  const summary = lhb?.summary;
  const gradeCounts = {
    S: summary?.s_count ?? rows.filter((row) => row.grade === 'S').length,
    A: summary?.a_count ?? rows.filter((row) => row.grade === 'A').length,
    C: summary?.c_count ?? rows.filter((row) => row.grade === 'C').length,
  };

  const visibleRows = viewRows[view]
    .filter((row) => view !== 'all' || !gradeFilter || row.grade === gradeFilter)
    .map((row) => {
      const { item } = row;
      const live = liveQuotes?.[item.code];
      const livePct = toNumber(live?.pctChg) ?? toNumber(item.live_pct_chg);
      const pct = livePct ?? item.pct_chg ?? item.lhb_pct_chg;
      return {
        row,
        quote: {
          pct,
          pctValue: toNumber(pct),
          hasTodayPct: livePct !== null,
          price: live?.price ?? item.live_price ?? item.close,
        },
      };
    });
  if (sort === 'pct') {
    visibleRows.sort((a, b) => descending(a.quote.pctValue, b.quote.pctValue));
  } else if (sort === 'ratio') {
    visibleRows.sort((a, b) => descending(a.row.netRatio, b.row.netRatio));
  }

  if (!lhb) {
    return (
      <EmptyState
        title="龙虎榜数据暂未就绪"
        subtitle="未能读取到 lhb.json，盘后龙虎榜数据通常于 17:00 后更新。"
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="space-y-1.5 bg-[#0b0f19] tabular-nums">
      <div role="group" aria-label="龙虎榜视图" className="grid grid-cols-4 rounded-lg border border-white/[0.06] bg-[#111827]">
        {VIEWS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => {
              setView(id);
              setGradeFilter('');
              setSort('net');
            }}
            className={`min-h-[34px] whitespace-nowrap rounded-t-md border-b-2 px-0.5 text-[11px] font-semibold ${view === id
              ? 'border-red-500 bg-red-500/[0.08] text-red-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'}`}
          >
            {label}
            {id === 'focus' && <span className="ml-1 rounded bg-white/[0.07] px-0.5 text-[10px]">{viewRows.focus.length}</span>}
          </button>
        ))}
      </div>

      <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-[11px]">
        <div className="flex items-center gap-1 whitespace-nowrap">
          <span className="text-slate-400">{lhb.trade_date?.slice(5) || '--'} · {summary?.total ?? rows.length}只</span>
          {Object.entries(gradeCounts).map(([grade, count]) => {
            const active = view === 'all' && gradeFilter === grade;
            return (
              <button
                key={grade}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setView('all');
                  setGradeFilter(active ? '' : grade);
                }}
                className={`rounded px-1 py-0.5 text-[10px] font-semibold ${GRADES[grade]} ${active ? 'ring-1 ring-current' : ''}`}
              >
                {grade}{count}
              </button>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-1 whitespace-nowrap">
          <label className="relative text-slate-300">
            <select
              aria-label="榜单排序"
              title={sort === 'net' && view === 'focus' ? '精选优先级：评级、机构与格局游资共振、量化警示、净买额' : undefined}
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="h-6 appearance-none rounded border border-white/[0.08] bg-[#111827] pl-1 pr-3.5 text-[11px]"
            >
              <option value="net">净买</option>
              <option value="pct">今日涨幅</option>
              <option value="ratio">占比</option>
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-0.5 top-1/2 h-2.5 w-2.5 -translate-y-1/2" />
          </label>
          <button
            type="button"
            aria-pressed={tradableOnly}
            onClick={() => setTradableOnly((value) => !value)}
            className={`h-6 rounded border px-1 ${tradableOnly
              ? 'border-red-500/40 bg-red-500/10 text-red-300'
              : 'border-white/[0.08] bg-[#111827] text-slate-300'}`}
          >
            仅主板
          </button>
          <button
            type="button"
            aria-label="搜索龙虎榜"
            title="搜索龙虎榜"
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen(!searchOpen);
              if (searchOpen) setQuery('');
            }}
            className={ACTION_BUTTON}
          >
            <Search className={`h-3.5 w-3.5 ${searchOpen ? 'text-red-300' : ''}`} />
          </button>
        </div>
      </div>
      <div className="px-1 text-[10px] leading-3 text-slate-500">盘面共识为主 · 席位作次日预期校准，开盘走弱即失效</div>
      {searchOpen && (
        <input
          autoFocus
          type="search"
          aria-label="搜索股票、概念或席位"
          placeholder="股票 / 代码 / 概念 / 席位"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-7 w-full rounded border border-white/10 bg-[#111827] px-2 text-[11px] text-slate-200 placeholder:text-slate-400"
        />
      )}

      {visibleRows.length === 0 ? (
        <EmptyState title="没有符合条件的龙虎榜标的" />
      ) : (
        <section aria-label="龙虎榜标的" className="divide-y divide-white/[0.05] overflow-hidden rounded-xl border border-white/[0.06] bg-[#111827]">
          <div className="flex items-center gap-1.5 px-2 py-1.5 text-[10px] text-slate-400">
            <span className="min-w-0 flex-1">标的 / 资金特征</span>
            <span className={NET_COLUMN}>龙虎榜净买</span>
            <span className={QUOTE_COLUMN}>当日涨跌</span>
            <span aria-hidden="true" className="-ml-1.5 w-[54px] shrink-0" />
          </div>
          {visibleRows.map(({ row, quote }) => (
            <StockRow
              key={row.key}
              row={row}
              quote={quote}
              historical={isHistorical}
              expanded={expandedKey === row.key}
              onExpand={() => setExpandedKey((key) => key === row.key ? null : row.key)}
              isWatchlisted={isWatchlisted}
              onToggleWatchlist={onToggleWatchlist}
              onOpenKline={onOpenKline}
            />
          ))}
        </section>
      )}
    </div>
  );
}
