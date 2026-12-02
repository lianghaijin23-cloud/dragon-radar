/**
 * A-share financial formatting & color convention helpers.
 * Red (#ef4444) = UP / Positive, Green (#10b981) = DOWN / Negative.
 */

export function toNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export function formatPct(val, digits = 2, withSign = true) {
  const n = toNumber(val);
  if (n === null) return '--';
  const sign = withSign && n > 0 ? '+' : '';
  return `${sign}${n.toFixed(digits)}%`;
}

export function formatNum(val, digits = 2) {
  const n = toNumber(val);
  if (n === null) return '--';
  return n.toFixed(digits);
}

export function formatYi(val, withSign = false, digits = 1) {
  const n = toNumber(val);
  if (n === null) return '--';
  const sign = withSign && n > 0 ? '+' : '';
  if (Math.abs(n) >= 10000) {
    return `${sign}${(n / 10000).toFixed(2)}万亿`;
  }
  return `${sign}${n.toFixed(digits)}亿`;
}

export function formatWan(val, withSign = false) {
  const n = toNumber(val);
  if (n === null) return '--';
  const sign = withSign && n > 0 ? '+' : '';
  if (Math.abs(n) >= 10000) {
    return `${sign}${(n / 10000).toFixed(2)}亿`;
  }
  return `${sign}${Math.round(n).toLocaleString('zh-CN')}万`;
}

export function getChgTextClass(val) {
  const n = toNumber(val);
  if (n === null || n === 0) return 'text-slate-400';
  return n > 0 ? 'text-red-500' : 'text-emerald-500';
}

export function getChgBadgeClass(val) {
  const n = toNumber(val);
  if (n === null || n === 0) {
    return 'bg-slate-800/80 text-slate-300 border-slate-700/70';
  }
  return n > 0
    ? 'bg-red-500/15 text-red-400 border-red-500/30'
    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
}

