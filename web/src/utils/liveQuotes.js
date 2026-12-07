/**
 * Zero-CORS real-time A-share & ETF quotes via Tencent qt.gtimg.cn <script charset="gbk">.
 */

const INDEX_EXPLICIT_MAP = {
  '000001': 'sh000001',
  '399001': 'sz399001',
  '399006': 'sz399006',
  '000688': 'sh000688',
  '899050': 'bj899050',
};

export function toTencentSymbol(code, isIndex = false) {
  const c = String(code || '').trim();
  if (!c) return '';
  if (/^(sh|sz|bj)\d{6}$/i.test(c)) return c.toLowerCase();

  if (isIndex && INDEX_EXPLICIT_MAP[c]) {
    return INDEX_EXPLICIT_MAP[c];
  }

  if (c === '399001' || c === '399006' || c.startsWith('399')) {
    return `sz${c}`;
  }
  if (c === '000688') {
    return `sh${c}`;
  }
  if (c === '899050') {
    return `bj${c}`;
  }
  if (c.startsWith('6') || c.startsWith('5')) {
    return `sh${c}`;
  }
  if (c.startsWith('0') || c.startsWith('3') || c.startsWith('15')) {
    return `sz${c}`;
  }
  if (c.startsWith('8') || c.startsWith('4') || c.startsWith('92')) {
    return `bj${c}`;
  }
  return `sz${c}`;
}

function parseTencentRaw(sym, raw) {
  if (typeof raw !== 'string' || !raw.includes('~')) return null;
  const f = raw.split('~');
  if (f.length < 38) return null;

  const price = parseFloat(f[3]);
  const preClose = parseFloat(f[4]);
  const open = parseFloat(f[5]);
  const chg = parseFloat(f[31]);
  const pctChg = parseFloat(f[32]);
  const high = parseFloat(f[33]);
  const low = parseFloat(f[34]);
  const volumeShou = parseFloat(f[36]);
  const turnoverWan = parseFloat(f[37]);
  const turnoverRate = parseFloat(f[38]);
  const pe = parseFloat(f[39]);
  const amplitude = parseFloat(f[43]);
  const floatMvYi = parseFloat(f[44]);
  const totalMvYi = parseFloat(f[45]);
  const limitUp = parseFloat(f[47]);
  const limitDown = parseFloat(f[48]);
  const volRatio = parseFloat(f[49]);

  if (!Number.isFinite(price) || price <= 0) return null;

  return {
    symbol: sym,
    code: f[2] || sym.slice(2),
    name: f[1] || '',
    price,
    preClose: Number.isFinite(preClose) ? preClose : null,
    open: Number.isFinite(open) && open > 0 ? open : null,
    chg: Number.isFinite(chg) ? chg : null,
    pctChg: Number.isFinite(pctChg) ? pctChg : null,
    high: Number.isFinite(high) && high > 0 ? high : null,
    low: Number.isFinite(low) && low > 0 ? low : null,
    volumeShou: Number.isFinite(volumeShou) ? volumeShou : null,
    turnoverWan: Number.isFinite(turnoverWan) ? turnoverWan : null,
    turnoverYi: Number.isFinite(turnoverWan) ? turnoverWan / 10000 : null,
    turnoverRate: Number.isFinite(turnoverRate) ? turnoverRate : null,
    pe: Number.isFinite(pe) && pe > 0 ? pe : null,
    amplitude: Number.isFinite(amplitude) ? amplitude : null,
    floatMvYi: Number.isFinite(floatMvYi) && floatMvYi > 0 ? floatMvYi : null,
    totalMvYi: Number.isFinite(totalMvYi) && totalMvYi > 0 ? totalMvYi : null,
    limitUp: Number.isFinite(limitUp) && limitUp > 0 ? limitUp : null,
    limitDown: Number.isFinite(limitDown) && limitDown > 0 ? limitDown : null,
    volRatio: Number.isFinite(volRatio) && volRatio > 0 ? volRatio : null,
    time: f[30] || '',
  };
}

function loadScriptBatch(batch, timeoutMs) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !document.head || batch.length === 0) {
      resolve({});
      return;
    }

    const script = document.createElement('script');
    script.charset = 'gbk';
    script.async = true;
    script.src = `https://qt.gtimg.cn/q=${batch.join(',')}&_t=${Date.now()}`;

    let settled = false;
    const cleanup = () => {
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const out = {};
      batch.forEach((sym) => {
        try {
          const parsed = parseTencentRaw(sym, window[`v_${sym}`]);
          if (parsed) out[sym] = parsed;
        } catch {
          // Ignore malformed individual quote
        }
      });
      cleanup();
      resolve(out);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({});
    }, timeoutMs);

    script.onload = finish;
    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve({});
    };

    document.head.appendChild(script);
  });
}

export async function fetchLiveTencentQuotes(symbols, timeoutMs = 4500) {
  if (!Array.isArray(symbols) || symbols.length === 0) return {};
  const unique = Array.from(
    new Set(symbols.map((s) => String(s || '').trim()).filter(Boolean))
  );
  if (unique.length === 0) return {};

  const batches = [];
  for (let i = 0; i < unique.length; i += 60) {
    batches.push(unique.slice(i, i + 60));
  }

  try {
    const results = await Promise.all(
      batches.map((batch) => loadScriptBatch(batch, timeoutMs))
    );
    return Object.assign({}, ...results);
  } catch {
    return {};
  }
}

/**
 * Zero-CORS live A-share industry sector rankings via Sina Finance <script charset="gbk">.
 * Sets window.S_Finance_bankuai_sinaindustry.
 */
