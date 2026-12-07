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
import urllib.parse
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
            "quote_date": parts[30][:8] if parts[30][:8].isdigit() else None,
            "quote_time": parts[30][8:14],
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
            "quote_date": parts[30].replace("-", "") if len(parts) > 31 else None,
            "quote_time": parts[31].replace(":", "") if len(parts) > 31 else None,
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


CONCEPT_NOISE_RE = re.compile(
    r"昨日|连板|涨停|百元|低价|高价|微盘|破净|HS300|上证|深证|融资融券|转融券|"
    r"沪股通|深股通|MSCI|富时|标普|解禁|AB股|AH股|B股|ST"
)


def parse_em_sectors(
    payload: Dict[str, Any],
    board_kind: str = "industry",
    top_n: int = 5,
    is_cold: bool = False,
) -> List[Dict[str, Any]]:
    """Parse Eastmoney push2 clist/get industry or concept board payload."""
    diff = ((payload or {}).get("data") or {}).get("diff") or []
    if isinstance(diff, dict):
        rows = list(diff.values())
    elif isinstance(diff, list):
        rows = diff
    else:
        return []

    items: List[Dict[str, Any]] = []
    for r in rows:
        if not isinstance(r, dict):
            continue
        name = str(r.get("f14") or "").strip()
        if not name:
            continue
        if board_kind == "concept" and CONCEPT_NOISE_RE.search(name):
            continue
        code = str(r.get("f12") or "").strip()
        pct = round(_sf(r.get("f3")), 2)
        lead_name = str(r.get("f128") or "").strip()
        lead_code = str(r.get("f140") or "").strip()
        if is_cold:
            tag = "领跌"
        else:
            tag = f"领涨·{lead_name}" if lead_name else "领涨"
        items.append(
            {
                "code": code,
                "name": name,
                "board_kind": board_kind,
                "pct_chg": pct,
                "lead_name": lead_name,
                "lead_code": lead_code,
                "tag": tag,
            }
        )
        if len(items) >= top_n:
            break
    return items


def fetch_sectors_em(
    top_n: int = 5,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]], str]:
    """Fetch Eastmoney industry (hot/cold) + concept (hot/cold) boards."""
    base = (
        "https://push2.eastmoney.com/api/qt/clist/get"
        "?pn=1&np=1&ut=bd1d9ddb04089700cf9c27f6f7426281&fltt=2&invt=2&fid=f3"
        "&fields=f12,f14,f2,f3,f62,f128,f136,f140"
    )
    hot_ind: List[Dict[str, Any]] = []
    cold_ind: List[Dict[str, Any]] = []
    hot_con: List[Dict[str, Any]] = []
    cold_con: List[Dict[str, Any]] = []

    try:
        hot_ind = parse_em_sectors(
            _http_get_json(f"{base}&pz=8&po=1&fs=m:90+t:2+f:!50", timeout=6.0),
            board_kind="industry",
            top_n=top_n,
            is_cold=False,
        )
        cold_ind = parse_em_sectors(
            _http_get_json(f"{base}&pz=8&po=0&fs=m:90+t:2+f:!50", timeout=6.0),
            board_kind="industry",
            top_n=top_n,
            is_cold=True,
        )
    except Exception:  # noqa: BLE001
        pass

    try:
        hot_con = parse_em_sectors(
            _http_get_json(f"{base}&pz=25&po=1&fs=m:90+t:3+f:!50", timeout=6.0),
            board_kind="concept",
            top_n=top_n,
            is_cold=False,
        )
        cold_con = parse_em_sectors(
            _http_get_json(f"{base}&pz=25&po=0&fs=m:90+t:3+f:!50", timeout=6.0),
            board_kind="concept",
            top_n=top_n,
            is_cold=True,
        )
    except Exception:  # noqa: BLE001
        pass

    if hot_ind or cold_ind or hot_con or cold_con:
        return hot_ind, cold_ind, {"hot": hot_con, "cold": cold_con}, "em_sectors"
    return [], [], {"hot": [], "cold": []}, "none"


