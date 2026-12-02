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