export function fetchLiveSinaSectors(timeoutMs = 4500) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !document.head) {
      resolve(null);
      return;
    }

    const script = document.createElement('script');
    script.charset = 'gbk';
    script.async = true;
    script.src = `https://vip.stock.finance.sina.com.cn/q/view/newSinaHy.php?_t=${Date.now()}`;

    let settled = false;
    const cleanup = () => {
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      let result = null;
      try {
        const rawMap = window.S_Finance_bankuai_sinaindustry;
        if (rawMap && typeof rawMap === 'object') {
          const parsed = [];
          Object.values(rawMap).forEach((val) => {
            if (typeof val !== 'string') return;
            const parts = val.split(',');
            if (parts.length < 6) return;
            const name = String(parts[1] || '').trim();
            const pctChg = parseFloat(parts[5]);
            const leadName = String(parts[12] || '').trim();
            if (!name || !Number.isFinite(pctChg)) return;
            parsed.push({
              name,
              pct_chg: Number(pctChg.toFixed(2)),
              leadName,
            });
          });

          if (parsed.length >= 5) {
            const byDesc = [...parsed].sort((a, b) => b.pct_chg - a.pct_chg);
            const byAsc = [...parsed].sort((a, b) => a.pct_chg - b.pct_chg);
            result = {
              hot_sectors: byDesc.slice(0, 5).map((s) => ({
                name: s.name,
                pct_chg: s.pct_chg,
                tag: s.leadName ? `领涨 ${s.leadName}` : '',
              })),
              cold_sectors: byAsc.slice(0, 5).map((s) => ({
                name: s.name,
                pct_chg: s.pct_chg,
                tag: s.leadName ? `领跌 ${s.leadName}` : '',
              })),
            };
          }
        }
      } catch {
        result = null;
      }
      cleanup();
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, timeoutMs);

    script.onload = finish;
    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };

    document.head.appendChild(script);
  });
}

let jsonpSeq = 0;

export function loadJsonp(url, callbackParam = 'cb', timeoutMs = 4500) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !document.head) {
      resolve(null);
      return;
    }

    jsonpSeq += 1;
    // Strictly alphanumeric callback name starting with a letter (Sina/EM reject leading underscores)
    const cbName = `drJsonp${Date.now()}${jsonpSeq}`;
    const sep = url.includes('?') ? '&' : '?';
    const fullUrl = `${url}${sep}${callbackParam}=${cbName}&_t=${Date.now()}`;

    const script = document.createElement('script');
    script.async = true;
    script.src = fullUrl;

    let settled = false;
    const cleanup = () => {
      try {
        delete window[cbName];
      } catch {
        window[cbName] = undefined;
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, timeoutMs);

    window[cbName] = (payload) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(payload);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(null);
    };

    document.head.appendChild(script);
  });
}

export function getShanghaiDateInfo() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = {};
  fmt.formatToParts(now).forEach((p) => {
    parts[p.type] = p.value;
  });
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const yyyymmdd = `${parts.year}${parts.month}${parts.day}`;
  const hhmm = Number(parts.hour) * 100 + Number(parts.minute);
  const isWeekend = parts.weekday === 'Sat' || parts.weekday === 'Sun';
  return {
    dateStr,
    yyyymmdd,
    isAfterOpen: !isWeekend && hhmm >= 925,
  };
}

/**
 * Zero-CORS live A-share market breadth (up / down / flat) via Eastmoney JSONP.
 */
export async function fetchLiveEmBreadth(timeoutMs = 4500) {
  const url =
    'https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&fields=f12,f104,f105,f106&secids=1.000001,0.399001';
  const payload = await loadJsonp(url, 'cb', timeoutMs);
  const diff = payload?.data?.diff;
  if (!Array.isArray(diff) || diff.length === 0) return null;

  let up = 0;
  let down = 0;
  let flat = 0;
  diff.forEach((row) => {
    up += Number(row?.f104) || 0;
    down += Number(row?.f105) || 0;
    flat += Number(row?.f106) || 0;
  });

  if (up + down + flat <= 0) return null;
  return { up, down, flat };
}

function formatEmTime(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  const s = String(raw).padStart(6, '0');
  if (s.length < 6) return String(raw);
  return `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`;
}

function inferBoardTypeFromCode(code) {
  const c = String(code || '');
  if (c.startsWith('688')) return '科创板';
  if (c.startsWith('300') || c.startsWith('301')) return '创业板';
  if (c.startsWith('8') || c.startsWith('4') || c.startsWith('92')) return '北交所';
  return '主板';
}

/**
 * Zero-CORS live ZT / ZB / DT pools via Eastmoney JSONP.
 */
