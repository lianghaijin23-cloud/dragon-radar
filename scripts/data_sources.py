"""Multi-source resilient market data fetchers & parsers with automatic failover.

Failover chains (designed for overseas GitHub Actions runners where Eastmoney/AKShare
occasionally times out):
- Indices & ETFs : akshare (Eastmoney) -> Tencent qt.gtimg.cn -> Sina hq.sinajs.cn
- Daily K-line   : akshare -> Tencent fqkline -> Sina CN_MarketData
- Intraday (分时) : Tencent minute/query -> akshare *_hist_min_em
- Breaking News  : akshare CLS -> CLS direct nodeapi -> Sina 7x24 zhibo -> akshare EM

Optional premium data hooks (not required):
- Set env var `TUSHARE_TOKEN` to integrate Tushare Pro daily/index endpoints.
- Set env var `HITHINK_FINANCE_API_KEY` to integrate 同花顺金融数据 REST/SDK endpoints.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

BJ_TZ = dt.timezone(dt.timedelta(hours=8))

# Optional env hooks for future premium provider integration
TUSHARE_TOKEN = os.environ.get("TUSHARE_TOKEN", "").strip()
HITHINK_FINANCE_API_KEY = os.environ.get("HITHINK_FINANCE_API_KEY", "").strip()

INDEX_FULL_SYMBOLS: Dict[str, str] = {
    "000001": "sh000001",
    "399001": "sz399001",
    "399006": "sz399006",
    "000688": "sh000688",
    "899050": "bj899050",
    "588000": "sh588000",
    "510300": "sh510300",
}


def to_full_symbol(code: str, is_index: bool = False) -> str:
    """Convert 6-digit A-share/ETF/index code to Tencent/Sina prefixed symbol."""
    c = str(code).strip().zfill(6)
    if is_index and c in INDEX_FULL_SYMBOLS:
        return INDEX_FULL_SYMBOLS[c]
    if c.startswith(("6", "5")):
        return f"sh{c}"
    if c.startswith(("8", "4", "920")):
        return f"bj{c}"
    return f"sz{c}"


def _http_get_text(
    url: str,
    headers: Optional[Dict[str, str]] = None,
    timeout: float = 8.0,
    encoding: str = "utf-8",
) -> str:
    req_headers = {
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        )
    }
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        try:
            return raw.decode(encoding, errors="replace")
        except LookupError:
            return raw.decode("utf-8", errors="replace")


def _http_get_json(
    url: str,
    headers: Optional[Dict[str, str]] = None,
    timeout: float = 8.0,
) -> Any:
    text = _http_get_text(url, headers=headers, timeout=timeout, encoding="utf-8")
    return json.loads(text)


def _sf(val: Any, default: float = 0.0) -> float:
    try:
        if val is None:
            return default
        s = str(val).strip().replace("%", "").replace(",", "")
        if not s or s.lower() in ("nan", "none", "-", "--"):
            return default
        return float(s)
    except (ValueError, TypeError):
        return default


def _si(val: Any, default: int = 0) -> int:
    return int(round(_sf(val, float(default))))


# ---------------------------------------------------------------------------
# Pure Parsers (unit-testable offline)
# ---------------------------------------------------------------------------


def parse_tencent_quotes(text: str) -> Dict[str, Dict[str, Any]]:
    """Parse response from https://qt.gtimg.cn/q=sh000001,sz399001,..."""
    result: Dict[str, Dict[str, Any]] = {}
    for line in text.splitlines():
        m = re.match(r'\s*v_([a-z]{2}\d{6})="([^"]*)";?', line)
        if not m:
            continue
        full_sym, payload = m.group(1), m.group(2)
        parts = payload.split("~")
        if len(parts) < 38:
            continue
        code = parts[2].strip().zfill(6) if parts[2].strip() else full_sym[2:]
        name = parts[1].strip()
        close = _sf(parts[3])
        pre_close = _sf(parts[4])
        chg = _sf(parts[31], close - pre_close)
        pct_chg = _sf(parts[32], ((close - pre_close) / pre_close * 100.0) if pre_close > 0 else 0.0)
        # parts[37] is turnover in 万元
        turnover_yi = round(_sf(parts[37]) / 10000.0, 2)
        result[code] = {
            "code": code,
            "name": name,
            "close": round(close, 3 if code.startswith("5") else 2),
            "pre_close": round(pre_close, 3 if code.startswith("5") else 2),
            "chg": round(chg, 3 if code.startswith("5") else 2),
            "pct_chg": round(pct_chg, 2),
            "turnover_yi": turnover_yi,
        }
    return result


