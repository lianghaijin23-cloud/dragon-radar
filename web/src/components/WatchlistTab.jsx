import React, { useState, useMemo } from 'react';
import {
  Plus,
  Sparkles,
  Trash2,
  CandlestickChart,
  Star,
  AlertCircle,
} from 'lucide-react';
import {
  formatNum,
  formatPct,
  getChgTextClass,
} from '../utils/format';
import { inferBoardType } from '../hooks/useWatchlist';
import { EmptyState } from './EmptyState';
import {
  resolveStockAttributes,
  RoleBadges,
  ConceptPills,
} from './StockBadges';

export function WatchlistTab({
  watchlist,
  data,
  liveQuotes = {},
  onAdd,
  onAddMany,
  onRemove,
  onOpenKline,
}) {
  const [codeInput, setCodeInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Build unified lookup map from ladders, lhb, etf_radar, klines
  const stockCatalog = useMemo(() => {
    const map = {};

    const kStocks = data?.klines?.stocks || {};
    Object.values(kStocks).forEach((st) => {
      if (!st?.code) return;
      const bars = Array.isArray(st.bars) ? st.bars : [];
      const last = bars.length > 0 ? bars[bars.length - 1] : null;
      map[st.code] = {
        code: st.code,
        name: st.name || st.code,
        board_type: st.board_type,
        close: last?.close,
        pct_chg: last?.pct_chg,
      };
    });

    const etfs = Array.isArray(data?.market?.etf_radar)
      ? data.market.etf_radar
      : [];
    etfs.forEach((e) => {
      if (!e?.code) return;
      map[e.code] = {
        ...(map[e.code] || {}),
        code: e.code,
        name: e.name || map[e.code]?.name || e.code,
        board_type: 'ETF',
        close: e.price ?? e.close ?? map[e.code]?.close,
        pct_chg: e.pct_chg ?? map[e.code]?.pct_chg,
      };
    });

    const ladderGroups = Array.isArray(data?.ladders?.ladders)
      ? data.ladders.ladders
      : [];
    ladderGroups.forEach((grp) => {
      (Array.isArray(grp.stocks) ? grp.stocks : []).forEach((st) => {
        if (!st?.code) return;
        map[st.code] = {
          ...(map[st.code] || {}),
          code: st.code,
          name: st.name || map[st.code]?.name || st.code,
          board_type: st.board_type || map[st.code]?.board_type,
          pct_chg: st.pct_chg ?? map[st.code]?.pct_chg,
        };
      });
    });

    const radar688 = Array.isArray(data?.ladders?.radar_688)
      ? data.ladders.radar_688
      : [];
    radar688.forEach((st) => {
      if (!st?.code) return;
      map[st.code] = {
        ...(map[st.code] || {}),
        code: st.code,
        name: st.name || map[st.code]?.name || st.code,
        board_type: '科创雷达',
        pct_chg: st.pct_chg ?? map[st.code]?.pct_chg,
      };
    });

    const lhbItems = Array.isArray(data?.lhb?.items) ? data.lhb.items : [];
    lhbItems.forEach((st) => {
      if (!st?.code) return;
      map[st.code] = {
        ...(map[st.code] || {}),
        code: st.code,
        name: st.name || map[st.code]?.name || st.code,
        board_type: st.board_type || map[st.code]?.board_type,
        close: st.close ?? map[st.code]?.close,
        pct_chg: st.pct_chg ?? map[st.code]?.pct_chg,
      };
    });

    // Overlay real-time Tencent quotes (including manually added custom stocks!)
    Object.entries(liveQuotes || {}).forEach(([code, q]) => {
      if (!code || !q) return;
      map[code] = {
        ...(map[code] || {}),
        code,
        name: map[code]?.name || q.name || code,
        board_type: map[code]?.board_type || inferBoardType(code),
        close: q.price,
        pct_chg: q.pctChg ?? map[code]?.pct_chg,
      };
    });

    return map;
  }, [data, liveQuotes]);

  const sGradeItems = useMemo(() => {
    const items = Array.isArray(data?.lhb?.items) ? data.lhb.items : [];
    return items.filter(
      (i) => String(i.grade || '').toUpperCase() === 'S'
    );
  }, [data]);

  const handleManualAdd = (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const cleanCode = codeInput.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('请输入 6 位数字股票或 ETF 代码');
      return;
    }

    const found = stockCatalog[cleanCode];
    const finalName = nameInput.trim() || found?.name || cleanCode;
    const finalBoard = cleanCode.startsWith('688')
      ? '科创雷达'
      : inferBoardType(cleanCode, found?.board_type);

    const added = onAdd({
      code: cleanCode,
      name: finalName,
      board_type: finalBoard,
      source: cleanCode.startsWith('688') ? '科创观察' : '手动添加',
    });

    if (added) {
      setNotice(`已加入自选：${finalName} (${cleanCode})`);
      setCodeInput('');
      setNameInput('');
    } else {
      setNotice(`${finalName} (${cleanCode}) 已在自选列表中`);
    }
  };

  const handleQuickAddS = () => {
    setError('');
    if (sGradeItems.length === 0) {
      setNotice('今日暂无 S 级龙虎榜标的');
      return;
    }
    const addedCount = onAddMany(
      sGradeItems.map((st) => ({
        code: st.code,
        name: st.name,
        board_type: st.code?.startsWith('688')
          ? '科创雷达'
          : st.board_type,
        source: '今日S级',
      }))
    );
    if (addedCount > 0) {
      setNotice(`已一键加入 ${addedCount} 只今日 S 级标的`);
    } else {
      setNotice('今日 S 级标的已全部在自选中');
    }
  };

  return (
    <div className="space-y-3">
      {/* Add Stock Form Card */}
      <section className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400/20" />
            <span className="text-xs font-bold text-slate-100">
              我的自选股 ({watchlist.length})
            </span>
          </div>
          <button
            type="button"
            onClick={handleQuickAddS}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 active:scale-95 text-red-300 border border-red-500/35 text-[11px] font-semibold transition-all"
          >
            <Sparkles className="w-3 h-3" />
            <span>一键加入今日S级</span>
          </button>
        </div>

        <form onSubmit={handleManualAdd} className="flex items-center gap-1.5">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={codeInput}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCodeInput(v);
              if (error) setError('');
              if (v.length === 6 && stockCatalog[v]?.name && !nameInput) {
                setNameInput(stockCatalog[v].name);
              }
            }}
            placeholder="6位代码"
            className="w-24 px-2.5 py-2 rounded-xl bg-[#0b0f19] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 tabular-nums focus:outline-none focus:border-red-500/70"
          />
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="名称（可选，自动识别）"
            className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-[#0b0f19] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-red-500/70"
          />
          <button
            type="submit"
            className="h-[34px] px-3 rounded-xl bg-red-600 hover:bg-red-500 active:scale-95 text-white text-xs font-semibold flex items-center gap-1 shrink-0 transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>添加</span>
          </button>
        </form>

        {error && (
          <div className="flex items-center gap-1 text-[11px] text-red-400">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && !error && (
          <div className="text-[11px] text-emerald-400">{notice}</div>
        )}
      </section>

      {/* Watchlist Rows */}
      {watchlist.length === 0 ? (
        <EmptyState
          title="自选列表为空"
          subtitle="在上方输入 6 位代码添加，或在「梯队」「龙虎榜」「情绪」点击星标收藏。"
        />
      ) : (
        <section className="rounded-2xl bg-[#111827] border border-white/[0.06] overflow-hidden">
          <div className="px-3.5 py-2 bg-[#151d2f]/70 border-b border-white/[0.06] flex items-center justify-between text-[10px] text-slate-400">
            <span>标的（点击查看 K线 / VOL / MACD）</span>
            <span>最新 / 涨跌</span>
          </div>
          <div className="divide-y divide-white/[0.05]">
            {watchlist.map((item) => {
              const live = stockCatalog[item.code] || {};
              const name =
                item.name && item.name !== item.code
                  ? item.name
                  : live.name || item.code;
              const boardType = item.code.startsWith('688')
                ? '科创雷达'
                : item.board_type || live.board_type || inferBoardType(item.code);
              const closeVal = live.close;
              const pctVal = live.pct_chg;
              const isEtf = boardType === 'ETF';
              const attrs = resolveStockAttributes(
                { code: item.code, ...live },
                data?.stockProfiles
              );

              return (
                <div
                  key={item.code}
                  onClick={() =>
                    onOpenKline?.({
                      code: item.code,
                      name,
                      board_type: boardType,
                      close: closeVal,
                      pct_chg: pctVal,
                      source: item.source,
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenKline?.({
                        code: item.code,
                        name,
                        board_type: boardType,
                        close: closeVal,
                        pct_chg: pctVal,
                        source: item.source,
                      });
                    }
                  }}
                  className="px-3.5 py-3 flex items-center justify-between gap-2 hover:bg-white/[0.02] active:bg-white/[0.04] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-bold text-slate-100 truncate">
                        {name}
                      </span>
                      <RoleBadges roles={attrs.roles} />
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${
                          boardType === '科创雷达'
                            ? 'bg-purple-500/15 text-purple-300 border-purple-500/35'
                            : isEtf
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
                            : 'bg-slate-800 text-slate-300 border-slate-700/70'
                        }`}
                      >
                        {boardType}
                      </span>
                    </div>
                    {attrs.concepts.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap mt-1">
                        <ConceptPills concepts={attrs.concepts} max={2} />
                      </div>
                    )}
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                      <span className="tabular-nums">{item.code}</span>
                      {item.source && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#0b0f19] text-slate-400 border border-white/[0.06]">
                          {item.source}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-red-400/80">
                        <CandlestickChart className="w-3 h-3" />
                        K线
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right tabular-nums">
                      <div
                        className={`text-sm font-bold ${getChgTextClass(
                          pctVal
                        )}`}
                      >
                        {closeVal != null
                          ? formatNum(closeVal, isEtf ? 3 : 2)
                          : '--'}
                      </div>
                      <div
                        className={`text-xs font-semibold ${getChgTextClass(
                          pctVal
                        )}`}
                      >
                        {formatPct(pctVal)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(item.code);
                      }}
                      className="w-7 h-7 rounded-lg bg-slate-800/70 hover:bg-red-500/20 text-slate-400 hover:text-red-400 flex items-center justify-center transition-colors"
                      aria-label={`移除 ${name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