export async function fetchLiveEmPools(tradeDateYYYYMMDD, timeoutMs = 5000) {
  if (!tradeDateYYYYMMDD) return null;
  const base =
    'https://push2ex.eastmoney.com';
  const ut = '7eea3edcaed734bea9cbfc24409ed989';

  const [ztRes, zbRes, dtRes] = await Promise.all([
    loadJsonp(
      `${base}/getTopicZTPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=300&sort=lbc:desc&date=${tradeDateYYYYMMDD}`,
      'cb',
      timeoutMs
    ),
    loadJsonp(
      `${base}/getTopicZBPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=300&sort=fbt:asc&date=${tradeDateYYYYMMDD}`,
      'cb',
      timeoutMs
    ),
    loadJsonp(
      `${base}/getTopicDTPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=300&sort=fund:asc&date=${tradeDateYYYYMMDD}`,
      'cb',
      timeoutMs
    ),
  ]);

  const ztList = Array.isArray(ztRes?.data?.pool) ? ztRes.data.pool : [];
  if (ztList.length === 0) return null;

  const zbList = Array.isArray(zbRes?.data?.pool) ? zbRes.data.pool : [];
  const dtList = Array.isArray(dtRes?.data?.pool) ? dtRes.data.pool : [];

  const limitUp = Number(ztRes?.data?.tc) || ztList.length;
  const brokenBoards = Number(zbRes?.data?.tc) || zbList.length;
  const limitDown = Number(dtRes?.data?.tc) || dtList.length;
  const sealRate =
    limitUp + brokenBoards > 0
      ? Number(((limitUp / (limitUp + brokenBoards)) * 100).toFixed(1))
      : null;

  const byBoards = new Map();
  const radar688 = [];
  let maxBoards = 0;

  ztList.forEach((item) => {
    const code = String(item?.c || '').trim();
    if (!code) return;
    const name = String(item?.n || code).trim();
    const close = Number(item?.p) ? Number(item.p) / 1000 : null;
    const pctChg = Number.isFinite(Number(item?.zdp))
      ? Number(Number(item.zdp).toFixed(2))
      : 10.0;
    const turnoverYi = Number.isFinite(Number(item?.amount))
      ? Number((Number(item.amount) / 1e8).toFixed(2))
      : null;
    const boards = Math.max(1, Number(item?.lbc) || 1);
    const firstSealTime = formatEmTime(item?.fbt);
    const openCount = Number(item?.zbc) || 0;
    const sector = String(item?.hybk || '').trim();
    const zttj = item?.zttj || {};
    const days = Number(zttj.days) || 0;
    const ct = Number(zttj.ct) || 0;
    const multiBoardTag =
      days > boards && ct >= 2 ? `${days}天${ct}板` : '';
    const isTradable =
      !code.startsWith('688') &&
      !code.startsWith('300') &&
      !code.startsWith('301') &&
      !code.startsWith('8') &&
      !code.startsWith('4') &&
      !code.startsWith('92');

    if (code.startsWith('688')) {
      radar688.push({
        code,
        name,
        board_type: '科创板',
        tradable: false,
        close,
        pct_chg: pctChg,
        turnover_yi: turnoverYi,
        boards,
        first_seal_time: firstSealTime,
        open_count: openCount,
        sector,
        multi_board_tag: multiBoardTag,
        note: `${boards}板 · 额${turnoverYi ?? '--'}亿`,
      });
      return;
    }

    if (boards > maxBoards) maxBoards = boards;
    if (!byBoards.has(boards)) byBoards.set(boards, []);
    byBoards.get(boards).push({
      code,
      name,
      board_type: inferBoardTypeFromCode(code),
      tradable: isTradable,
      close,
      pct_chg: pctChg,
      turnover_yi: turnoverYi,
      sector,
      first_seal_time: firstSealTime,
      open_count: openCount,
      multi_board_tag: multiBoardTag,
      abnormal_risk: boards >= 5 ? 'warning' : 'safe',
    });
  });

  const ladders = Array.from(byBoards.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([boards, stocks]) => ({
      boards,
      count: stocks.length,
      stocks: [...stocks].sort(
        (a, b) => (b.turnover_yi ?? 0) - (a.turnover_yi ?? 0)
      ),
    }));

  const limitDownList = dtList.slice(0, 30).map((item) => {
    const code = String(item?.c || '').trim();
    return {
      code,
      name: String(item?.n || code).trim(),
      board_type: inferBoardTypeFromCode(code),
      pct_chg: Number.isFinite(Number(item?.zdp))
        ? Number(Number(item.zdp).toFixed(2))
        : -10.0,
      reason: String(item?.hybk || '跌停').trim(),
    };
  });

  return {
    limit_up: limitUp,
    limit_down: limitDown,
    broken_boards: brokenBoards,
    seal_rate: sealRate,
    max_boards: maxBoards,
    ladders,
    radar_688: radar688,
    limit_down_list: limitDownList,
  };
}

const INTL_KEYWORDS = [
  '美联储', '美股', '纳斯达克', '道琼斯', '标普', '特朗普', '关税', '美国',
  '英伟达', '特斯拉', '苹果', '微软', '谷歌', '欧盟', '欧洲', '日本', '日元',
  '原油', '布伦特', '黄金', 'COMEX', '俄乌', '中东', '伊朗', '以色列', '海外',
];
const BULLISH_KEYWORDS = [
  '利好', '大涨', '突破', '超预期', '增长', '新高', '上调', '推进', '支持',
  '降准', '降息', '回购', '增持', '中标', '加速', '扩产', '景气',
];
const BEARISH_KEYWORDS = [
  '利空', '大跌', '下跌', '下调', '制裁', '调查', '警示', '澄清', '减持',
  '亏损', '风险', '核按钮', '停牌', '违约', '关税', '加息',
];
const HIGH_IMPORTANCE_KEYWORDS = [
  '重磅', '央行', '证监会', '国务院', '发改委', '工信部', '美联储', '特朗普',
  '关税', '降准', '降息', '英伟达', '算力', '芯片', '半导体', '人形机器人',
];

/**
 * Zero-CORS live 7x24 breaking financial news via Sina JSONP.
 */