export function formatUpdatedTime(isoStr) {
  if (!isoStr) return '--:--';
  const str = String(isoStr).trim();
  // Try parsing ISO or "YYYY-MM-DD HH:MM:SS"
  const match = str.match(/(\d{2}:\d{2})/);
  if (match) return match[1];
  const d = new Date(str);
  if (!Number.isNaN(d.getTime())) {
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return str.slice(0, 16);
}

/**
 * Camp color mapping:
 * pattern -> red
 * emotion -> orange
 * hit_and_run -> rose
 * quant -> purple
 * institution -> amber
 * retail -> slate
 */
const CAMP_STYLES = {
  pattern: {
    label: '格局主升派',
    badge: 'bg-red-500/15 text-red-400 border-red-500/35',
    dot: 'bg-red-500',
    bar: 'bg-red-500',
    pillActive: 'bg-red-500/20 text-red-300 border-red-500/50',
  },
  pattern_youzi: {
    label: '格局主升派',
    badge: 'bg-red-500/15 text-red-400 border-red-500/35',
    dot: 'bg-red-500',
    bar: 'bg-red-500',
    pillActive: 'bg-red-500/20 text-red-300 border-red-500/50',
  },
  emotion: {
    label: '情绪连板派',
    badge: 'bg-orange-500/15 text-orange-400 border-orange-500/35',
    dot: 'bg-orange-500',
    bar: 'bg-orange-500',
    pillActive: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
  },
  sentiment_youzi: {
    label: '情绪连板派',
    badge: 'bg-orange-500/15 text-orange-400 border-orange-500/35',
    dot: 'bg-orange-500',
    bar: 'bg-orange-500',
    pillActive: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
  },
  hit_and_run: {
    label: '一日游/砸盘',
    badge: 'bg-rose-500/15 text-rose-400 border-rose-500/35',
    dot: 'bg-rose-500',
    bar: 'bg-rose-500',
    pillActive: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
  },
  fast_youzi: {
    label: '短平快/高危',
    badge: 'bg-rose-500/15 text-rose-400 border-rose-500/35',
    dot: 'bg-rose-500',
    bar: 'bg-rose-500',
    pillActive: 'bg-rose-500/20 text-rose-300 border-rose-500/50',
  },
  quant: {
    label: '量化军团',
    badge: 'bg-purple-500/15 text-purple-400 border-purple-500/35',
    dot: 'bg-purple-500',
    bar: 'bg-purple-500',
    pillActive: 'bg-purple-500/20 text-purple-300 border-purple-500/50',
  },
  institution: {
    label: '机构专用',
    badge: 'bg-amber-500/15 text-amber-400 border-amber-500/35',
    dot: 'bg-amber-500',
    bar: 'bg-amber-500',
    pillActive: 'bg-amber-500/20 text-amber-300 border-amber-500/50',
  },
  northbound: {
    label: '北向资金',
    badge: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
    dot: 'bg-sky-500',
    bar: 'bg-sky-500',
    pillActive: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
  },
  super_channel: {
    label: '超级券商总部',
    badge: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    dot: 'bg-orange-400',
    bar: 'bg-orange-400',
    pillActive: 'bg-orange-500/20 text-orange-200 border-orange-500/50',
  },
  internet_channel: {
    label: '互联网大通道',
    badge: 'bg-lime-500/15 text-lime-400 border-lime-500/35',
    dot: 'bg-lime-500',
    bar: 'bg-lime-500',
    pillActive: 'bg-lime-500/20 text-lime-300 border-lime-500/50',
  },
  retail: {
    label: '拉萨散户',
    badge: 'bg-slate-500/15 text-slate-300 border-slate-600/50',
    dot: 'bg-slate-400',
    bar: 'bg-slate-500',
    pillActive: 'bg-slate-600/35 text-slate-200 border-slate-500/60',
  },
  retail_lhasa: {
    label: '拉萨天团',
    badge: 'bg-slate-500/15 text-slate-300 border-slate-600/50',
    dot: 'bg-slate-400',
    bar: 'bg-slate-500',
    pillActive: 'bg-slate-600/35 text-slate-200 border-slate-500/60',
  },
  other: {
    label: '普通营业部',
    badge: 'bg-slate-500/15 text-slate-300 border-slate-600/50',
    dot: 'bg-slate-400',
    bar: 'bg-slate-500',
    pillActive: 'bg-slate-600/35 text-slate-200 border-slate-500/60',
  },
};

export function getCampStyle(camp, colorFallback) {
  if (camp && CAMP_STYLES[camp]) return CAMP_STYLES[camp];
  if (colorFallback) {
    const mapByColor = {
      red: CAMP_STYLES.pattern,
      orange: CAMP_STYLES.emotion,
      rose: CAMP_STYLES.hit_and_run,
      purple: CAMP_STYLES.quant,
      amber: CAMP_STYLES.institution,
      slate: CAMP_STYLES.retail,
    };
    if (mapByColor[colorFallback]) return mapByColor[colorFallback];
  }
  return CAMP_STYLES.retail;
}

export function getPhaseStyle(phaseLevel, phaseText = '') {
  const key = String(phaseLevel || '').toLowerCase();
  const txt = String(phaseText || '');

  if (
    key === 'high' ||
    key === 'euphoria' ||
    key === 'climax' ||
    key === 'hot' ||
    key === '5' ||
    txt.includes('高潮') ||
    txt.includes('主升')
  ) {
    return {
      card: 'from-red-500/20 via-red-950/30 to-[#111827] border-red-500/35',
      badge: 'bg-red-500/20 text-red-300 border-red-500/40',
      accent: 'text-red-400',
      dot: 'bg-red-500',
    };
  }
  if (
    key === 'warm' ||
    key === 'ferment' ||
    key === 'rising' ||
    key === '4' ||
    txt.includes('发酵') ||
    txt.includes('启动') ||
    txt.includes('回暖')
  ) {
    return {
      card: 'from-orange-500/20 via-orange-950/25 to-[#111827] border-orange-500/35',
      badge: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
      accent: 'text-orange-400',
      dot: 'bg-orange-500',
    };
  }
  if (
    key === 'neutral' ||
    key === 'divergence' ||
    key === 'repair' ||
    key === '3' ||
    txt.includes('分歧') ||
    txt.includes('修复') ||
    txt.includes('震荡')
  ) {
    return {
      card: 'from-amber-500/15 via-amber-950/20 to-[#111827] border-amber-500/30',
      badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      accent: 'text-amber-400',
      dot: 'bg-amber-400',
    };
  }
  if (
    key === 'cold' ||
    key === 'ebb' ||
    key === 'retreat' ||
    key === '2' ||
    txt.includes('退潮') ||
    txt.includes('分歧转弱')
  ) {
    return {
      card: 'from-emerald-500/15 via-emerald-950/25 to-[#111827] border-emerald-500/30',
      badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      accent: 'text-emerald-400',
      dot: 'bg-emerald-500',
    };
  }
  if (
    key === 'ice' ||
    key === 'freezing' ||
    key === '1' ||
    txt.includes('冰点') ||
    txt.includes('极寒')
  ) {
    return {
      card: 'from-cyan-500/15 via-slate-900 to-[#111827] border-cyan-500/30',
      badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
      accent: 'text-cyan-400',
      dot: 'bg-cyan-400',
    };
  }
  return {
    card: 'from-slate-800/60 via-[#111827] to-[#111827] border-slate-700/60',
    badge: 'bg-slate-700/60 text-slate-200 border-slate-600/50',
    accent: 'text-slate-200',
    dot: 'bg-slate-400',
  };
}

export function getAnchorType(code) {
  const c = String(code || '').trim();
  if (c.startsWith('688')) {
    return {
      isAnchor: true,
      label: '科创锚点',
      tradable: false,
      badgeCls: 'bg-violet-500/20 text-violet-300 border-violet-400/40',
    };
  }
  if (c.startsWith('300') || c.startsWith('301')) {
    return {
      isAnchor: true,
      label: '创业锚点',
      tradable: false,
      badgeCls: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40',
    };
  }
  if (c.startsWith('8') || c.startsWith('4') || c.startsWith('92')) {
    return {
      isAnchor: true,
      label: '北交锚点',
      tradable: false,
      badgeCls: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40',
    };
  }
  return {
    isAnchor: false,
    label: '',
    tradable: true,
    badgeCls: '',
  };
}

export function isStockNonTradable(stock) {
  if (!stock) return false;
  const anchor = getAnchorType(stock.code);
  if (anchor.isAnchor) return true;
  return stock.tradable === false;
}

export function isStock688(stock) {
  return isStockNonTradable(stock);
}
