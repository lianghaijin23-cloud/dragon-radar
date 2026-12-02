#!/usr/bin/env python3
"""Dragon Radar — A-share 现代龙头战法 3.0 data fetcher & strategy analyzer.

Usage:
    python3 scripts/fetch_and_analyze.py --mode demo --out web/public/data
    python3 scripts/fetch_and_analyze.py --mode auto --out web/public/data
    python3 scripts/fetch_and_analyze.py --mode live --out web/public/data
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple, TypeVar

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from demo_data import build_demo_dataset
from news_classifier import classify_news_item
from seat_matcher import (
    DEFAULT_SEATS_PATH,
    SeatMatcher,
    classify_board,
    evaluate_abnormal_risk,
    evaluate_sentiment,
)

T = TypeVar("T")
BJ_TZ = dt.timezone(dt.timedelta(hours=8))

TARGET_INDICES = [
    ("000001", "上证指数"),
    ("399001", "深证成指"),
    ("399006", "创业板指"),
    ("000688", "科创50"),
    ("899050", "北证50"),
]

TARGET_ETFS = [
    ("588000", "科创50ETF", "硬科技风向标"),
    ("510300", "沪深300ETF", "权重大盘锚"),
]

ETF_CODES = {code for code, _, _ in TARGET_ETFS}


def now_bj() -> dt.datetime:
    return dt.datetime.now(BJ_TZ)


def determine_live_mode(ts: Optional[dt.datetime] = None) -> str:
    """Return 'intraday' during A-share trading hours (09:15-15:05), else 'post_market'."""
    t = ts or now_bj()
    if t.weekday() < 5:
        hhmm = t.hour * 100 + t.minute
        if 915 <= hhmm <= 1505:
            return "intraday"
    return "post_market"


def retry_call(
    fn: Callable[[], T],
    retries: int = 2,
    delay: float = 1.5,
    label: str = "api",
) -> T:
    """Call fn with simple backoff retries."""
    last_err: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            return fn()
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if attempt < retries:
                time.sleep(delay * (attempt + 1))
    raise RuntimeError(f"{label} failed after {retries + 1} attempts: {last_err}") from last_err


def safe_float(val: Any, default: float = 0.0) -> float:
    try:
        if val is None:
            return default
        s = str(val).strip().replace("%", "").replace(",", "")
        if not s or s.lower() in ("nan", "none", "-", "--"):
            return default
        return float(s)
    except (ValueError, TypeError):
        return default


def safe_int(val: Any, default: int = 0) -> int:
    return int(round(safe_float(val, float(default))))


def load_existing_json(path: Path) -> Optional[Dict[str, Any]]:
    if path.exists():
        try:
            with path.open("r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:  # noqa: BLE001
            return None
    return None


def write_json(path: Path, data: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def get_latest_trade_date(ak: Any, date_override: Optional[str] = None) -> str:
    """Return YYYYMMDD trade date string."""
    if date_override:
        return date_override.replace("-", "")
    today = now_bj()
    try:
        cal_df = retry_call(lambda: ak.tool_trade_date_hist_sina(), retries=1, label="trade_calendar")
        today_str = today.strftime("%Y-%m-%d")
        dates = [str(d)[:10] for d in cal_df["trade_date"].tolist() if str(d)[:10] <= today_str]
        if dates:
            latest = dates[-1]
            if latest == today_str and (today.hour * 100 + today.minute) < 925 and len(dates) >= 2:
                latest = dates[-2]
            return latest.replace("-", "")
    except Exception:  # noqa: BLE001
        pass
    d = today.date()
    while d.weekday() >= 5:
        d -= dt.timedelta(days=1)
    return d.strftime("%Y%m%d")


def fetch_live_market(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    warnings: List[str],
    zt_count: Optional[int] = None,
    dt_count: Optional[int] = None,
    zb_count: Optional[int] = None,
    promotion_rate: Optional[float] = None,
) -> Optional[Dict[str, Any]]:
    """Fetch indices, breadth, turnover, ETF radar, and hot/cold sectors."""
    indices: List[Dict[str, Any]] = []
    sh_pct = 0.0
    total_turnover_yi = 0.0

    try:
        idx_df = retry_call(lambda: ak.stock_zh_index_spot_em(), retries=2, label="indices_em")
        code_col = "代码"
        for code, default_name in TARGET_INDICES:
            row_df = idx_df[idx_df[code_col].astype(str).str.endswith(code)]
            if not row_df.empty:
                row = row_df.iloc[0]
                pct = round(safe_float(row.get("涨跌幅")), 2)
                close = round(safe_float(row.get("最新价")), 2)
                chg = round(safe_float(row.get("涨跌额")), 2)
                amt_yi = round(safe_float(row.get("成交额")) / 1e8, 2)
                indices.append(
                    {
                        "code": code,
                        "name": str(row.get("名称") or default_name),
                        "close": close,
                        "pct_chg": pct,
                        "chg": chg,
                        "turnover_yi": amt_yi,
                    }
                )
                if code == "000001":
                    sh_pct = pct
                if code in ("000001", "399001"):
                    total_turnover_yi += amt_yi
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"指数行情获取失败: {exc}")

    up = down = flat = 0
    spot_turnover_yi = 0.0
    try:
        spot_df = retry_call(lambda: ak.stock_zh_a_spot_em(), retries=2, label="a_spot_em")
        pct_series = spot_df["涨跌幅"].apply(safe_float)
        up = int((pct_series > 0).sum())
        down = int((pct_series < 0).sum())
        flat = int((pct_series == 0).sum())
        spot_turnover_yi = round(float(spot_df["成交额"].apply(safe_float).sum()) / 1e8, 2)
        if spot_turnover_yi > 0:
            total_turnover_yi = spot_turnover_yi
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"全市场涨跌家数获取失败: {exc}")

    if not indices and up == 0 and down == 0:
        return None

    prev_turnover_yi = total_turnover_yi
    turnover_delta_yi = 0.0
    try:
        end_d = trade_date_ymd
        start_d = (dt.datetime.strptime(trade_date_ymd, "%Y%m%d") - dt.timedelta(days=15)).strftime("%Y%m%d")
        sh_hist = retry_call(
            lambda: ak.index_zh_a_hist(symbol="000001", period="daily", start_date=start_d, end_date=end_d),
            retries=1,
            label="sh_hist",
        )
        sz_hist = retry_call(
            lambda: ak.index_zh_a_hist(symbol="399001", period="daily", start_date=start_d, end_date=end_d),
            retries=1,
            label="sz_hist",
        )
        if len(sh_hist) >= 2 and len(sz_hist) >= 2:
            prev_sh = safe_float(sh_hist.iloc[-2].get("成交额")) / 1e8
            prev_sz = safe_float(sz_hist.iloc[-2].get("成交额")) / 1e8
            if prev_sh + prev_sz > 0:
                prev_turnover_yi = round(prev_sh + prev_sz, 2)
                turnover_delta_yi = round(total_turnover_yi - prev_turnover_yi, 2)
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"昨日成交额对比获取失败: {exc}")

    limit_up = zt_count if zt_count is not None else 0
    limit_down = dt_count if dt_count is not None else 0
    broken_boards = zb_count if zb_count is not None else 0
    seal_denom = limit_up + broken_boards
    seal_rate = round((limit_up / seal_denom) * 100.0, 1) if seal_denom > 0 else 0.0

    breadth = {
        "up": up,
        "down": down,
        "flat": flat,
        "limit_up": limit_up,
        "limit_down": limit_down,
        "broken_boards": broken_boards,
        "seal_rate": seal_rate,
        "promotion_rate": round(promotion_rate or 0.0, 1),
    }

    phase, phase_level, position_advice = evaluate_sentiment(
        breadth=breadth,
        turnover_yi=round(total_turnover_yi, 2),
        turnover_delta_yi=turnover_delta_yi,
        sh_pct_chg=sh_pct,
    )

    etf_radar: List[Dict[str, Any]] = []
    try:
        etf_df = retry_call(lambda: ak.fund_etf_spot_em(), retries=2, label="etf_spot_em")
        for code, default_name, role_prefix in TARGET_ETFS:
            row_df = etf_df[etf_df["代码"].astype(str) == code]
            if not row_df.empty:
                row = row_df.iloc[0]
                pct = round(safe_float(row.get("涨跌幅")), 2)
                price = round(safe_float(row.get("最新价")), 3)
                amt_yi = round(safe_float(row.get("成交额")) / 1e8, 2)
                hint = (
                    "放量走强，风险偏好回升"
                    if pct >= 1.0
                    else ("逆势微红，承接尚可" if pct >= 0 else "缩量回踩，观察均线支撑")
                )
                etf_radar.append(
                    {
                        "code": code,
                        "name": str(row.get("名称") or default_name),
                        "price": price,
                        "pct_chg": pct,
                        "turnover_yi": amt_yi,
                        "role": f"{role_prefix} · {hint}",
                    }
                )
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"ETF风向标获取失败: {exc}")

    hot_sectors: List[Dict[str, Any]] = []
    cold_sectors: List[Dict[str, Any]] = []
    try:
        sec_df = retry_call(lambda: ak.stock_board_industry_name_em(), retries=2, label="industry_em")
        sec_df = sec_df.copy()
        sec_df["_pct"] = sec_df["涨跌幅"].apply(safe_float)
        top_df = sec_df.sort_values("_pct", ascending=False).head(4)
        bot_df = sec_df.sort_values("_pct", ascending=True).head(4)
        for _, r in top_df.iterrows():
            leader = str(r.get("领涨股票", ""))
            up_cnt = safe_int(r.get("上涨家数"), 0)
            hot_sectors.append(
                {
                    "name": str(r.get("板块名称", "")),
                    "pct_chg": round(safe_float(r.get("涨跌幅")), 2),
                    "tag": f"{up_cnt}家上涨 · 领涨 {leader}" if leader else f"{up_cnt}家上涨",
                }
            )
        for _, r in bot_df.iterrows():
            down_cnt = safe_int(r.get("下跌家数"), 0)
            cold_sectors.append(
                {
                    "name": str(r.get("板块名称", "")),
                    "pct_chg": round(safe_float(r.get("涨跌幅")), 2),
                    "tag": f"{down_cnt}家下跌 · 资金流出",
                }
            )
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"行业板块热度获取失败: {exc}")

    return {
        "trade_date": trade_date_iso,
        "phase": phase,
        "phase_level": phase_level,
        "position_advice": position_advice,
        "indices": indices,
        "turnover": {
            "total_yi": round(total_turnover_yi, 2),
            "delta_yi": turnover_delta_yi,
            "prev_yi": round(prev_turnover_yi, 2),
        },
        "breadth": breadth,
        "etf_radar": etf_radar,
        "hot_sectors": hot_sectors,
        "cold_sectors": cold_sectors,
    }


def fetch_live_ladders(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    warnings: List[str],
) -> Tuple[Optional[Dict[str, Any]], Dict[str, Any]]:
    """Fetch limit-up ladders, 688 radar, broken boards count, and limit-down list."""
    stats: Dict[str, Any] = {
        "zt_count": None,
        "dt_count": None,
        "zb_count": None,
        "promotion_rate": None,
    }

    zt_df = None
    try:
        zt_df = retry_call(lambda: ak.stock_zt_pool_em(date=trade_date_ymd), retries=2, label="zt_pool")
        stats["zt_count"] = int(len(zt_df))
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"涨停池获取失败: {exc}")

    try:
        zb_df = retry_call(lambda: ak.stock_zt_pool_zbgc_em(date=trade_date_ymd), retries=2, label="zb_pool")
        stats["zb_count"] = int(len(zb_df))
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"炸板池获取失败: {exc}")

    dt_list: List[Dict[str, Any]] = []
    try:
        dt_df = retry_call(lambda: ak.stock_zt_pool_dtgc_em(date=trade_date_ymd), retries=2, label="dt_pool")
        stats["dt_count"] = int(len(dt_df))
        for _, r in dt_df.head(15).iterrows():
            code = str(r.get("代码", "")).zfill(6)
            board_type, tradable = classify_board(code)
            sector = str(r.get("所属行业", ""))
            dt_list.append(
                {
                    "code": code,
                    "name": str(r.get("名称", "")),
                    "board_type": board_type,
                    "tradable": tradable,
                    "pct_chg": round(safe_float(r.get("涨跌幅"), -10.0), 2),
                    "turnover_yi": round(safe_float(r.get("成交额")) / 1e8, 2),
                    "sector": sector,
                    "reason": f"{sector}跌停退潮，严禁无脑抄底" if sector else "跌停高危，严禁无脑抄底",
                }
            )
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"跌停池获取失败: {exc}")

    if zt_df is None:
        return None, stats

    try:
        prev_df = retry_call(
            lambda: ak.stock_zt_pool_previous_em(date=trade_date_ymd),
            retries=1,
            label="prev_zt_pool",
        )
        if len(prev_df) > 0:
            zt_codes = set(zt_df["代码"].astype(str).str.zfill(6).tolist())
            prev_codes = set(prev_df["代码"].astype(str).str.zfill(6).tolist())
            promoted = len(zt_codes & prev_codes)
            stats["promotion_rate"] = round((promoted / len(prev_codes)) * 100.0, 1)
    except Exception:  # noqa: BLE001
        pass

    grouped: Dict[int, List[Dict[str, Any]]] = {}
    radar_688: List[Dict[str, Any]] = []
    max_boards = 1

    for _, r in zt_df.iterrows():
        code = str(r.get("代码", "")).zfill(6)
        name = str(r.get("名称", ""))
        board_type, tradable = classify_board(code)
        boards = max(safe_int(r.get("连板数"), 1), 1)
        pct_chg = round(safe_float(r.get("涨跌幅"), 10.0), 2)
        turnover_yi = round(safe_float(r.get("成交额")) / 1e8, 2)
        sector = str(r.get("所属行业", ""))
        first_seal = str(r.get("首次封板时间", ""))
        if len(first_seal) == 6 and first_seal.isdigit():
            first_seal = f"{first_seal[0:2]}:{first_seal[2:4]}:{first_seal[4:6]}"
        open_count = safe_int(r.get("炸板次数"), 0)
        approx_10d = round(min(boards * (20.0 if board_type in ("创业板", "科创板") else 10.5), 160.0), 1)
        abnormal_risk = evaluate_abnormal_risk(approx_10d, boards)

        if not tradable:
            radar_688.append(
                {
                    "code": code,
                    "name": name,
                    "board_type": board_type,
                    "tradable": False,
                    "pct_chg": pct_chg,
                    "turnover_yi": turnover_yi,
                    "sector": sector,
                    "note": f"{boards}连板 · 无科创板权限仅作情绪风向标观察",
                }
            )
        else:
            if boards >= 2:
                risk_note = "高位临近异动红线，注意公告排雷" if abnormal_risk != "safe" else ""
                grouped.setdefault(boards, []).append(
                    {
                        "code": code,
                        "name": name,
                        "board_type": board_type,
                        "tradable": True,
                        "pct_chg": pct_chg,
                        "turnover_yi": turnover_yi,
                        "sector": sector,
                        "first_seal_time": first_seal,
                        "open_count": open_count,
                        "abnormal_10d_pct": approx_10d,
                        "abnormal_risk": abnormal_risk,
                        "risk_note": risk_note,
                    }
                )
                max_boards = max(max_boards, boards)

    ladders_groups = []
    for b in sorted(grouped.keys(), reverse=True):
        stocks = sorted(grouped[b], key=lambda x: -x["turnover_yi"])
        ladders_groups.append({"boards": b, "count": len(stocks), "stocks": stocks})

    return (
        {
            "trade_date": trade_date_iso,
            "max_boards": max_boards,
            "total_limit_up": int(len(zt_df)),
            "ladders": ladders_groups,
            "radar_688": radar_688,
            "limit_down_list": dt_list,
        },
        stats,
    )


def fetch_live_lhb(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    matcher: SeatMatcher,
    warnings: List[str],
    max_items: int = 18,
) -> Optional[Dict[str, Any]]:
    """Fetch LHB list and per-stock buy5/sell5 seat details, then grade each item."""
    try:
        lhb_df = retry_call(
            lambda: ak.stock_lhb_detail_em(start_date=trade_date_ymd, end_date=trade_date_ymd),
            retries=2,
            label="lhb_detail",
        )
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"龙虎榜列表获取失败: {exc}")
        return None

    if lhb_df is None or lhb_df.empty:
        warnings.append(f"{trade_date_ymd} 暂未公布龙虎榜数据")
        return None

    lhb_df = lhb_df.copy()
    lhb_df["_code"] = lhb_df["代码"].astype(str).str.zfill(6)
    lhb_df["_amt"] = lhb_df["龙虎榜成交额"].apply(safe_float) if "龙虎榜成交额" in lhb_df.columns else 0.0
    lhb_df = lhb_df.sort_values("_amt", ascending=False).drop_duplicates(subset=["_code"]).head(max_items)

    items: List[Dict[str, Any]] = []
    for _, row in lhb_df.iterrows():
        code = str(row["_code"])
        name = str(row.get("名称", ""))
        pct_chg = safe_float(row.get("涨跌幅"))
        close = safe_float(row.get("收盘价"))
        turnover_yi = safe_float(row.get("市场总成交额")) / 1e8
        if turnover_yi <= 0:
            turnover_yi = safe_float(row.get("龙虎榜成交额")) / 1e8

        raw_buy: List[Dict[str, Any]] = []
        raw_sell: List[Dict[str, Any]] = []
        try:
            buy_df = retry_call(
                lambda c=code: ak.stock_lhb_stock_detail_em(symbol=c, date=trade_date_ymd, flag="买入"),
                retries=1,
                delay=0.6,
                label=f"lhb_buy_{code}",
            )
            for _, sr in buy_df.head(5).iterrows():
                raw_buy.append(
                    {
                        "name": str(sr.get("交易营业部名称", "")),
                        "buy_wan": safe_float(sr.get("买入金额")) / 1e4,
                        "sell_wan": safe_float(sr.get("卖出金额")) / 1e4,
                    }
                )
        except Exception:  # noqa: BLE001
            pass

        try:
            sell_df = retry_call(
                lambda c=code: ak.stock_lhb_stock_detail_em(symbol=c, date=trade_date_ymd, flag="卖出"),
                retries=1,
                delay=0.6,
                label=f"lhb_sell_{code}",
            )
            for _, sr in sell_df.head(5).iterrows():
                raw_sell.append(
                    {
                        "name": str(sr.get("交易营业部名称", "")),
                        "buy_wan": safe_float(sr.get("买入金额")) / 1e4,
                        "sell_wan": safe_float(sr.get("卖出金额")) / 1e4,
                    }
                )
        except Exception:  # noqa: BLE001
            pass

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
        "trade_date": trade_date_iso,
        "summary": {
            "total": len(items),
            "s_count": sum(1 for x in items if x["grade"] == "S"),
            "a_count": sum(1 for x in items if x["grade"] == "A"),
            "c_count": sum(1 for x in items if x["grade"] == "C"),
        },
        "items": items,
    }


def collect_target_symbols(
    market_data: Optional[Dict[str, Any]],
    ladders_data: Optional[Dict[str, Any]],
    lhb_data: Optional[Dict[str, Any]],
    max_symbols: int = 40,
) -> List[Dict[str, Any]]:
    """Collect unique symbols from ladders, lhb, and etf_radar in priority order."""
    seen: Dict[str, Dict[str, Any]] = {}

    def add(code: str, name: str, board_type: str, is_etf: bool = False) -> None:
        c = str(code).strip().zfill(6)
        if not c or c in seen:
            return
        seen[c] = {"code": c, "name": name, "board_type": board_type, "is_etf": is_etf}

    if market_data:
        for etf in market_data.get("etf_radar", []):
            add(etf["code"], etf["name"], "ETF", is_etf=True)

    if lhb_data:
        for item in lhb_data.get("items", []):
            add(item["code"], item["name"], item.get("board_type", "主板"))

    if ladders_data:
        for grp in ladders_data.get("ladders", []):
            for st in grp.get("stocks", []):
                add(st["code"], st["name"], st.get("board_type", "主板"))
        for st in ladders_data.get("radar_688", []):
            add(st["code"], st["name"], st.get("board_type", "科创板"))
        for st in ladders_data.get("limit_down_list", []):
            add(st["code"], st["name"], st.get("board_type", "主板"))

    return list(seen.values())[:max_symbols]


def fetch_live_klines(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    symbols: List[Dict[str, Any]],
    warnings: List[str],
    days: int = 60,
) -> Optional[Dict[str, Any]]:
    """Fetch ~60 trading days of daily OHLCV bars for each target symbol."""
    if not symbols:
        return None

    end_dt = dt.datetime.strptime(trade_date_ymd, "%Y%m%d")
    start_ymd = (end_dt - dt.timedelta(days=days * 2 + 20)).strftime("%Y%m%d")
    stocks: Dict[str, Any] = {}
    failed = 0

    for sym in symbols:
        code = sym["code"]
        is_etf = bool(sym.get("is_etf")) or code in ETF_CODES
        try:
            if is_etf:
                df = retry_call(
                    lambda c=code: ak.fund_etf_hist_em(
                        symbol=c,
                        period="daily",
                        start_date=start_ymd,
                        end_date=trade_date_ymd,
                        adjust="qfq",
                    ),
                    retries=1,
                    delay=0.5,
                    label=f"etf_hist_{code}",
                )
            else:
                df = retry_call(
                    lambda c=code: ak.stock_zh_a_hist(
                        symbol=c,
                        period="daily",
                        start_date=start_ymd,
                        end_date=trade_date_ymd,
                        adjust="qfq",
                    ),
                    retries=1,
                    delay=0.5,
                    label=f"a_hist_{code}",
                )

            if df is None or df.empty:
                failed += 1
                continue

            df = df.tail(days)
            bars: List[Dict[str, Any]] = []
            for _, r in df.iterrows():
                d_str = str(r.get("日期", ""))[:10]
                if not d_str:
                    continue
                bars.append(
                    {
                        "date": d_str,
                        "open": round(safe_float(r.get("开盘")), 3 if is_etf else 2),
                        "high": round(safe_float(r.get("最高")), 3 if is_etf else 2),
                        "low": round(safe_float(r.get("最低")), 3 if is_etf else 2),
                        "close": round(safe_float(r.get("收盘")), 3 if is_etf else 2),
                        "volume": max(safe_int(r.get("成交量"), 0), 0),
                        "pct_chg": round(safe_float(r.get("涨跌幅")), 2),
                    }
                )
            if bars:
                bars.sort(key=lambda x: x["date"])
                stocks[code] = {
                    "code": code,
                    "name": sym["name"],
                    "board_type": sym["board_type"],
                    "bars": bars,
                }
        except Exception:  # noqa: BLE001
            failed += 1

    if not stocks:
        warnings.append("K线历史数据全部拉取失败")
        return None
    if failed > 0:
        warnings.append(f"K线拉取完成 {len(stocks)} 只，{failed} 只失败已跳过")

    return {
        "trade_date": trade_date_iso,
        "stocks": stocks,
    }


def fetch_live_news(
    ak: Any,
    warnings: List[str],
    max_items: int = 25,
) -> Optional[Dict[str, Any]]:
    """Fetch breaking domestic & international financial news via akshare."""
    raw_items: List[Dict[str, str]] = []

    # Primary: Cailian Press (财联社电报)
    try:
        cls_df = retry_call(
            lambda: ak.stock_info_global_cls(symbol="全部"),
            retries=2,
            label="news_cls",
        )
        if cls_df is not None and not cls_df.empty:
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
                raw_items.append(
                    {
                        "time": ts,
                        "title": title,
                        "summary": content[:180] if content else title,
                        "source": "财联社",
                    }
                )
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"财联社快讯获取失败: {exc}")

    # Secondary: Eastmoney global news (东方财富全球财经快讯)
    if len(raw_items) < max_items:
        try:
            em_df = retry_call(
                lambda: ak.stock_info_global_em(),
                retries=1,
                label="news_em",
            )
            if em_df is not None and not em_df.empty:
                for _, r in em_df.head(40).iterrows():
                    title = str(r.get("标题") or "").strip()
                    summary = str(r.get("摘要") or title).strip()
                    if not title:
                        continue
                    ts = str(r.get("发布时间") or "").strip()[:16]
                    raw_items.append(
                        {
                            "time": ts,
                            "title": title,
                            "summary": summary[:180],
                            "source": "东方财富",
                        }
                    )
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"东财全球快讯获取失败: {exc}")

    if not raw_items:
        return None

    seen_titles = set()
    domestic: List[Dict[str, Any]] = []
    international: List[Dict[str, Any]] = []

    for r in raw_items:
        key = r["title"][:32]
        if key in seen_titles:
            continue
        seen_titles.add(key)
        meta_cls = classify_news_item(r["title"], r["summary"])
        item = {
            "id": "",
            "time": r["time"] or now_bj().strftime("%Y-%m-%d %H:%M"),
            "region": meta_cls["region"],
            "importance": meta_cls["importance"],
            "sentiment": meta_cls["sentiment"],
            "title": r["title"],
            "summary": r["summary"],
            "source": r["source"],
            "sectors": meta_cls["sectors"],
        }
        if item["region"] == "international":
            international.append(item)
        else:
            domestic.append(item)

    # Balance domestic and international items up to max_items (preferring high importance first)
    def sort_key(x: Dict[str, Any]) -> Tuple[int, str]:
        return (0 if x["importance"] == "high" else 1, x["time"])

    domestic.sort(key=lambda x: (0 if x["importance"] == "high" else 1))
    international.sort(key=lambda x: (0 if x["importance"] == "high" else 1))

    intl_quota = min(len(international), max(10, max_items // 2))
    dom_quota = min(len(domestic), max_items - intl_quota)
    selected = domestic[:dom_quota] + international[:intl_quota]
    if len(selected) < max_items:
        rem = domestic[dom_quota:] + international[intl_quota:]
        selected.extend(rem[: max_items - len(selected)])

    selected.sort(key=lambda x: x["time"], reverse=True)
    for idx, item in enumerate(selected, start=1):
        item["id"] = f"n{idx}"

    return {
        "updated_at": now_bj().strftime("%Y-%m-%d %H:%M:%S"),
        "items": selected,
    }


def run_pipeline(
    mode: str,
    out_dir: Path,
    seats_path: Path,
    date_override: Optional[str] = None,
) -> int:
    """Execute the full fetch/analyze pipeline and write JSON outputs."""
    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(seats_path, out_dir / "seats.json")
    matcher = SeatMatcher(config_path=seats_path)

    if mode == "demo":
        dataset = build_demo_dataset(matcher)
        write_json(out_dir / "meta.json", dataset["meta"])
        write_json(out_dir / "market.json", dataset["market"])
        write_json(out_dir / "ladders.json", dataset["ladders"])
        write_json(out_dir / "lhb.json", dataset["lhb"])
        write_json(out_dir / "klines.json", dataset["klines"])
        write_json(out_dir / "news.json", dataset["news"])
        return 0

    warnings: List[str] = []
    ak = None
    try:
        import akshare as _ak  # type: ignore

        ak = _ak
    except ImportError as exc:
        warnings.append(f"akshare 未安装 ({exc})，已降级使用现有/演示数据")

    if ak is None:
        if mode == "live":
            print("ERROR: akshare is required for --mode live", file=sys.stderr)
            return 1
        return _fallback_auto(out_dir, matcher, warnings)

    trade_date_ymd = get_latest_trade_date(ak, date_override=date_override)
    trade_date_iso = f"{trade_date_ymd[0:4]}-{trade_date_ymd[4:6]}-{trade_date_ymd[6:8]}"

    ladders_data, ladder_stats = fetch_live_ladders(ak, trade_date_ymd, trade_date_iso, warnings)
    market_data = fetch_live_market(
        ak,
        trade_date_ymd,
        trade_date_iso,
        warnings,
        zt_count=ladder_stats["zt_count"],
        dt_count=ladder_stats["dt_count"],
        zb_count=ladder_stats["zb_count"],
        promotion_rate=ladder_stats["promotion_rate"],
    )
    lhb_data = fetch_live_lhb(ak, trade_date_ymd, trade_date_iso, matcher, warnings)
    news_data = fetch_live_news(ak, warnings)

    target_symbols = collect_target_symbols(market_data, ladders_data, lhb_data, max_symbols=40)
    klines_data = fetch_live_klines(ak, trade_date_ymd, trade_date_iso, target_symbols, warnings)

    live_hits = sum(
        1 for x in (market_data, ladders_data, lhb_data, klines_data, news_data) if x is not None
    )
    if live_hits == 0:
        if mode == "live":
            print(f"ERROR: all live fetches failed: {warnings}", file=sys.stderr)
            return 1
        warnings.append("所有实时接口均失败，已自动保留旧数据或降级至演示数据")
        return _fallback_auto(out_dir, matcher, warnings)

    demo_fallback = build_demo_dataset(matcher)

    def resolve_section(name: str, live_val: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        if live_val is not None:
            return live_val
        existing = load_existing_json(out_dir / f"{name}.json")
        if existing is not None:
            warnings.append(f"{name}.json 实时拉取失败，保留上次成功数据")
            return existing
        warnings.append(f"{name}.json 实时拉取失败，使用演示数据兜底")
        return demo_fallback[name]

    write_json(out_dir / "market.json", resolve_section("market", market_data))
    write_json(out_dir / "ladders.json", resolve_section("ladders", ladders_data))
    write_json(out_dir / "lhb.json", resolve_section("lhb", lhb_data))
    write_json(out_dir / "klines.json", resolve_section("klines", klines_data))
    write_json(out_dir / "news.json", resolve_section("news", news_data))

    meta = {
        "updated_at": now_bj().isoformat(timespec="seconds"),
        "trade_date": trade_date_iso,
        "mode": determine_live_mode(),
        "source": "akshare_eastmoney",
        "warnings": warnings,
    }
    write_json(out_dir / "meta.json", meta)
    return 0


def _fallback_auto(out_dir: Path, matcher: SeatMatcher, warnings: List[str]) -> int:
    """Keep existing JSON files if present, otherwise seed from demo, and update meta.json."""
    demo_dataset = build_demo_dataset(matcher)
    kept_existing = True
    for name in ("market", "ladders", "lhb", "klines", "news"):
        target = out_dir / f"{name}.json"
        if not target.exists():
            write_json(target, demo_dataset[name])
            kept_existing = False

    existing_meta = load_existing_json(out_dir / "meta.json")
    meta = {
        "updated_at": now_bj().isoformat(timespec="seconds"),
        "trade_date": (existing_meta or demo_dataset["meta"]).get("trade_date", "2026-12-01"),
        "mode": "demo" if not kept_existing else (existing_meta or {}).get("mode", "demo"),
        "source": "cached_fallback" if kept_existing else "demo_2026_12_01",
        "warnings": warnings,
    }
    write_json(out_dir / "meta.json", meta)
    return 0


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Dragon Radar A-share data engine")
    parser.add_argument(
        "--mode",
        choices=["auto", "live", "demo"],
        default="auto",
        help="Execution mode: auto (live with fallback), live (strict), or demo",
    )
    parser.add_argument(
        "--out",
        default=str(REPO_ROOT / "web" / "public" / "data"),
        help="Output directory for generated JSON files",
    )
    parser.add_argument(
        "--seats",
        default=str(DEFAULT_SEATS_PATH),
        help="Path to seats.json config",
    )
    parser.add_argument(
        "--date",
        default=None,
        help="Optional trade date override (YYYYMMDD or YYYY-MM-DD) for live mode",
    )
    return parser.parse_args(argv)


def main(argv: Optional[List[str]] = None) -> int:
    args = parse_args(argv)
    out_path = Path(args.out)
    if not out_path.is_absolute():
        out_path = (Path.cwd() / out_path).resolve()
    seats_path = Path(args.seats)
    if not seats_path.is_absolute():
        seats_path = (Path.cwd() / seats_path).resolve()
    return run_pipeline(
        mode=args.mode,
        out_dir=out_path,
        seats_path=seats_path,
        date_override=args.date,
    )


if __name__ == "__main__":
    raise SystemExit(main())
