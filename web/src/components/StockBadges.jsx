import React from 'react';
import { Crown, Flame } from 'lucide-react';

const ROLE_STYLES = {
  情绪龙头: {
    cls: 'bg-gradient-to-r from-red-500/30 to-amber-500/25 text-red-200 border-red-400/55 font-bold',
    icon: 'crown',
  },
  板块龙头: {
    cls: 'bg-rose-500/20 text-rose-300 border-rose-500/45 font-semibold',
    icon: 'flame',
  },
  行业龙头: {
    cls: 'bg-amber-500/20 text-amber-300 border-amber-500/45 font-semibold',
    icon: null,
  },
  容量中军: {
    cls: 'bg-sky-500/20 text-sky-300 border-sky-500/45 font-semibold',
    icon: null,
  },
  跟风: {
    cls: 'bg-slate-700/60 text-slate-400 border-slate-600/40 font-medium',
    icon: null,
  },
};

const WATCH_TYPE_STYLES = {
  主动绕异动: 'bg-purple-500/20 text-purple-300 border-purple-500/45',
  断板反包观察: 'bg-amber-500/20 text-amber-300 border-amber-500/45',
  炸板强承接: 'bg-sky-500/20 text-sky-300 border-sky-500/45',
  趋势断板承接: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45',
};

export function getStockProfile(stockProfiles, code) {
  if (!stockProfiles || !code) return null;
  const clean = String(code).trim();
  const map = stockProfiles.stocks || stockProfiles.profiles || stockProfiles;
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    return map[clean] || null;
  }
  return null;
}

export function resolveStockAttributes(stock, stockProfiles) {
  const profile = getStockProfile(stockProfiles, stock?.code);
  const roles =
    Array.isArray(stock?.roles) && stock.roles.length > 0
      ? stock.roles
      : Array.isArray(profile?.roles)
      ? profile.roles
      : [];

  let concepts =
    Array.isArray(stock?.concepts) && stock.concepts.length > 0
      ? stock.concepts
      : Array.isArray(profile?.concepts) && profile.concepts.length > 0
      ? profile.concepts
      : [];

  if (concepts.length === 0 && stock?.sector) {
    concepts = String(stock.sector)
      .split(/[\/、,，]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  const themes =
    Array.isArray(stock?.themes) && stock.themes.length > 0
      ? stock.themes
      : Array.isArray(profile?.themes)
      ? profile.themes
      : [];

  return { roles, concepts, themes };
}

export function getRolePriority(roles, boards = 0) {
  const list = Array.isArray(roles) ? roles : [];
  if (list.includes('情绪龙头')) return 100 + boards;
  if (list.includes('板块龙头')) return 80 + boards;
  if (list.includes('行业龙头')) return 60 + boards;
  if (list.includes('容量中军')) return 50 + boards;
  if (boards >= 2) return 30 + boards;
  if (list.includes('跟风')) return 5 + boards;
  return 15 + boards;
}

export function RoleBadges({ roles }) {
  if (!Array.isArray(roles) || roles.length === 0) return null;
  return (
    <>
      {roles.map((role, idx) => {
        const style = ROLE_STYLES[role] || {
          cls: 'bg-slate-800 text-slate-300 border-slate-700/70 font-medium',
          icon: null,
        };
        return (
          <span
            key={`${role}-${idx}`}
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] leading-none shrink-0 ${style.cls}`}
          >
            {style.icon === 'crown' && <Crown className="w-2.5 h-2.5" />}
            {style.icon === 'flame' && <Flame className="w-2.5 h-2.5" />}
            {role}
          </span>
        );
      })}
    </>
  );
}

export function ConceptPills({ concepts, max = 4 }) {
  if (!Array.isArray(concepts) || concepts.length === 0) return null;
  const shown = concepts.slice(0, max);
  return (
    <>
      {shown.map((concept, idx) => (
        <span
          key={`${concept}-${idx}`}
          className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-300/90 border border-red-500/20 text-[10px] font-medium leading-none"
        >
          {concept}
        </span>
      ))}
    </>
  );
}

export function WatchTypeBadge({ watchType }) {
  if (!watchType) return null;
  const cls =
    WATCH_TYPE_STYLES[watchType] ||
    'bg-amber-500/15 text-amber-300 border-amber-500/35';
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold leading-none shrink-0 ${cls}`}
    >
      {watchType}
    </span>
  );
}
