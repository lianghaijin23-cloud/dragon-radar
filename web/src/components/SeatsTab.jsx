import React, { useState, useMemo } from 'react';
import {
  Search,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  BookOpen,
  Lightbulb,
  X,
} from 'lucide-react';
import { getCampStyle } from '../utils/format';
import { EmptyState } from './EmptyState';

export function SeatsTab({ seatsData, onRetry }) {
  const [query, setQuery] = useState('');
  const [selectedCamp, setSelectedCamp] = useState('ALL');
  const [rulesOpen, setRulesOpen] = useState(false);

  const camps = useMemo(() => {
    const raw = seatsData?.camps;
    if (Array.isArray(raw)) {
      return raw.map((c) => ({
        id: c.id,
        name: c.name || c.label || c.id,
        color: c.color,
        desc: c.desc || c.description || '',
      }));
    }
    if (raw && typeof raw === 'object') {
      return Object.entries(raw).map(([id, c]) => ({
        id,
        name: c?.label || c?.name || id,
        color: c?.color,
        desc: c?.description || c?.desc || '',
      }));
    }
    return [];
  }, [seatsData]);

  const seats = useMemo(
    () => (Array.isArray(seatsData?.seats) ? seatsData.seats : []),
    [seatsData]
  );

  const rules = useMemo(() => {
    if (Array.isArray(seatsData?.four_step_rules)) {
      return seatsData.four_step_rules;
    }
    if (Array.isArray(seatsData?.rules)) {
      return seatsData.rules;
    }
    return [];
  }, [seatsData]);

  const campMap = useMemo(() => {
    const map = {};
    camps.forEach((c) => {
      if (c && c.id) map[c.id] = c;
    });
    return map;
  }, [camps]);

  const filteredSeats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return seats.filter((s) => {
      if (selectedCamp !== 'ALL' && s.camp !== selectedCamp) {
        return false;
      }
      if (!q) return true;
      const kwList = Array.isArray(s.keywords)
        ? s.keywords
        : Array.isArray(s.patterns)
        ? s.patterns
        : [];
      const haystack = [
        s.alias,
        s.camp,
        s.scale,
        s.capital_scale,
        s.habit,
        s.advice,
        s.strategy,
        ...kwList,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [seats, selectedCamp, query]);

  if (!seatsData) {
    return (
      <EmptyState
        title="席位库暂未就绪"
        subtitle="未能读取到 seats.json，请点击刷新或稍后再试。"
        onRetry={onRetry}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Collapsible 战法四步过滤口诀 */}
      <section className="rounded-2xl bg-gradient-to-br from-red-500/15 via-[#111827] to-[#111827] border border-red-500/30 overflow-hidden">
        <button
          type="button"
          onClick={() => setRulesOpen((v) => !v)}
          className="w-full px-3.5 py-3 flex items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-100">
                战法四步过滤口诀
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {seatsData.version
                  ? `游资/量化/机构席位手册 · ${seatsData.version}`
                  : '2026 游资/量化/机构席位手册'}
              </div>
            </div>
          </div>
          {rulesOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {rulesOpen && (
          <div className="px-3.5 pb-3.5 pt-1 border-t border-white/[0.06] space-y-2">
            {rules.length === 0 ? (
              <div className="text-xs text-slate-400">暂无过滤口诀配置</div>
            ) : (
              rules.map((rule, idx) => {
                const isObj = typeof rule === 'object' && rule !== null;
                const title = isObj ? rule.title : null;
                const desc = isObj
                  ? rule.summary || rule.desc || rule.content || rule.text
                  : String(rule);
                const details =
                  isObj && Array.isArray(rule.details) ? rule.details : [];
                return (
                  <div
                    key={idx}
                    className="rounded-xl bg-[#0b0f19]/80 border border-white/[0.06] p-2.5 flex items-start gap-2.5"
                  >
                    <span className="w-5 h-5 rounded-md bg-red-500/20 text-red-400 border border-red-500/35 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {isObj && rule.step ? rule.step : idx + 1}
                    </span>
                    <div className="text-xs leading-relaxed text-slate-200 space-y-1">
                      {title && (
                        <div className="font-bold text-slate-100">{title}</div>
                      )}
                      {desc && <div className="text-slate-300">{desc}</div>}
                      {details.length > 0 && (
                        <ul className="space-y-1 pt-0.5 text-[11px] text-slate-400">
                          {details.map((d, dIdx) => (
                            <li key={dIdx} className="leading-relaxed">
                              • {d}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Search Box */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索游资名、营业部关键词、操盘手法..."
          className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#111827] border border-white/[0.08] text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-red-500/60 transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
            aria-label="清除搜索"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Camp Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setSelectedCamp('ALL')}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 transition-all ${
            selectedCamp === 'ALL'
              ? 'bg-red-500/20 text-red-300 border-red-500/50'
              : 'bg-[#111827] text-slate-400 border-white/[0.07] hover:text-slate-200'
          }`}
        >
          全部 ({seats.length})
        </button>

        {camps.map((camp) => {
          const active = selectedCamp === camp.id;
          const style = getCampStyle(camp.id, camp.color);
          return (
            <button
              key={camp.id}
              type="button"
              onClick={() => setSelectedCamp(camp.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 transition-all ${
                active
                  ? style.pillActive
                  : 'bg-[#111827] text-slate-400 border-white/[0.07] hover:text-slate-200'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
              <span>{camp.name || style.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Camp Description Banner */}
      {selectedCamp !== 'ALL' && campMap[selectedCamp]?.desc && (
        <div className="rounded-xl bg-[#111827] border border-white/[0.06] px-3 py-2 text-[11px] text-slate-300 leading-relaxed flex items-start gap-2">
          <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>{campMap[selectedCamp].desc}</span>
        </div>
      )}

      {/* Seat Cards */}
      {filteredSeats.length === 0 ? (
        <EmptyState
          title="未找到匹配的席位"
          subtitle="试试搜索更短的关键词，例如「拉萨」「量化」「呼家楼」「陈小群」。"
        />
      ) : (
        <div className="space-y-2.5">
          {filteredSeats.map((seat, idx) => {
            const campMeta = campMap[seat.camp];
            const style = getCampStyle(seat.camp, campMeta?.color || seat.color);
            const keywords = Array.isArray(seat.keywords)
              ? seat.keywords
              : Array.isArray(seat.patterns)
              ? seat.patterns
              : [];
            const scaleText = seat.scale || seat.capital_scale;
            const adviceText = seat.advice || seat.strategy;

            return (
              <article
                key={`${seat.id || seat.alias || idx}-${idx}`}
                className="rounded-2xl bg-[#111827] border border-white/[0.06] p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-slate-100">
                      {seat.alias}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${style.badge}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                      {campMeta?.name || style.label}
                    </span>
                  </div>
                  {scaleText && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70 shrink-0">
                      {scaleText}
                    </span>
                  )}
                </div>

                {/* Keywords */}
                {keywords.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {keywords.map((kw, kIdx) => (
                      <span
                        key={`${kw}-${kIdx}`}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[#0b0f19] text-slate-400 border border-white/[0.06]"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                )}

                {/* Habit */}
                {seat.habit && (
                  <div className="text-xs text-slate-300 leading-relaxed">
                    <span className="text-slate-500 font-medium mr-1">
                      手法：
                    </span>
                    {seat.habit}
                  </div>
                )}

                {/* Advice */}
                {adviceText && (
                  <div className="rounded-xl bg-[#0b0f19] border border-white/[0.06] px-2.5 py-2 flex items-start gap-1.5 text-[11px] text-amber-200/90 leading-relaxed">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{adviceText}</span>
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
