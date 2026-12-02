import React from 'react';
import { RefreshCw, Inbox } from 'lucide-react';

export function LoadingSkeleton() {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="h-28 rounded-2xl bg-[#111827] border border-white/[0.05]" />
      <div className="grid grid-cols-3 gap-2">
        <div className="h-20 rounded-xl bg-[#111827] border border-white/[0.05]" />
        <div className="h-20 rounded-xl bg-[#111827] border border-white/[0.05]" />
        <div className="h-20 rounded-xl bg-[#111827] border border-white/[0.05]" />
      </div>
      <div className="h-32 rounded-2xl bg-[#111827] border border-white/[0.05]" />
      <div className="h-36 rounded-2xl bg-[#111827] border border-white/[0.05]" />
    </div>
  );
}

export function EmptyState({ title = '暂无数据', subtitle, onRetry }) {
  return (
    <div className="rounded-2xl bg-[#111827] border border-white/[0.06] p-8 text-center">
      <div className="w-11 h-11 rounded-2xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center mx-auto mb-3">
        <Inbox className="w-5 h-5 text-slate-400" />
      </div>
      <div className="text-sm font-semibold text-slate-200">{title}</div>
      {subtitle && (
        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
          {subtitle}
        </p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>重新加载</span>
        </button>
      )}
    </div>
  );
}
