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
  const pctChg = parseFloat(f[32]);
  const turnoverWan = parseFloat(f[37]);

  if (!Number.isFinite(price) || price <= 0) return null;

  return {
    symbol: sym,
    code: f[2] || sym.slice(2),
    name: f[1] || '',
    price,
    preClose: Number.isFinite(preClose) ? preClose : null,
    pctChg: Number.isFinite(pctChg) ? pctChg : null,
    turnoverWan: Number.isFinite(turnoverWan) ? turnoverWan : null,
    turnoverYi: Number.isFinite(turnoverWan) ? turnoverWan / 10000 : null,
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
      `${base}/getTopicZTPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=120&sort=lbc:desc&date=${tradeDateYYYYMMDD}`,
      'cb',
      timeoutMs
    ),
    loadJsonp(
      `${base}/getTopicZBPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=100&sort=fbt:asc&date=${tradeDateYYYYMMDD}`,
      'cb',
      timeoutMs
    ),
    loadJsonp(
      `${base}/getTopicDTPool?ut=${ut}&dpt=wz.ztzt&Pageindex=0&pagesize=100&sort=fund:asc&date=${tradeDateYYYYMMDD}`,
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
  let firstBoardCount = 0;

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

    if (code.startsWith('688')) {
      radar688.push({
        code,
        name,
        pct_chg: pctChg,
        sector,
        note: `${boards}板 · 额${turnoverYi ?? '--'}亿`,
      });
      return;
    }

    if (boards === 1) {
      if (firstBoardCount >= 35) return;
      firstBoardCount += 1;
    }

    if (boards > maxBoards) maxBoards = boards;
    if (!byBoards.has(boards)) byBoards.set(boards, []);
    byBoards.get(boards).push({
      code,
      name,
      board_type: inferBoardTypeFromCode(code),
      tradable: !code.startsWith('688'),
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
      stocks,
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