def parse_sina_quotes(text: str) -> Dict[str, Dict[str, Any]]:
    """Parse response from https://hq.sinajs.cn/list=sh000001,sz399001,..."""
    result: Dict[str, Dict[str, Any]] = {}
    for line in text.splitlines():
        m = re.match(r'\s*var\s+hq_str_([a-z]{2}\d{6})="([^"]*)";?', line)
        if not m:
            continue
        full_sym, payload = m.group(1), m.group(2)
        parts = payload.split(",")
        if len(parts) < 10:
            continue
        code = full_sym[2:]
        name = parts[0].strip()
        pre_close = _sf(parts[2])
        close = _sf(parts[3])
        chg = close - pre_close
        pct_chg = (chg / pre_close * 100.0) if pre_close > 0 else 0.0
        turnover_yi = round(_sf(parts[9]) / 1e8, 2)
        result[code] = {
            "code": code,
            "name": name,
            "close": round(close, 3 if code.startswith("5") else 2),
            "pre_close": round(pre_close, 3 if code.startswith("5") else 2),
            "chg": round(chg, 3 if code.startswith("5") else 2),
            "pct_chg": round(pct_chg, 2),
            "turnover_yi": turnover_yi,
        }
    return result


def parse_tencent_kline(
    payload: Dict[str, Any],
    full_symbol: str,
    is_etf: bool = False,
) -> List[Dict[str, Any]]:
    """Parse response from https://web.ifzq.gtimg.cn/appstock/app/fqkline/get"""
    data_map = payload.get("data") or {}
    sym_data = data_map.get(full_symbol) or {}
    rows = sym_data.get("qfqday") or sym_data.get("day") or []
    digits = 3 if is_etf else 2
    bars: List[Dict[str, Any]] = []
    prev_close: Optional[float] = None
    for row in rows:
        if not isinstance(row, list) or len(row) < 6:
            continue
        d_str = str(row[0])[:10]
        open_p = round(_sf(row[1]), digits)
        close_p = round(_sf(row[2]), digits)
        high_p = round(_sf(row[3]), digits)
        low_p = round(_sf(row[4]), digits)
        vol = max(_si(row[5]), 0)
        if prev_close and prev_close > 0:
            pct = round((close_p - prev_close) / prev_close * 100.0, 2)
        else:
            pct = round((close_p - open_p) / open_p * 100.0, 2) if open_p > 0 else 0.0
        prev_close = close_p
        bars.append(
            {
                "date": d_str,
                "open": open_p,
                "high": max(high_p, open_p, close_p),
                "low": min(low_p, open_p, close_p),
                "close": close_p,
                "volume": vol,
                "pct_chg": pct,
            }
        )
    bars.sort(key=lambda x: x["date"])
    return bars


def parse_sina_kline(
    payload: List[Dict[str, Any]],
    is_etf: bool = False,
) -> List[Dict[str, Any]]:
    """Parse response from Sina CN_MarketData.getKLineData."""
    if not isinstance(payload, list):
        return []
    digits = 3 if is_etf else 2
    bars: List[Dict[str, Any]] = []
    prev_close: Optional[float] = None
    for row in payload:
        if not isinstance(row, dict):
            continue
        d_str = str(row.get("day", ""))[:10]
        if not d_str:
            continue
        open_p = round(_sf(row.get("open")), digits)
        high_p = round(_sf(row.get("high")), digits)
        low_p = round(_sf(row.get("low")), digits)
        close_p = round(_sf(row.get("close")), digits)
        vol = max(_si(row.get("volume")), 0)
        if prev_close and prev_close > 0:
            pct = round((close_p - prev_close) / prev_close * 100.0, 2)
        else:
            pct = round((close_p - open_p) / open_p * 100.0, 2) if open_p > 0 else 0.0
        prev_close = close_p
        bars.append(
            {
                "date": d_str,
                "open": open_p,
                "high": max(high_p, open_p, close_p),
                "low": min(low_p, open_p, close_p),
                "close": close_p,
                "volume": vol,
                "pct_chg": pct,
            }
        )
    bars.sort(key=lambda x: x["date"])
    return bars