export async function fetchLiveSinaNews(timeoutMs = 4500) {
  const url =
    'https://zhibo.sina.com.cn/api/zhibo/feed?page=1&page_size=25&zhibo_id=152&type=0';
  const payload = await loadJsonp(url, 'callback', timeoutMs);
  const list = payload?.result?.data?.feed?.list;
  if (!Array.isArray(list) || list.length === 0) return null;

  const items = list
    .map((entry, idx) => {
      const rawText = String(entry?.rich_text || '')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!rawText) return null;

      // Extract bracketed title 【...】 if present
      const bracketMatch = rawText.match(/^【([^】]+)】(.*)$/);
      const title = bracketMatch
        ? bracketMatch[1].trim()
        : rawText.slice(0, 42);
      const summary = bracketMatch
        ? bracketMatch[2].trim() || rawText
        : rawText;

      const isIntl = INTL_KEYWORDS.some((kw) => rawText.includes(kw));
      const isBull = BULLISH_KEYWORDS.some((kw) => rawText.includes(kw));
      const isBear = BEARISH_KEYWORDS.some((kw) => rawText.includes(kw));
      const isHigh = HIGH_IMPORTANCE_KEYWORDS.some((kw) =>
        rawText.includes(kw)
      );

      return {
        id: `sina_${entry?.id || idx}`,
        time: String(entry?.create_time || '').slice(5, 16),
        region: isIntl ? 'international' : 'domestic',
        importance: isHigh ? 'high' : 'normal',
        sentiment: isBear && !isBull ? 'bearish' : isBull ? 'bullish' : 'neutral',
        title,
        summary,
        source: '新浪7x24',
        sectors: [],
      };
    })
    .filter(Boolean);

  if (items.length === 0) return null;
  const now = new Date();
  const updatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')} ${String(
    now.getHours()
  ).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
    now.getSeconds()
  ).padStart(2, '0')}`;

  return { updated_at: updatedAt, items };
}

export function buildEastmoneySecid(code) {
  const c = String(code || '').trim();
  if (c.startsWith('6') || c.startsWith('5')) return `1.${c}`;
  return `0.${c}`;
}

function numOrNull(v) {
  if (v === null || v === undefined || v === '' || v === '-') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const KLINE_CACHE_KEY = 'dragon_radar_kline_cache_v1';
const memCache = new Map();
let sessionLoaded = false;

function ensureSessionLoaded() {
  if (sessionLoaded || typeof window === 'undefined') return;
  sessionLoaded = true;
  try {
    const raw = window.sessionStorage.getItem(KLINE_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([k, v]) => {
        if (v && typeof v === 'object' && v.data && v.ts) {
          memCache.set(k, v);
        }
      });
    }
  } catch {
    // Ignore storage errors
  }
}

function persistSessionCache() {
  if (typeof window === 'undefined') return;
  try {
    // Keep at most 40 most recent entries to stay well within sessionStorage quota
    const entries = Array.from(memCache.entries())
      .sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0))
      .slice(0, 40);
    const obj = {};
    entries.forEach(([k, v]) => {
      obj[k] = v;
    });
    window.sessionStorage.setItem(KLINE_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota errors
  }
}

export function isMarketTradingNow() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = {};
  fmt.formatToParts(now).forEach((p) => {
    parts[p.type] = p.value;
  });
  const isWeekend = parts.weekday === 'Sat' || parts.weekday === 'Sun';
  if (isWeekend) return false;
  const hhmm = Number(parts.hour) * 100 + Number(parts.minute);
  return hhmm >= 915 && hhmm <= 1505;
}

function getSmartTtlMs(kind) {
  if (!isMarketTradingNow()) {
    return 30 * 60 * 1000; // 30 minutes outside trading hours
  }
  return kind === 'kline' ? 60 * 1000 : 30 * 1000;
}

function readCache(key, kind) {
  ensureSessionLoaded();
  const entry = memCache.get(key);
  if (!entry || !entry.data) return null;
  const ttl = getSmartTtlMs(kind);
  const isFresh = Date.now() - entry.ts < ttl;
  return { data: entry.data, isFresh };
}

function writeCache(key, data) {
  if (!data) return;
  ensureSessionLoaded();
  memCache.set(key, { data, ts: Date.now() });
  persistSessionCache();
}

export function getCachedStockDetail(code) {
  const clean = String(code || '').trim();
  if (!clean) return null;
  return readCache(`detail:${clean}`, 'detail');
}

export function getCachedIntraday(code) {
  const clean = String(code || '').trim();
  if (!clean) return null;
  return readCache(`intraday:${clean}`, 'intraday');
}

export function getCachedKlineBars(code, period = 'day') {
  const clean = String(code || '').trim();
  if (!clean) return null;
  return readCache(`kline:${clean}:${period}`, 'kline');
}

function parseFetchOpts(optsOrTimeout, defaultTimeout) {
  if (typeof optsOrTimeout === 'number') {
    return { force: false, timeoutMs: optsOrTimeout };
  }
  return {
    force: Boolean(optsOrTimeout?.force),
    timeoutMs: optsOrTimeout?.timeoutMs ?? defaultTimeout,
  };
}

/**
 * Zero-CORS rich Eastmoney + Tencent stock quote detail for KlineModal (with smart TTL cache).
 */
export async function fetchLiveStockDetail(code, opts = {}) {
  const clean = String(code || '').trim();
  if (!clean) return null;
  const { force, timeoutMs } = parseFetchOpts(opts, 4500);

  if (!force) {
    const cached = getCachedStockDetail(clean);
    if (cached?.isFresh) return cached.data;
  }

  const secid = buildEastmoneySecid(clean);
  const sym = toTencentSymbol(clean, false);

  const [emPayload, txMap] = await Promise.all([
    loadJsonp(
      `https://push2.eastmoney.com/api/qt/stock/get?fltt=2&fields=f43,f44,f45,f46,f47,f48,f50,f51,f52,f57,f58,f60,f116,f117,f162,f168,f169,f170,f171&secid=${encodeURIComponent(
        secid
      )}`,
      'cb',
      timeoutMs
    ),
    fetchLiveTencentQuotes([sym], timeoutMs),
  ]);

  const em = emPayload?.data || null;
  const tx = txMap?.[sym] || null;
  if (!em && !tx) return null;

  const emTurnover = numOrNull(em?.f48);
  const emFloatMv = numOrNull(em?.f117);
  const emTotalMv = numOrNull(em?.f116);

  const result = {
    code: clean,
    name: em?.f58 || tx?.name || clean,
    price: numOrNull(em?.f43) ?? tx?.price ?? null,
    chg: numOrNull(em?.f169) ?? tx?.chg ?? null,
    pctChg: numOrNull(em?.f170) ?? tx?.pctChg ?? null,
    open: numOrNull(em?.f46) ?? tx?.open ?? null,
    high: numOrNull(em?.f44) ?? tx?.high ?? null,
    low: numOrNull(em?.f45) ?? tx?.low ?? null,
    preClose: numOrNull(em?.f60) ?? tx?.preClose ?? null,
    volumeShou: numOrNull(em?.f47) ?? tx?.volumeShou ?? null,
    turnoverYi:
      emTurnover !== null ? emTurnover / 1e8 : tx?.turnoverYi ?? null,
    turnoverRate: numOrNull(em?.f168) ?? tx?.turnoverRate ?? null,
    volRatio: numOrNull(em?.f50) ?? tx?.volRatio ?? null,
    amplitude: numOrNull(em?.f171) ?? tx?.amplitude ?? null,
    floatMvYi:
      emFloatMv !== null && emFloatMv > 0
        ? emFloatMv / 1e8
        : tx?.floatMvYi ?? null,
    totalMvYi:
      emTotalMv !== null && emTotalMv > 0
        ? emTotalMv / 1e8
        : tx?.totalMvYi ?? null,
    limitUp: numOrNull(em?.f51) ?? tx?.limitUp ?? null,
    limitDown: numOrNull(em?.f52) ?? tx?.limitDown ?? null,
    pe: numOrNull(em?.f162) ?? tx?.pe ?? null,
  };

  writeCache(`detail:${clean}`, result);
  return result;
}

/**
 * Zero-CORS live full-day intraday minute curve (09:30–15:00) via Eastmoney JSONP (with smart TTL cache).
 */
export async function fetchLiveIntraday(code, opts = {}) {
  const clean = String(code || '').trim();
  if (!clean) return null;
  const { force, timeoutMs } = parseFetchOpts(opts, 5000);

  if (!force) {
    const cached = getCachedIntraday(clean);
    if (cached?.isFresh) return cached.data;
  }

  const secid = buildEastmoneySecid(clean);
  const url =
    `https://push2his.eastmoney.com/api/qt/stock/trends2/get` +
    `?fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13` +
    `&fields2=f51,f52,f53,f54,f55,f56,f57,f58` +
    `&ndays=1&iscr=0&secid=${encodeURIComponent(secid)}`;

  const payload = await loadJsonp(url, 'cb', timeoutMs);
  const trends = payload?.data?.trends;
  if (!Array.isArray(trends) || trends.length === 0) return null;

  const intraday = trends
    .map((line) => {
      const parts = String(line).split(',');
      if (parts.length < 8) return null;
      const tStr = parts[0].includes(' ') ? parts[0].split(' ')[1] : parts[0];
      const price = Number(parts[2]);
      const volume = Number(parts[5]);
      const avg = Number(parts[7]);
      if (!Number.isFinite(price)) return null;
      return {
        time: tStr.slice(0, 5),
        price,
        avg: Number.isFinite(avg) && avg > 0 ? avg : price,
        volume: Number.isFinite(volume) ? volume : 0,
      };
    })
    .filter(Boolean);

  if (intraday.length === 0) return null;
  const result = {
    code: clean,
    name: payload?.data?.name || clean,
    pre_close: numOrNull(payload?.data?.preClose),
    intraday,
  };
  writeCache(`intraday:${clean}`, result);
  return result;
}

