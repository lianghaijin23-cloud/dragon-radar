import React from 'react';
import { Crown, Flame } from 'lucide-react';

const ROLE_STYLES = {
  情绪龙头: {
    cls: 'bg-gradient-to-r from-red-500/30 to-amber-500/25 text-red-200 border-red-400/55 font-bold',
    icon: 'crown',
    priority: 1,
  },
  板块龙头: {
    cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-semibold',
    icon: 'flame',
    priority: 2,
  },
  行业龙头: {
    cls: 'bg-amber-500/18 text-amber-300 border-amber-500/40 font-semibold',
    icon: null,
    priority: 3,
  },
  容量中军: {
    cls: 'bg-sky-500/18 text-sky-300 border-sky-500/40 font-semibold',
    icon: null,
    priority: 4,
  },
  主板伴生龙: {
    cls: 'bg-orange-500/20 text-orange-200 border-orange-400/45 font-semibold',
    icon: null,
    priority: 0,
  },
};

const WATCH_TYPE_STYLES = {
  主动绕异动: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  断板反包观察: 'bg-amber-500/18 text-amber-300 border-amber-500/40',
  炸板强承接: 'bg-sky-500/18 text-sky-300 border-sky-500/40',
  趋势断板承接: 'bg-emerald-500/18 text-emerald-300 border-emerald-500/40',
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
      : Array.isArray(profile?.roles) && profile.roles.length > 0
      ? profile.roles
      : Array.isArray(profile?.base_roles)
      ? profile.base_roles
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
    Array.isArray(stock?.theme_l1) && stock.theme_l1.length > 0
      ? stock.theme_l1
      : stock?.l1_theme
      ? [stock.l1_theme]
      : Array.isArray(stock?.themes) && stock.themes.length > 0
      ? stock.themes
      : Array.isArray(profile?.theme_l1) && profile.theme_l1.length > 0
      ? profile.theme_l1
      : Array.isArray(profile?.themes)
      ? profile.themes
      : [];

  const rawL2 =
    stock?.l2_theme ||
    stock?.sub_chain ||
    stock?.chain_tier ||
    (Array.isArray(profile?.theme_l2) ? profile.theme_l2[0] : '') ||
    profile?.sub_chain ||
    profile?.chain_tier ||
    '';

  const chainPos = stock?.chain_position || '';
  const subChain =
    rawL2 && chainPos && !String(rawL2).includes(chainPos)
      ? `${chainPos}·${rawL2}`
      : rawL2;

  const multiBoardTag =
    stock?.multi_board_tag ||
    stock?.recent_boards_label ||
    (stock?.board_text && stock.board_text !== '首板' ? stock.board_text : '') ||
    stock?.days_boards ||
    '';

  return { roles, concepts, themes, subChain, multiBoardTag };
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

/**
 * Decluttered RoleBadges: renders at most `max` (default 1) primary role badge,
 * omitting noisy "跟风" / "情绪人气" labels to keep mobile rows clean.
 */
export function RoleBadges({ roles, max = 1 }) {
  if (!Array.isArray(roles) || roles.length === 0) return null;
  const primary = roles
    .filter((r) => Boolean(ROLE_STYLES[r]))
    .sort((a, b) => ROLE_STYLES[a].priority - ROLE_STYLES[b].priority)
    .slice(0, max);

  if (primary.length === 0) return null;

  return (
    <>
      {primary.map((role, idx) => {
        const style = ROLE_STYLES[role];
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

/**
 * Decluttered ConceptPills: calm slate tint, max 2-3 per row.
 */
export function ConceptPills({ concepts, max = 2 }) {
  if (!Array.isArray(concepts) || concepts.length === 0) return null;
  const shown = concepts.slice(0, max);
  return (
    <>
      {shown.map((concept, idx) => (
        <span
          key={`${concept}-${idx}`}
          className="px-1.5 py-0.5 rounded bg-slate-800/80 text-slate-300 border border-white/[0.06] text-[10px] leading-none"
        >
          {concept}
        </span>
      ))}
    </>
  );
}

export function MultiBoardBadge({ label }) {
  if (!label) return null;
  return (
    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35 text-[10px] font-bold tabular-nums leading-none shrink-0">
      {label}
    </span>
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