def parse_tencent_minute(
    payload: Dict[str, Any],
    full_symbol: str,
    is_etf: bool = False,
) -> Tuple[Optional[float], List[Dict[str, Any]]]:
    """Parse response from https://web.ifzq.gtimg.cn/appstock/app/minute/query."""
    data_map = payload.get("data") or {}
    sym_data = data_map.get(full_symbol) or {}
    digits = 3 if is_etf else 2

    pre_close: Optional[float] = None
    qt_map = sym_data.get("qt") or {}
    qt_arr = qt_map.get(full_symbol)
    if isinstance(qt_arr, list) and len(qt_arr) > 4:
        pc = _sf(qt_arr[4])
        if pc > 0:
            pre_close = round(pc, digits)

    raw_lines = (sym_data.get("data") or {}).get("data") or []
    points: List[Dict[str, Any]] = []
    prev_cum_vol = 0
    cum_price_vol = 0.0
    cum_vol = 0

    for line in raw_lines:
        parts = str(line).strip().split()
        if len(parts) < 3:
            continue
        hhmm = parts[0]
        if len(hhmm) == 4 and hhmm.isdigit():
            t_str = f"{hhmm[:2]}:{hhmm[2:]}"
        else:
            t_str = hhmm
        price = round(_sf(parts[1]), digits)
        raw_cum_vol = max(_si(parts[2]), 0)
        # Tencent minute query reports cumulative volume; compute per-minute delta
        min_vol = max(raw_cum_vol - prev_cum_vol, 0) if raw_cum_vol >= prev_cum_vol else raw_cum_vol
        prev_cum_vol = raw_cum_vol

        if len(parts) >= 4 and _sf(parts[3]) > 0 and raw_cum_vol > 0:
            # parts[3] is cumulative turnover (元), raw_cum_vol is hands (100 shares)
            vwap_est = _sf(parts[3]) / (raw_cum_vol * 100.0)
            # Guard against unit differences (shares vs hands)
            if 0.5 * price <= vwap_est <= 1.5 * price:
                avg_price = round(vwap_est, digits)
            else:
                cum_price_vol += price * max(min_vol, 1)
                cum_vol += max(min_vol, 1)
                avg_price = round(cum_price_vol / cum_vol, digits)
        else:
            cum_price_vol += price * max(min_vol, 1)
            cum_vol += max(min_vol, 1)
            avg_price = round(cum_price_vol / cum_vol, digits)

        points.append(
            {
                "time": t_str,
                "price": price,
                "avg": avg_price,
                "volume": min_vol,
            }
        )

    return pre_close, points


def parse_cls_telegraph(payload: Dict[str, Any]) -> List[Dict[str, str]]:
    """Parse response from CLS direct nodeapi/updateTelegraphList."""
    roll_data = ((payload.get("data") or {}).get("roll_data")) or []
    items: List[Dict[str, str]] = []
    for row in roll_data:
        if not isinstance(row, dict):
            continue
        title = str(row.get("title") or "").strip()
        content = str(row.get("content") or row.get("brief") or "").strip()
        if not title and content:
            title = content[:48] + ("..." if len(content) > 48 else "")
        if not title:
            continue
        ctime = row.get("ctime")
        if isinstance(ctime, (int, float)) and ctime > 0:
            ts = dt.datetime.fromtimestamp(ctime, tz=BJ_TZ).strftime("%Y-%m-%d %H:%M")
        else:
            ts = str(row.get("time") or "")[:16]
        items.append(
            {
                "time": ts,
                "title": title,
                "summary": content[:180] if content else title,
                "source": "财联社",
            }
        )
    return items


def parse_sina_zhibo(payload: Dict[str, Any]) -> List[Dict[str, str]]:
    """Parse response from Sina 7x24 zhibo feed."""
    feed_list = ((((payload.get("result") or {}).get("data") or {}).get("feed")) or {}).get("list") or []
    items: List[Dict[str, str]] = []
    for row in feed_list:
        if not isinstance(row, dict):
            continue
        rich_text = str(row.get("rich_text") or "").strip()
        if not rich_text:
            continue
        # Strip leading 【title】 if present
        m = re.match(r"【([^】]+)】(.*)", rich_text)
        if m:
            title = m.group(1).strip()
            summary = m.group(2).strip() or title
        else:
            title = rich_text[:48] + ("..." if len(rich_text) > 48 else "")
            summary = rich_text
        ts = str(row.get("create_time") or "")[:16]
        items.append(
            {
                "time": ts,
                "title": title,
                "summary": summary[:180],
                "source": "新浪财经",
            }
        )
    return items