/**
 * Zero-CORS live daily / weekly / monthly K-line bars via Eastmoney JSONP (with smart TTL cache).
 */
export async function fetchLiveKlineBars(code, period = 'day', opts = {}) {
  const clean = String(code || '').trim();
  if (!clean) return null;
  const { force, timeoutMs } = parseFetchOpts(opts, 5000);

  if (!force) {
    const cached = getCachedKlineBars(clean, period);
    if (cached?.isFresh) return cached.data;
  }

  const secid = buildEastmoneySecid(clean);
  const klt = period === 'week' ? 102 : period === 'month' ? 103 : 101;
  const url =
    `https://push2his.eastmoney.com/api/qt/stock/kline/get` +
    `?fields1=f1,f2,f3,f4,f5,f6` +
    `&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61` +
    `&klt=${klt}&fqt=1&end=20500101&lmt=120&secid=${encodeURIComponent(secid)}`;

  const payload = await loadJsonp(url, 'cb', timeoutMs);
  const rawLines = payload?.data?.klines;
  if (!Array.isArray(rawLines) || rawLines.length === 0) return null;

  const bars = rawLines
    .map((line) => {
      const parts = String(line).split(',');
      if (parts.length < 9) return null;
      return {
        date: parts[0],
        open: Number(parts[1]),
        close: Number(parts[2]),
        high: Number(parts[3]),
        low: Number(parts[4]),
        volume: Number(parts[5]),
        pct_chg: Number(parts[8]),
      };
    })
    .filter((b) => b && Number.isFinite(b.close));

  if (bars.length === 0) return null;
  const result = {
    code: clean,
    name: payload?.data?.name || clean,
    bars,
  };
  writeCache(`kline:${clean}:${period}`, result);
  return result;
}

const META_CONCEPT_NOISE_RE =
  /昨日|连板|涨停|百元|低价|高价|微盘|破净|HS300|上证|深证|央视|融资融券|转融券|沪股通|深股通|MSCI|富时|标普|解禁|股权|AB股|AH股|B股|ST|期内|专精特新|机构重仓|基金重仓|社保重仓|QFII|证金|茅指数|宁组合/;

function parseEmSectorRow(row, isCold = false) {
  if (!row || !row.f12 || !row.f14) return null;
  const pct = Number(row.f3);
  if (!Number.isFinite(pct)) return null;
  const leadName = String(row.f128 || '').trim();
  const leadCode = String(row.f140 || '').trim();
  const leadPct = numOrNull(row.f136);
  return {
    code: String(row.f12).trim(),
    name: String(row.f14).trim(),
    pct_chg: Number(pct.toFixed(2)),
    lead_name: leadName,
    lead_code: leadCode,
    lead_pct: leadPct,
    tag: leadName ? `${isCold ? '领跌' : '领涨'} ${leadName}` : '',
  };
}

/**
 * Zero-CORS live Eastmoney 行业板块 & 概念板块 (hot top 5 & cold bottom 5 each).
 */