def parse_lhb_datacenter_rows(
    trade_date: str,
    stock_rows: List[Dict[str, Any]],
    buy_rows: List[Dict[str, Any]],
    sell_rows: List[Dict[str, Any]],
    matcher: Any,
    max_items: int = 35,
) -> Optional[Dict[str, Any]]:
    """Parse Eastmoney DataCenter bulk LHB stock/buy/sell rows into graded lhb.json payload."""
    if not stock_rows:
        return None

    # Deduplicate stocks by SECURITY_CODE, keeping largest turnover/net_amt row
    dedup_stocks: Dict[str, Dict[str, Any]] = {}
    for r in stock_rows:
        if not isinstance(r, dict):
            continue
        code = str(r.get("SECURITY_CODE") or "").strip().zfill(6)
        if not code:
            continue
        amt = abs(_sf(r.get("ACCUM_AMOUNT"))) or abs(_sf(r.get("BILLBOARD_NET_AMT")))
        prev = dedup_stocks.get(code)
        if prev is None or amt > prev["_score"]:
            dedup_stocks[code] = {"row": r, "_score": amt}

    # Group buy & sell seats by SECURITY_CODE
    buy_by_code: Dict[str, List[Dict[str, Any]]] = {}
    buy_seen: Dict[str, set] = {}
    for sr in buy_rows:
        if not isinstance(sr, dict):
            continue
        code = str(sr.get("SECURITY_CODE") or "").strip().zfill(6)
        dept = str(sr.get("OPERATEDEPT_NAME") or "").strip()
        if not code or not dept:
            continue
        buy_wan = round(_sf(sr.get("BUY")) / 1e4, 2)
        sell_wan = round(_sf(sr.get("SELL")) / 1e4, 2)
        key = (dept, buy_wan, sell_wan)
        seen = buy_seen.setdefault(code, set())
        if key in seen:
            continue
        seen.add(key)
        buy_by_code.setdefault(code, []).append(
            {"name": dept, "buy_wan": buy_wan, "sell_wan": sell_wan}
        )

    sell_by_code: Dict[str, List[Dict[str, Any]]] = {}
    sell_seen: Dict[str, set] = {}
    for sr in sell_rows:
        if not isinstance(sr, dict):
            continue
        code = str(sr.get("SECURITY_CODE") or "").strip().zfill(6)
        dept = str(sr.get("OPERATEDEPT_NAME") or "").strip()
        if not code or not dept:
            continue
        buy_wan = round(_sf(sr.get("BUY")) / 1e4, 2)
        sell_wan = round(_sf(sr.get("SELL")) / 1e4, 2)
        key = (dept, buy_wan, sell_wan)
        seen = sell_seen.setdefault(code, set())
        if key in seen:
            continue
        seen.add(key)
        sell_by_code.setdefault(code, []).append(
            {"name": dept, "buy_wan": buy_wan, "sell_wan": sell_wan}
        )

    # Sort stocks by absolute BILLBOARD_NET_AMT desc, take top max_items
    ranked = sorted(
        (v["row"] for v in dedup_stocks.values()),
        key=lambda r: -abs(_sf(r.get("BILLBOARD_NET_AMT"))),
    )[:max_items]

    items: List[Dict[str, Any]] = []
    for r in ranked:
        code = str(r.get("SECURITY_CODE") or "").strip().zfill(6)
        name = str(r.get("SECURITY_NAME_ABBR") or "").strip()
        pct_chg = round(_sf(r.get("CHANGE_RATE")), 2)
        close = round(_sf(r.get("CLOSE_PRICE")), 2)
        turnover_yi = round(_sf(r.get("ACCUM_AMOUNT")) / 1e8, 2)
        if turnover_yi <= 0:
            turnover_yi = round((_sf(r.get("BILLBOARD_BUY_AMT")) + _sf(r.get("BILLBOARD_SELL_AMT"))) / 1e8, 2)
        net_amt = r.get("BILLBOARD_NET_AMT")
        net_buy_wan_override = round(_sf(net_amt) / 1e4, 2) if net_amt is not None else None

        raw_buy = sorted(buy_by_code.get(code, []), key=lambda x: -x["buy_wan"])[:5]
        raw_sell = sorted(sell_by_code.get(code, []), key=lambda x: -x["sell_wan"])[:5]
        if not raw_buy and not raw_sell:
            continue

        graded = matcher.grade_lhb_item(
            code=code,
            name=name,
            pct_chg=pct_chg,
            close=close,
            turnover_yi=max(turnover_yi, 0.01),
            raw_buy_seats=raw_buy,
            raw_sell_seats=raw_sell,
            net_buy_wan_override=net_buy_wan_override,
        )
        items.append(graded)

    if not items:
        return None

    grade_order = {"S": 0, "A": 1, "C": 2}
    items.sort(
        key=lambda x: (
            grade_order.get(x["grade"], 9),
            0 if x["tradable"] else 1,
            -x["net_buy_wan"],
        )
    )
    return {
        "trade_date": trade_date,
        "summary": {
            "total": len(items),
            "s_count": sum(1 for x in items if x["grade"] == "S"),
            "a_count": sum(1 for x in items if x["grade"] == "A"),
            "c_count": sum(1 for x in items if x["grade"] == "C"),
        },
        "items": items,
    }