def parse_sina_sectors(
    text: str,
    top_n: int = 5,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Parse response from https://vip.stock.finance.sina.com.cn/q/view/newSinaHy.php."""
    m = re.search(r"S_Finance_bankuai_sinaindustry\s*=\s*(\{.*\})", text, re.S)
    if not m:
        return [], []
    raw_json = m.group(1).rstrip().rstrip(";")
    try:
        mapping = json.loads(raw_json)
    except json.JSONDecodeError:
        return [], []

    parsed: List[Dict[str, Any]] = []
    for val in mapping.values():
        parts = str(val).split(",")
        if len(parts) < 6:
            continue
        name = parts[1].strip()
        if not name:
            continue
        pct = round(_sf(parts[5]), 2)
        lead_name = parts[12].strip() if len(parts) > 12 else ""
        parsed.append({"name": name, "pct_chg": pct, "lead_name": lead_name})

    if not parsed:
        return [], []

    desc = sorted(parsed, key=lambda x: -x["pct_chg"])
    asc = sorted(parsed, key=lambda x: x["pct_chg"])

    hot_sectors = [
        {
            "name": x["name"],
            "pct_chg": x["pct_chg"],
            "tag": f"领涨·{x['lead_name']}" if x["lead_name"] else "领涨",
        }
        for x in desc[:top_n]
    ]
    cold_sectors = [
        {
            "name": x["name"],
            "pct_chg": x["pct_chg"],
            "tag": "领跌",
        }
        for x in asc[:top_n]
    ]
    return hot_sectors, cold_sectors


def fetch_sectors_sina(
    top_n: int = 5,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], str]:
    """Fetch hot & cold industry sectors from Sina newSinaHy.php."""
    try:
        text = _http_get_text(
            "https://vip.stock.finance.sina.com.cn/q/view/newSinaHy.php",
            headers={"Referer": "https://finance.sina.com.cn"},
            timeout=8.0,
            encoding="gbk",
        )
        hot, cold = parse_sina_sectors(text, top_n=top_n)
        if hot or cold:
            return hot, cold, "sina"
    except Exception:  # noqa: BLE001
        pass
    return [], [], "none"


# ---------------------------------------------------------------------------
# Live Multi-Source Failover Fetchers
# ---------------------------------------------------------------------------


def fetch_quotes_fallback(
    codes: List[str],
    is_index: bool = True,
) -> Tuple[Dict[str, Dict[str, Any]], str]:
    """Fetch quotes via Tencent qt.gtimg.cn (primary) -> Sina hq.sinajs.cn (fallback)."""
    full_syms = [to_full_symbol(c, is_index=is_index) for c in codes]
    sym_list = ",".join(full_syms)

    try:
        text = _http_get_text(
            f"https://qt.gtimg.cn/q={sym_list}",
            timeout=8.0,
            encoding="gbk",
        )
        parsed = parse_tencent_quotes(text)
        if parsed:
            return parsed, "tencent"
    except Exception:  # noqa: BLE001
        pass

    try:
        text = _http_get_text(
            f"https://hq.sinajs.cn/list={sym_list}",
            headers={"Referer": "https://finance.sina.com.cn"},
            timeout=8.0,
            encoding="gbk",
        )
        parsed = parse_sina_quotes(text)
        if parsed:
            return parsed, "sina"
    except Exception:  # noqa: BLE001
        pass

    return {}, "none"


def fetch_index_spot_akshare(ak: Any) -> Any:
    """Safely call akshare's index spot function across versions (1.20+ renamed it)."""
    if ak is None:
        return None
    if hasattr(ak, "index_zh_spot_em"):
        return ak.index_zh_spot_em()
    if hasattr(ak, "stock_zh_index_spot_em"):
        return ak.stock_zh_index_spot_em()
    return None


def fetch_index_hist_akshare(
    ak: Any,
    symbol: str,
    start_date: str,
    end_date: str,
) -> Any:
    """Safely call akshare's index history function (1.20.44 renamed index_zh_a_hist -> index_zh_hist_em)."""
    if ak is None:
        return None
    if hasattr(ak, "index_zh_hist_em"):
        return ak.index_zh_hist_em(
            symbol=symbol,
            period="daily",
            start_date=start_date,
            end_date=end_date,
        )
    if hasattr(ak, "index_zh_a_hist"):
        return ak.index_zh_a_hist(
            symbol=symbol,
            period="daily",
            start_date=start_date,
            end_date=end_date,
        )
    return None


