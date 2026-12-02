import React, { useState, useMemo } from 'react';
import {
  Globe,
  Flag,
  Flame,
  Clock,
  ChevronDown,
  ChevronUp,
  Newspaper,
} from 'lucide-react';
import { EmptyState } from './EmptyState';

function getSentimentStyle(sentiment) {
  const s = String(sentiment || '').toLowerCase();
  if (s === 'bullish' || s === 'positive' || s === '利好') {
    return {
      label: '利好',
      cls: 'bg-red-500/15 text-red-400 border-red-500/35',
    };
  }
  if (s === 'bearish' || s === 'negative' || s === '利空') {
    return {
      label: '利空',
      cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35',
    };
  }
  return {
    label: '中性',
    cls: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  };
}

function getRegionStyle(region) {
  const r = String(region || '').toLowerCase();
  if (r === 'international' || r === 'global' || r === 'overseas' || r === '国际') {
    return {
      label: '国际',
      cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
      Icon: Globe,
    };
  }
  return {
    label: '国内',
    cls: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    Icon: Flag,
  };
}

export function NewsTab({ news, onRetry }) {
  const [filter, setFilter] = useState('ALL');
  const [expandedMap, setExpandedMap] = useState({});

  const items = useMemo(
    () => (Array.isArray(news?.items) ? news.items : []),
    [news]
  );

  const counts = useMemo(() => {
    let domestic = 0;
    let international = 0;
    let high = 0;
    items.forEach((it) => {
      if (it.region === 'international') international += 1;
      else domestic += 1;
      if (it.importance === 'high') high += 1;
    });
    return { total: items.length, domestic, international, high };
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (filter === 'DOMESTIC') return it.region !== 'international';
      if (filter === 'INTERNATIONAL') return it.region === 'international';
      if (filter === 'HIGH') return it.importance === 'high';
      return true;
    });
  }, [items, filter]);

  if (!news) {
    return (
      <EmptyState
        title="国内外要闻暂未就绪"
        subtitle="未能读取到 news.json，请点击刷新或稍后再试。"
        onRetry={onRetry}
      />
    );
  }

  const toggleExpand = (id) => {
    setExpandedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-3">
      {/* Header Summary */}
      <div className="rounded-2xl bg-[#111827] border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
            <Newspaper className="w-3.5 h-3.5 text-red-400" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-100">
              国内外重磅财经要闻
            </div>
            <div className="text-[10px] text-slate-400 tabular-nums">
              国内 {counts.domestic} · 国际 {counts.international} · 重磅 {counts.high}
            </div>
          </div>
        </div>
        {news.updated_at && (
          <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
            {String(news.updated_at).slice(5, 16).replace('T', ' ')}
          </span>
        )}
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {[
          { id: 'ALL', label: `全部 (${counts.total})` },
          { id: 'DOMESTIC', label: `国内重磅 (${counts.domestic})` },
          { id: 'INTERNATIONAL', label: `国际要闻 (${counts.international})` },
          { id: 'HIGH', label: `仅看重磅 (${counts.high})` },
        ].map((pill) => {
          const active = filter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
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
      </div>

      {/* News List */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title="当前筛选下暂无要闻"
          subtitle="可切换至「全部」查看最新国内外财经快讯。"
        />
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item, idx) => {
            const key = item.id || `${idx}-${item.title}`;
            const expanded = Boolean(expandedMap[key]);
            const regionStyle = getRegionStyle(item.region);
            const sentStyle = getSentimentStyle(item.sentiment);
            const isHigh = item.importance === 'high';
            const sectors = Array.isArray(item.sectors) ? item.sectors : [];
            const RegionIcon = regionStyle.Icon;

            return (
              <article
                key={key}
                className={`rounded-2xl bg-[#111827] border p-3.5 transition-colors ${
                  isHigh ? 'border-red-500/25' : 'border-white/[0.06]'
                }`}
              >
                {/* Badges Row */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${regionStyle.cls}`}
                    >
                      <RegionIcon className="w-2.5 h-2.5" />
                      {regionStyle.label}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${sentStyle.cls}`}
                    >
                      {sentStyle.label}
                    </span>
                    {isHigh && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 text-[10px] font-bold">
                        <Flame className="w-2.5 h-2.5" />
                        重磅
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 tabular-nums shrink-0">
                    <Clock className="w-3 h-3" />
                    <span>{item.time || '--'}</span>
                  </div>
                </div>

                {/* Title */}
                <button
                  type="button"
                  onClick={() => toggleExpand(key)}
                  className="w-full text-left"
                >
                  <h3 className="text-[13px] font-bold text-slate-100 leading-snug">
                    {item.title}
                  </h3>

                  {/* Summary */}
                  {item.summary && (
                    <p
                      className={`text-xs text-slate-300/90 mt-1.5 leading-relaxed ${
                        expanded ? '' : 'line-clamp-2'
                      }`}
                    >
                      {item.summary}
                    </p>
                  )}
                </button>

                {/* Bottom Sectors + Source + Expand Cue */}
                <div className="mt-2.5 pt-2 border-t border-white/[0.05] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-wrap min-w-0">
                    {sectors.map((sec, sIdx) => (
                      <span
                        key={`${sec}-${sIdx}`}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[#0b0f19] text-slate-300 border border-white/[0.07]"
                      >
                        {sec}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[10px] text-slate-500">
                    {item.source && <span>{item.source}</span>}
                    {item.summary && item.summary.length > 48 && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(key)}
                        className="inline-flex items-center text-slate-400 hover:text-slate-200"
                        aria-label={expanded ? '收起摘要' : '展开摘要'}
                      >
                        {expanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