export async function fetchLiveEmSectors(timeoutMs = 4500) {
  const base =
    'https://push2.eastmoney.com/api/qt/clist/get?fid=f3&fltt=2&invt=2&np=1&pn=1&fields=f12,f14,f2,f3,f62,f128,f136,f140';

  const [indHotRes, indColdRes, conHotRes, conColdRes] = await Promise.all([
    loadJsonp(`${base}&fs=m:90+t:2+f:!50&po=1&pz=8`, 'cb', timeoutMs),
    loadJsonp(`${base}&fs=m:90+t:2+f:!50&po=0&pz=8`, 'cb', timeoutMs),
    loadJsonp(`${base}&fs=m:90+t:3+f:!50&po=1&pz=30`, 'cb', timeoutMs),
    loadJsonp(`${base}&fs=m:90+t:3+f:!50&po=0&pz=30`, 'cb', timeoutMs),
  ]);

  const indHot = (Array.isArray(indHotRes?.data?.diff) ? indHotRes.data.diff : [])
    .map((r) => parseEmSectorRow(r, false))
    .filter(Boolean)
    .slice(0, 5);
  const indCold = (Array.isArray(indColdRes?.data?.diff) ? indColdRes.data.diff : [])
    .map((r) => parseEmSectorRow(r, true))
    .filter(Boolean)
    .slice(0, 5);

  const conHot = (Array.isArray(conHotRes?.data?.diff) ? conHotRes.data.diff : [])
    .filter((r) => r?.f14 && !META_CONCEPT_NOISE_RE.test(String(r.f14)))
    .map((r) => parseEmSectorRow(r, false))
    .filter(Boolean)
    .slice(0, 5);
  const conCold = (Array.isArray(conColdRes?.data?.diff) ? conColdRes.data.diff : [])
    .filter((r) => r?.f14 && !META_CONCEPT_NOISE_RE.test(String(r.f14)))
    .map((r) => parseEmSectorRow(r, true))
    .filter(Boolean)
    .slice(0, 5);

  if (indHot.length === 0 && conHot.length === 0) return null;

  return {
    industry: { hot: indHot, cold: indCold },
    concept: { hot: conHot, cold: conCold },
  };
}

export function getCachedSectorStocks(bkCode, sortMode = 'desc') {
  const clean = String(bkCode || '').trim();
  if (!clean) return null;
  return readCache(`sector:${clean}:${sortMode}`, 'detail');
}

/**
 * Zero-CORS live constituent stocks of an Eastmoney sector (BKxxxx), with smart TTL cache.
 */
export async function fetchLiveSectorStocks(
  bkCode,
  sortMode = 'desc',
  opts = {}
) {
  const clean = String(bkCode || '').trim();
  if (!clean) return null;
  const { force, timeoutMs } = parseFetchOpts(opts, 4500);

  if (!force) {
    const cached = getCachedSectorStocks(clean, sortMode);
    if (cached?.isFresh) return cached.data;
  }

  const fid = sortMode === 'amount' ? 'f6' : 'f3';
  const po = sortMode === 'asc' ? '0' : '1';
  const url =
    `https://push2.eastmoney.com/api/qt/clist/get` +
    `?pn=1&pz=60&po=${po}&np=1&fltt=2&invt=2&fid=${fid}` +
    `&fs=b:${encodeURIComponent(clean)}+f:!50` +
    `&fields=f12,f14,f2,f3,f4,f5,f6,f8,f15,f16,f17,f18`;

  const payload = await loadJsonp(url, 'cb', timeoutMs);
  const diff = payload?.data?.diff;
  if (!Array.isArray(diff)) return null;

  const list = diff
    .filter((row) => row && typeof row.f2 === 'number' && Number.isFinite(row.f2))
    .map((row) => ({
      code: String(row.f12 || '').trim(),
      name: String(row.f14 || row.f12 || '').trim(),
      close: row.f2,
      pct_chg: typeof row.f3 === 'number' ? Number(row.f3.toFixed(2)) : 0,
      turnover_yi:
        typeof row.f6 === 'number' ? Number((row.f6 / 1e8).toFixed(2)) : null,
      turnover_rate:
        typeof row.f8 === 'number' ? Number(row.f8.toFixed(2)) : null,
    }))
    .filter((st) => st.code);

  writeCache(`sector:${clean}:${sortMode}`, list);
  return list;
}

function matchSeatInfo(seatName, seatsConfig) {
  const raw = String(seatName || '').trim();
  if (!raw) {
    return { camp: 'other', alias: '未知营业部', color: '#94a3b8' };
  }
  if (raw.includes('机构专用')) {
    return { camp: 'institution', alias: '机构专用', color: '#f59e0b' };
  }
  if (raw.includes('深股通') || raw.includes('沪股通')) {
    return { camp: 'northbound', alias: '北向资金', color: '#3b82f6' };
  }

  const seatsList = Array.isArray(seatsConfig?.seats) ? seatsConfig.seats : [];
  const matches = seatsList.flatMap((s) => {
    const kws = Array.isArray(s.patterns) ? s.patterns : Array.isArray(s.keywords) ? s.keywords : [];
    return kws.filter((kw) => kw && raw.includes(kw)).map((kw) => ({ length: kw.length, seat: s }));
  }).sort((a, b) => b.length - a.length);
  if (matches.length) {
    const s = matches[0].seat;
    return { camp: s.camp || 'other', sub_camp: s.sub_camp || s.camp || 'other', alias: s.alias || raw.slice(0, 8), color: s.color || '#94a3b8' };
  }

  if (raw.includes('拉萨')) {
    return { camp: 'retail_lhasa', alias: '拉萨天团', color: '#64748b' };
  }
  if (raw.includes('量化') || raw.includes('华鑫证券') || raw.includes('开源证券股份有限公司西安西大街')) {
    return { camp: 'quant', alias: '量化席位', color: '#a855f7' };
  }
  return { camp: 'other', alias: '普通营业部', color: '#94a3b8' };
}