def parse_em_breadth(payload: Dict[str, Any]) -> Tuple[int, int, int]:
    """Parse Eastmoney lightweight breadth payload (f104=up, f105=down, f106=flat across SH+SZ)."""
    diff = ((payload or {}).get("data") or {}).get("diff") or []
    if isinstance(diff, dict):
        rows = list(diff.values())
    elif isinstance(diff, list):
        rows = diff
    else:
        return 0, 0, 0
    up = sum(_si(r.get("f104"), 0) for r in rows if isinstance(r, dict))
    down = sum(_si(r.get("f105"), 0) for r in rows if isinstance(r, dict))
    flat = sum(_si(r.get("f106"), 0) for r in rows if isinstance(r, dict))
    return up, down, flat


def fetch_em_breadth() -> Tuple[int, int, int, str]:
    """Fetch A-share up/down/flat counts via Eastmoney's lightweight 2-index endpoint."""
    try:
        url = (
            "https://push2.eastmoney.com/api/qt/ulist.np/get"
            "?fltt=2&fields=f12,f104,f105,f106&secids=1.000001,0.399001"
        )
        payload = _http_get_json(url, timeout=6.0)
        up, down, flat = parse_em_breadth(payload)
        if up + down + flat > 0:
            return up, down, flat, "em_light"
    except Exception:  # noqa: BLE001
        pass
    return 0, 0, 0, "none"


def fetch_daily_kline_multi(
    ak: Any,
    code: str,
    is_etf: bool,
    start_ymd: str,
    end_ymd: str,
    days: int = 120,
) -> Tuple[List[Dict[str, Any]], str]:
    """Fetch ~120d daily OHLCV: akshare -> Tencent fqkline -> Sina CN_MarketData."""
    digits = 3 if is_etf else 2

    # 1. Primary: akshare
    if ak is not None:
        try:
            if is_etf:
                df = ak.fund_etf_hist_em(
                    symbol=code,
                    period="daily",
                    start_date=start_ymd,
                    end_date=end_ymd,
                    adjust="qfq",
                )
            else:
                df = ak.stock_zh_a_hist(
                    symbol=code,
                    period="daily",
                    start_date=start_ymd,
                    end_date=end_ymd,
                    adjust="qfq",
                )
            if df is not None and not df.empty:
                df = df.tail(days)
                bars: List[Dict[str, Any]] = []
                for _, r in df.iterrows():
                    d_str = str(r.get("日期", ""))[:10]
                    if not d_str:
                        continue
                    bars.append(
                        {
                            "date": d_str,
                            "open": round(_sf(r.get("开盘")), digits),
                            "high": round(_sf(r.get("最高")), digits),
                            "low": round(_sf(r.get("最低")), digits),
                            "close": round(_sf(r.get("收盘")), digits),
                            "volume": max(_si(r.get("成交量"), 0), 0),
                            "pct_chg": round(_sf(r.get("涨跌幅")), 2),
                        }
                    )
                if bars:
                    bars.sort(key=lambda x: x["date"])
                    return bars, "akshare_em"
        except Exception:  # noqa: BLE001
            pass

    full_sym = to_full_symbol(code, is_index=False)

    # 2. Fallback 1: Tencent fqkline
    try:
        url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={full_sym},day,,,{days},qfq"
        payload = _http_get_json(url, timeout=8.0)
        bars = parse_tencent_kline(payload, full_sym, is_etf=is_etf)
        if bars:
            return bars[-days:], "tencent"
    except Exception:  # noqa: BLE001
        pass

    # 3. Fallback 2: Sina CN_MarketData (sh/sz only)
    if full_sym.startswith(("sh", "sz")):
        try:
            url = (
                "https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/"
                f"CN_MarketData.getKLineData?symbol={full_sym}&scale=240&ma=no&datalen={days}"
            )
            payload = _http_get_json(url, headers={"Referer": "https://finance.sina.com.cn"}, timeout=8.0)
            bars = parse_sina_kline(payload, is_etf=is_etf)
            if bars:
                return bars[-days:], "sina"
        except Exception:  # noqa: BLE001
            pass

    return [], "none"