def _dc_get(params: Dict[str, Any], timeout: float = 10.0) -> Dict[str, Any]:
    qs = urllib.parse.urlencode(params)
    url = f"https://datacenter-web.eastmoney.com/api/data/v1/get?{qs}"
    return _http_get_json(url, headers={"Referer": "https://data.eastmoney.com/stock/tradedetail.html"}, timeout=timeout)


def fetch_lhb_datacenter_em(
    matcher: Any,
    max_items: int = 35,
) -> Tuple[Optional[Dict[str, Any]], str]:
    """Fetch latest published LHB via Eastmoney DataCenter in 3-5 bulk HTTP requests."""
    try:
        # Step 1: Latest published TRADE_DATE
        latest_resp = _dc_get(
            {
                "reportName": "RPT_DAILYBILLBOARD_DETAILSNEW",
                "columns": "TRADE_DATE",
                "pageNumber": 1,
                "pageSize": 1,
                "sortTypes": -1,
                "sortColumns": "TRADE_DATE",
            }
        )
        latest_rows = ((latest_resp.get("result") or {}).get("data")) or []
        if not latest_rows:
            return None, "none"
        latest_date = str(latest_rows[0].get("TRADE_DATE") or "")[:10]
        if len(latest_date) != 10:
            return None, "none"

        flt = f"(TRADE_DATE='{latest_date}')"

        # Step 2: All LHB stocks on latest_date
        stocks_resp = _dc_get(
            {
                "reportName": "RPT_DAILYBILLBOARD_DETAILSNEW",
                "columns": "ALL",
                "filter": flt,
                "pageNumber": 1,
                "pageSize": 200,
                "sortTypes": -1,
                "sortColumns": "BILLBOARD_NET_AMT",
            }
        )
        stock_rows = ((stocks_resp.get("result") or {}).get("data")) or []
        if not stock_rows:
            return None, "none"

        # Step 3: Bulk buy & sell seats (paginate page 2 if pages > 1)
        def fetch_all_seats(report_name: str) -> List[Dict[str, Any]]:
            r1 = _dc_get(
                {
                    "reportName": report_name,
                    "columns": "ALL",
                    "filter": flt,
                    "pageNumber": 1,
                    "pageSize": 500,
                }
            )
            res = r1.get("result") or {}
            rows = list(res.get("data") or [])
            pages = int(res.get("pages") or 1)
            if pages > 1:
                r2 = _dc_get(
                    {
                        "reportName": report_name,
                        "columns": "ALL",
                        "filter": flt,
                        "pageNumber": 2,
                        "pageSize": 500,
                    }
                )
                rows.extend((r2.get("result") or {}).get("data") or [])
            return rows

        buy_rows = fetch_all_seats("RPT_BILLBOARD_DAILYDETAILSBUY")
        sell_rows = fetch_all_seats("RPT_BILLBOARD_DAILYDETAILSSELL")

        parsed = parse_lhb_datacenter_rows(
            trade_date=latest_date,
            stock_rows=stock_rows,
            buy_rows=buy_rows,
            sell_rows=sell_rows,
            matcher=matcher,
            max_items=max_items,
        )
        if parsed:
            return parsed, "em_datacenter"
    except Exception:  # noqa: BLE001
        pass
    return None, "none"