function gradeLiveLhbItem(item, buySeats, sellSeats) {
  const buyCamps = buySeats.map((s) => s.camp);
  const sellCamps = sellSeats.map((s) => s.camp);

  const quantBuyCount = buyCamps.filter((c) => c === 'quant').length;
  const instBuyCount = buyCamps.filter((c) => c === 'institution').length;
  const instSellCount = sellCamps.filter((c) => c === 'institution').length;
  const northBuy = buyCamps.includes('northbound');
  const patternBuy = buyCamps.some((c) => c === 'pattern_youzi' || c === 'pattern');
  const retailBuyCount = buyCamps.filter(
    (c) => c === 'retail_lhasa' || c === 'retail'
  ).length;
  const hitAndRunBuy = buyCamps.some(
    (c) => c === 'fast_youzi' || c === 'hit_and_run'
  );

  const quantWarning = quantBuyCount >= 3;
  const buyTotal = buySeats.reduce((sum, seat) => sum + (Number(seat.buy_wan) || 0), 0);
  const buy1Dominance = buyTotal > 0 ? (Number(buySeats[0]?.buy_wan) || 0) / buyTotal : 0;
  const tags = [];
  const reasons = [];

  if (instBuyCount >= 1) tags.push('机构大买');
  if (northBuy) tags.push('北向共振');
  if (patternBuy) tags.push('格局游资');
  if (quantWarning) tags.push('量化霸榜');
  if (retailBuyCount >= 2) tags.push('拉萨散户接盘');

  let grade = 'A';
  if (
    retailBuyCount >= 3 ||
    (instSellCount >= 2 && instBuyCount === 0) ||
    (hitAndRunBuy && instBuyCount === 0 && !patternBuy) ||
    (item.pct_chg <= liveLimitDownThreshold(item.code, item.name) && item.net_buy_wan < 0)
  ) {
    grade = 'C';
    if (item.pct_chg <= liveLimitDownThreshold(item.code, item.name) && item.net_buy_wan < 0) reasons.push('跌停板且龙虎榜整体净卖出');
    if (instSellCount >= 2 && instBuyCount === 0) reasons.push('机构借势派发');
    if (retailBuyCount >= 3) reasons.push('买榜拉萨散户主导');
    if (reasons.length === 0) reasons.push('短线筹码结构偏弱，谨慎追高');
  } else if (
    !quantWarning &&
    item.net_buy_wan > 0 &&
    ((instBuyCount >= 1 && (northBuy || patternBuy)) ||
      (instBuyCount >= 2 && item.net_buy_ratio >= 5) ||
      (patternBuy && item.net_buy_ratio >= 8))
  ) {
    grade = 'S';
    reasons.push('机构/北向/格局游资合力净买');
    if (item.net_buy_ratio >= 8) {
      reasons.push(`净买占成交${item.net_buy_ratio.toFixed(1)}%`);
    }
  } else {
    grade = 'A';
    if (quantWarning) {
      reasons.push('量化席位占比较高，谨防次日冲高回落');
    } else if (item.net_buy_wan > 0) {
      reasons.push('资金净流入，关注次日承接与换手');
    } else {
      reasons.push('多空分歧换手');
    }
  }

  const expectation_calibration = grade === 'S' ? '高溢价预期·防一致过热' : grade === 'A' ? '换手分歧预期·看开盘承接' : '防核按钮/派发·降预期';
  return { grade, grade_reasons: reasons, quant_warning: quantWarning, tags, expectation_calibration, stricter_open_gate: Boolean(quantWarning || grade === 'C' || buy1Dominance >= 0.45) };
}

function liveLimitDownThreshold(code, name = '') {
  if (String(name).trim().startsWith('ST') || String(name).trim().startsWith('*ST')) return -4.8;
  const c = String(code || '').padStart(6, '0');
  if (/^(300|301|688|689)/.test(c)) return -19.5;
  if (/^(8|4|92)/.test(c)) return -29.5;
  return -9.5;
}

/**
 * Zero-CORS live Eastmoney DataCenter LHB (龙虎榜) fetcher with 5-min sessionStorage cache.
 */