def fetch_intraday_multi(
    ak: Any,
    code: str,
    is_etf: bool,
) -> Tuple[Optional[float], List[Dict[str, Any]], str]:
    """Fetch intraday minute curve: Tencent minute/query -> akshare *_hist_min_em."""
    full_sym = to_full_symbol(code, is_index=False)
    digits = 3 if is_etf else 2

    # 1. Primary: Tencent minute query (fast & reliable from overseas IPs)
    if full_sym.startswith(("sh", "sz")):
        try:
            url = f"https://web.ifzq.gtimg.cn/appstock/app/minute/query?code={full_sym}"
            payload = _http_get_json(url, timeout=8.0)
            pre_close, points = parse_tencent_minute(payload, full_sym, is_etf=is_etf)
            if points:
                return pre_close, points, "tencent"
        except Exception:  # noqa: BLE001
            pass

    # 2. Fallback 1: akshare 1-min endpoint
    if ak is not None:
        try:
            if is_etf:
                df = ak.fund_etf_hist_min_em(symbol=code, period="1", adjust="")
            else:
                df = ak.stock_zh_a_hist_min_em(symbol=code, period="1", adjust="")
            if df is not None and not df.empty:
                # Filter to the most recent date present in the minute DataFrame
                last_day = str(df.iloc[-1].get("时间", ""))[:10]
                day_df = df[df["时间"].astype(str).str.startswith(last_day)]
                points: List[Dict[str, Any]] = []
                cum_pv = 0.0
                cum_v = 0
                for _, r in day_df.iterrows():
                    t_full = str(r.get("时间", ""))
                    t_str = t_full[11:16] if len(t_full) >= 16 else t_full
                    price = round(_sf(r.get("收盘")), digits)
                    vol = max(_si(r.get("成交量"), 0), 0)
                    avg = round(_sf(r.get("均价")), digits)
                    if avg <= 0:
                        cum_pv += price * max(vol, 1)
                        cum_v += max(vol, 1)
                        avg = round(cum_pv / cum_v, digits)
                    points.append({"time": t_str, "price": price, "avg": avg, "volume": vol})
                if points:
                    return None, points, "akshare_em"
        except Exception:  # noqa: BLE001
            pass

    return None, [], "none"


def fetch_news_multi(ak: Any) -> Tuple[List[Dict[str, str]], str]:
    """Fetch breaking news: akshare CLS -> CLS direct -> Sina 7x24 -> akshare EM."""
    # 1. Primary: akshare CLS
    if ak is not None:
        try:
            cls_df = ak.stock_info_global_cls(symbol="全部")
            if cls_df is not None and not cls_df.empty:
                items: List[Dict[str, str]] = []
                for _, r in cls_df.head(60).iterrows():
                    title = str(r.get("标题") or "").strip()
                    content = str(r.get("内容") or "").strip()
                    if not title and content:
                        title = content[:48] + ("..." if len(content) > 48 else "")
                    if not title:
                        continue
                    pub_date = str(r.get("发布日期") or "").strip()
                    pub_time = str(r.get("发布时间") or "").strip()
                    ts = f"{pub_date} {pub_time[:5]}".strip() if pub_date else pub_time[:16]
                    items.append(
                        {
                            "time": ts,
                            "title": title,
                            "summary": content[:180] if content else title,
                            "source": "财联社",
                        }
                    )
                if items:
                    return items, "akshare_cls"
        except Exception:  # noqa: BLE001
            pass

    # 2. Fallback 1: CLS direct API
    try:
        payload = _http_get_json(
            "https://www.cls.cn/nodeapi/updateTelegraphList?app=CailianpressWeb&os=web&rn=30",
            headers={"Referer": "https://www.cls.cn/telegraph"},
            timeout=8.0,
        )
        items = parse_cls_telegraph(payload)
        if items:
            return items, "cls_direct"
    except Exception:  # noqa: BLE001
        pass

    # 3. Fallback 2: Sina 7x24 zhibo
    try:
        payload = _http_get_json(
            "https://zhibo.sina.com.cn/api/zhibo/feed?page=1&page_size=30&zhibo_id=152",
            headers={"Referer": "https://finance.sina.com.cn"},
            timeout=8.0,
        )
        items = parse_sina_zhibo(payload)
        if items:
            return items, "sina_zhibo"
    except Exception:  # noqa: BLE001
        pass

    # 4. Fallback 3: akshare Eastmoney global news
    if ak is not None:
        try:
            em_df = ak.stock_info_global_em()
            if em_df is not None and not em_df.empty:
                items = []
                for _, r in em_df.head(40).iterrows():
                    title = str(r.get("标题") or "").strip()
                    summary = str(r.get("摘要") or title).strip()
                    if not title:
                        continue
                    ts = str(r.get("发布时间") or "").strip()[:16]
                    items.append(
                        {
                            "time": ts,
                            "title": title,
                            "summary": summary[:180],
                            "source": "东方财富",
                        }
                    )
                if items:
                    return items, "akshare_em"
        except Exception:  # noqa: BLE001
            pass

    return [], "none"
