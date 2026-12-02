import React from 'react';
import { Activity, Layers, Award, Newspaper, Star } from 'lucide-react';

const TABS = [
  { id: 'market', label: '情绪', icon: Activity },
  { id: 'ladders', label: '梯队', icon: Layers },
  { id: 'lhb', label: '龙虎榜', icon: Award },
  { id: 'news', label: '要闻', icon: Newspaper },
  { id: 'watchlist', label: '自选', icon: Star },
];

export function BottomNav({ activeTab, onChange, badges = {} }) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-[#0b0f19]/95 backdrop-blur-md border-t border-white/[0.08] safe-bottom">
      <div className="max-w-lg mx-auto grid grid-cols-5 h-14">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          const badgeCount = badges[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-red-500' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <span className="absolute top-0 w-7 h-0.5 rounded-full bg-red-500" />
              )}
              <div className="relative">
                <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.8} />
                {badgeCount > 0 && (
                  <span className="absolute -top-1 -right-2.5 min-w-[15px] h-3.5 px-1 rounded-full bg-red-500 text-[9px] font-bold text-white flex items-center justify-center tabular-nums">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium leading-none">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