export async function fetchLiveEmLhb(
  seatsConfig,
  stockProfiles,
  opts = {}
) {
  const { force, timeoutMs } = parseFetchOpts(opts, 6000);
  const dcBase = 'https://datacenter-web.eastmoney.com/api/data/v1/get';

  if (!force) {
    ensureSessionLoaded();
    const cached = memCache.get('lhb:latest');
    if (cached?.data && Date.now() - cached.ts < 5 * 60 * 1000) {
      return cached.data;
    }
  }

  // Step 1: latest published LHB trade date
  const latestPayload = await loadJsonp(
    `${dcBase}?reportName=RPT_DAILYBILLBOARD_DETAILSNEW&columns=TRADE_DATE&pageNumber=1&pageSize=1&sortTypes=-1&sortColumns=TRADE_DATE`,
    'callback',
    timeoutMs
  );
  const latestRow = latestPayload?.result?.data?.[0];
  const latestDate = latestRow?.TRADE_DATE
    ? String(latestRow.TRADE_DATE).slice(0, 10)
    : '';
  if (!latestDate) return null;

  const filterExpr = encodeURIComponent(`(TRADE_DATE='${latestDate}')`);

  // Step 2: parallel stock list + buy seats + sell seats
  const [stocksRes, buyRes, sellRes] = await Promise.all([
    loadJsonp(
      `${dcBase}?reportName=RPT_DAILYBILLBOARD_DETAILSNEW&columns=SECURITY_CODE,SECURITY_NAME_ABBR,TRADE_DATE,CLOSE_PRICE,CHANGE_RATE,BILLBOARD_NET_AMT,BILLBOARD_BUY_AMT,BILLBOARD_SELL_AMT,ACCUM_AMOUNT,EXPLANATION&filter=${filterExpr}&pageNumber=1&pageSize=150&sortTypes=-1&sortColumns=BILLBOARD_NET_AMT`,
      'callback',
      timeoutMs
    ),
    loadJsonp(
      `${dcBase}?reportName=RPT_BILLBOARD_DAILYDETAILSBUY&columns=SECURITY_CODE,OPERATEDEPT_NAME,BUY,SELL,NET,EXPLANATION&filter=${filterExpr}&pageNumber=1&pageSize=500`,
      'callback',
      timeoutMs
    ),
    loadJsonp(
      `${dcBase}?reportName=RPT_BILLBOARD_DAILYDETAILSSELL&columns=SECURITY_CODE,OPERATEDEPT_NAME,BUY,SELL,NET,EXPLANATION&filter=${filterExpr}&pageNumber=1&pageSize=500`,
      'callback',
      timeoutMs
    ),
  ]);

  const rawStocks = Array.isArray(stocksRes?.result?.data)
    ? stocksRes.result.data
    : [];
  if (rawStocks.length === 0) return null;

  const rawBuys = Array.isArray(buyRes?.result?.data) ? buyRes.result.data : [];
  const rawSells = Array.isArray(sellRes?.result?.data)
    ? sellRes.result.data
    : [];

  // Deduplicate stocks by SECURITY_CODE (keep first = highest net buy)
  const stockByCode = new Map();
  rawStocks.forEach((row) => {
    const code = String(row?.SECURITY_CODE || '').trim();
    if (!code || stockByCode.has(code)) return;
    stockByCode.set(code, row);
  });

  const groupSeats = (rows) => {
    const byCodeExp = new Map();
    const byCodeAll = new Map();
    rows.forEach((r) => {
      const code = String(r?.SECURITY_CODE || '').trim();
      if (!code) return;
      const exp = String(r?.EXPLANATION || '').trim();
      const key = `${code}||${exp}`;
      if (!byCodeExp.has(key)) byCodeExp.set(key, []);
      byCodeExp.get(key).push(r);
      if (!byCodeAll.has(code)) byCodeAll.set(code, []);
      byCodeAll.get(code).push(r);
    });
    return { byCodeExp, byCodeAll };
  };

  const buysGrouped = groupSeats(rawBuys);
  const sellsGrouped = groupSeats(rawSells);
  const profilesMap = stockProfiles?.stocks || stockProfiles || {};

  const items = Array.from(stockByCode.values())
    .slice(0, 60)
    .map((row) => {
      const code = String(row.SECURITY_CODE || '').trim();
      const exp = String(row.EXPLANATION || '').trim();
      const netBuyWan = Number(((Number(row.BILLBOARD_NET_AMT) || 0) / 10000).toFixed(1));
      const turnoverYi = Number(((Number(row.ACCUM_AMOUNT) || 0) / 1e8).toFixed(2));
      const netBuyRatio =
        turnoverYi > 0
          ? Number(((netBuyWan / (turnoverYi * 10000)) * 100).toFixed(2))
          : 0;

      const matchedBuys =
        buysGrouped.byCodeExp.get(`${code}||${exp}`) ||
        buysGrouped.byCodeAll.get(code) ||
        [];
      const matchedSells =
        sellsGrouped.byCodeExp.get(`${code}||${exp}`) ||
        sellsGrouped.byCodeAll.get(code) ||
        [];

      const buySeats = [...matchedBuys]
        .sort((a, b) => (Number(b.BUY) || 0) - (Number(a.BUY) || 0))
        .slice(0, 5)
        .map((s) => {
          const info = matchSeatInfo(s.OPERATEDEPT_NAME, seatsConfig);
          return {
            name: String(s.OPERATEDEPT_NAME || '').trim(),
            buy_wan: Number(((Number(s.BUY) || 0) / 10000).toFixed(1)),
            sell_wan: Number(((Number(s.SELL) || 0) / 10000).toFixed(1)),
            net_wan: Number(((Number(s.NET) || 0) / 10000).toFixed(1)),
            ...info,
          };
        });

      const sellSeats = [...matchedSells]
        .sort((a, b) => (Number(b.SELL) || 0) - (Number(a.SELL) || 0))
        .slice(0, 5)
        .map((s) => {
          const info = matchSeatInfo(s.OPERATEDEPT_NAME, seatsConfig);
          return {
            name: String(s.OPERATEDEPT_NAME || '').trim(),
            buy_wan: Number(((Number(s.BUY) || 0) / 10000).toFixed(1)),
            sell_wan: Number(((Number(s.SELL) || 0) / 10000).toFixed(1)),
            net_wan: Number(((Number(s.NET) || 0) / 10000).toFixed(1)),
            ...info,
          };
        });

      const isTradable =
        /^(60|00)\d{4}$/.test(code);

      const baseItem = {
        code,
        name: String(row.SECURITY_NAME_ABBR || code).trim(),
        board_type: inferBoardTypeFromCode(code),
        tradable: isTradable,
        pct_chg: Number((Number(row.CHANGE_RATE) || 0).toFixed(2)),
        close: numOrNull(row.CLOSE_PRICE),
        turnover_yi: turnoverYi,
        net_buy_wan: netBuyWan,
        net_buy_ratio: netBuyRatio,
        buy_seats: buySeats,
        sell_seats: sellSeats,
      };

      const graded = gradeLiveLhbItem(baseItem, buySeats, sellSeats);
      const prof = profilesMap[code] || null;

      return {
        ...baseItem,
        ...graded,
        concepts: prof?.concepts || [],
        roles: prof?.base_roles || [],
      };
    });

  // Sort S -> A -> C, then net_buy_wan desc
  const gradeRank = { S: 0, A: 1, C: 2 };
  items.sort((a, b) => {
    const ga = gradeRank[a.grade] ?? 9;
    const gb = gradeRank[b.grade] ?? 9;
    if (ga !== gb) return ga - gb;
    return (b.net_buy_wan ?? 0) - (a.net_buy_wan ?? 0);
  });

  const summary = {
    total: items.length,
    s_count: items.filter((i) => i.grade === 'S').length,
    a_count: items.filter((i) => i.grade === 'A').length,
    c_count: items.filter((i) => i.grade === 'C').length,
  };

  const result = {
    trade_date: latestDate,
    summary,
    items,
  };

  writeCache('lhb:latest', result);
  return result;
}