# ---------------------------------------------------------------------------
# Live Multi-Source Failover Fetchers
# ---------------------------------------------------------------------------


def fetch_quotes(codes: List[str], source: str, is_index: bool = False) -> Dict[str, Dict[str, Any]]:
    """Fetch one independent quote source in bounded batches."""
    symbols = list(dict.fromkeys(to_full_symbol(code, is_index=is_index) for code in codes))
    quotes: Dict[str, Dict[str, Any]] = {}
    for offset in range(0, len(symbols), 80):
        batch = ",".join(symbols[offset:offset + 80])
        try:
            if source == "tencent":
                raw = _http_get_text(f"https://qt.gtimg.cn/q={batch}", timeout=8.0, encoding="gbk")
                quotes.update(parse_tencent_quotes(raw))
            elif source == "sina":
                raw = _http_get_text(
                    f"https://hq.sinajs.cn/list={batch}", timeout=8.0, encoding="gbk",
                    headers={"Referer": "https://finance.sina.com.cn"},
                )
                quotes.update(parse_sina_quotes(raw))
        except (OSError, ValueError):
            continue
    return quotes


def fetch_quotes_fallback(
    codes: List[str],
    is_index: bool = True,
) -> Tuple[Dict[str, Dict[str, Any]], str]:
    """Fetch quotes via Tencent first, then Sina."""
    for source in ("tencent", "sina"):
        quotes = fetch_quotes(codes, source, is_index)
        if quotes:
            return quotes, source
    return {}, "none"


def quotes_comparable(primary: Dict[str, Any], secondary: Optional[Dict[str, Any]]) -> bool:
    """Require the same trading date and minute before comparing independent quotes."""
    return bool(
        secondary and primary.get("quote_date") and primary["quote_date"] == secondary.get("quote_date")
        and primary.get("quote_time") and primary["quote_time"][:4] == (secondary.get("quote_time") or "")[:4]
        and primary.get("close") and primary.get("pre_close")
        and secondary.get("close") and secondary.get("pre_close")
    )


def quote_anomalies(quote: Dict[str, Any], secondary: Optional[Dict[str, Any]] = None) -> List[str]:
    """Check pre-close arithmetic and compare quotes timestamped in the same minute."""
    anomalies = []
    close = quote.get("close")
    pre_close = quote.get("pre_close")
    pct = quote.get("pct_chg")
    if close and pre_close and pct is not None:
        difference = abs((close / pre_close - 1) * 100 - pct)
        if difference > 0.5:
            anomalies.append(f'{quote["code"]} 前收复算偏差 {difference:.2f} 个百分点')
    if quotes_comparable(quote, secondary) and pct is not None and secondary["pct_chg"] is not None:
        difference = abs(pct - secondary["pct_chg"])
        if difference > 0.5:
            anomalies.append(f'{quote["code"]} 双源涨跌幅偏差 {difference:.2f} 个百分点')
    return anomalies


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
