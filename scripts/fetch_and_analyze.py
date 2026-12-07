#!/usr/bin/env python3
"""Dragon Radar — A-share 现代龙头战法 4.0 data fetcher & strategy analyzer.

Usage:
    python3 scripts/fetch_and_analyze.py --mode demo --out /tmp/dragon-v40-check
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
from collections import Counter
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple, TypeVar

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from data_sources import (
    fetch_daily_kline_multi,
    fetch_em_breadth,
    fetch_index_hist_akshare,
    fetch_index_spot_akshare,
    fetch_intraday_multi,
    fetch_lhb_datacenter_em,
    fetch_news_multi,
    fetch_quotes_fallback,
    fetch_quotes,
    quote_anomalies,
    quotes_comparable,
    fetch_sectors_em,
    fetch_sectors_sina,
)
from demo_data import build_demo_dataset
from news_classifier import classify_news_item
from role_tagger import DEFAULT_PROFILES_PATH, RoleTagger
from seat_matcher import (
    DEFAULT_SEATS_PATH,
    SeatMatcher,
    classify_board,
    evaluate_abnormal_risk,
    evaluate_market_state,
    calculate_promotion_tiers,
    calculate_prev_zt_perf,
    classify_limit_down_breakdown,
    calculate_abnormal_moves,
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
    ("512800", "银行ETF", "银行红利权重锚"),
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
    if ak is not None:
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


def fetch_live_sectors(
    ak: Any,
    warnings: List[str],
    top_n: int = 5,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]], str]:
    """Fetch hot & cold sectors: Eastmoney industry+concept FIRST -> Sina -> akshare EM."""
    hot_ind, cold_ind, concept_sectors, em_src = fetch_sectors_em(top_n=top_n)
    if hot_ind or cold_ind:
        return hot_ind, cold_ind, concept_sectors, em_src

    hot_sectors, cold_sectors, src = fetch_sectors_sina(top_n=top_n)
    if hot_sectors or cold_sectors:
        return hot_sectors, cold_sectors, concept_sectors, src

    if ak is not None:
        try:
            sec_df = retry_call(lambda: ak.stock_board_industry_name_em(), retries=1, label="industry_em")
            sec_df = sec_df.copy()
            sec_df["_pct"] = sec_df["涨跌幅"].apply(safe_float)
            top_df = sec_df.sort_values("_pct", ascending=False).head(top_n)
            bot_df = sec_df.sort_values("_pct", ascending=True).head(top_n)
            for _, r in top_df.iterrows():
                leader = str(r.get("领涨股票", "")).strip()
                hot_sectors.append(
                    {
                        "name": str(r.get("板块名称", "")),
                        "pct_chg": round(safe_float(r.get("涨跌幅")), 2),
                        "tag": f"领涨·{leader}" if leader else "领涨",
                    }
                )
            for _, r in bot_df.iterrows():
                cold_sectors.append(
                    {
                        "name": str(r.get("板块名称", "")),
                        "pct_chg": round(safe_float(r.get("涨跌幅")), 2),
                        "tag": "领跌",
                    }
                )
            if hot_sectors or cold_sectors:
                return hot_sectors, cold_sectors, concept_sectors, "akshare_em"
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"行业板块热度获取失败: {exc}")

    return [], [], {"hot": [], "cold": []}, "none"


def fetch_live_market(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    warnings: List[str],
    zt_count: Optional[int] = None,
    dt_count: Optional[int] = None,
    zb_count: Optional[int] = None,
    promotion_rate: Optional[float] = None,
    prev_market: Optional[Dict[str, Any]] = None,
    ladder_stats: Optional[Dict[str, Any]] = None,
) -> Tuple[Optional[Dict[str, Any]], str, str]:
    """Fetch indices, breadth, turnover, ETF radar, and hot/cold sectors with multi-source failover."""
    indices: List[Dict[str, Any]] = []
    etf_radar: List[Dict[str, Any]] = []
    total_turnover_yi = 0.0
    indices_source = "none"

    # 1. Indices & ETFs: Tencent FIRST (fast & reliable on overseas GitHub Actions IPs)
    #    -> Fallback 1: Sina hq.sinajs.cn -> Fallback 2: ak.index_zh_spot_em
    all_quote_codes = [c for c, _ in TARGET_INDICES] + [c for c, _, _ in TARGET_ETFS]
    quotes, q_src = fetch_quotes_fallback(all_quote_codes, is_index=True)
    if ladder_stats is not None:
        quotes = {code: quote for code, quote in quotes.items() if quote.get("quote_date") == trade_date_ymd}
        secondary = fetch_quotes(all_quote_codes, "sina" if q_src == "tencent" else "tencent", is_index=True) if quotes else {}
        ladder_stats["indices_cross_checked"] = all(
            code in quotes and quotes_comparable(quotes[code], secondary.get(code)) for code, _ in TARGET_INDICES
        )
    if quotes:
        indices_source = q_src
        for code, quote in quotes.items():
            warnings.extend(quote_anomalies(quote, secondary.get(code) if ladder_stats is not None else None))
        for code, default_name in TARGET_INDICES:
            q = quotes.get(code)
            if q:
                indices.append(
                    {
                        "code": code,
                        "name": q.get("name") or default_name,
                        "close": q["close"],
                        "pct_chg": q["pct_chg"],
                        "chg": q["chg"],
                        "turnover_yi": q["turnover_yi"],
                    }
                )
                if code in ("000001", "399001"):
                    total_turnover_yi += q["turnover_yi"]
        for code, default_name, role_prefix in TARGET_ETFS:
            q = quotes.get(code)
            if q:
                pct = q["pct_chg"]
                hint = (
                    "放量走强，风险偏好回升"
                    if pct >= 1.0
                    else ("逆势微红，承接尚可" if pct >= 0 else "缩量回踩，观察均线支撑")
                )
                etf_radar.append(
                    {
                        "code": code,
                        "name": q.get("name") or default_name,
                        "price": q["close"],
                        "pct_chg": pct,
                        "turnover_yi": q["turnover_yi"],
                        "role": f"{role_prefix} · {hint}",
                    }
                )

    if not indices and ak is not None and trade_date_ymd == now_bj().strftime("%Y%m%d"):
        try:
            idx_df = retry_call(lambda: fetch_index_spot_akshare(ak), retries=1, label="indices_em")
            if idx_df is not None and not idx_df.empty:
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
                        if code in ("000001", "399001"):
                            total_turnover_yi += amt_yi
                if indices:
                    indices_source = "akshare_em"
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"指数行情(akshare备用源)获取失败: {exc}")

    # 2. A-share breadth: lightweight 2-index EM endpoint FIRST, fallback to heavy a_spot_em
    up, down, flat, _ = fetch_em_breadth()
    spot_turnover_yi = 0.0
    if up + down + flat == 0 and ak is not None and trade_date_ymd == now_bj().strftime("%Y%m%d"):
        try:
            spot_df = retry_call(lambda: ak.stock_zh_a_spot_em(), retries=1, label="a_spot_em")
            pct_series = spot_df["涨跌幅"].apply(safe_float)
            up = int((pct_series > 0).sum())
            down = int((pct_series < 0).sum())
            flat = int((pct_series == 0).sum())
            spot_turnover_yi = round(float(spot_df["成交额"].apply(safe_float).sum()) / 1e8, 2)
            if spot_turnover_yi > 0:
                total_turnover_yi = spot_turnover_yi
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"全市场涨跌家数(东财)限流，成交额改用沪深指数汇总: {exc}")

    if not indices and up == 0 and down == 0:
        return None, "none", "none"

    prev_turnover_yi = total_turnover_yi
    turnover_delta_yi = 0.0
    prev_resolved = False
    if ak is not None:
        try:
            end_d = trade_date_ymd
            start_d = (dt.datetime.strptime(trade_date_ymd, "%Y%m%d") - dt.timedelta(days=15)).strftime("%Y%m%d")
            sh_hist = retry_call(
                lambda: fetch_index_hist_akshare(ak, "000001", start_d, end_d),
                retries=1,
                label="sh_hist",
            )
            sz_hist = retry_call(
                lambda: fetch_index_hist_akshare(ak, "399001", start_d, end_d),
                retries=1,
                label="sz_hist",
            )
            if sh_hist is not None and sz_hist is not None and len(sh_hist) >= 2 and len(sz_hist) >= 2:
                prev_sh = safe_float(sh_hist.iloc[-2].get("成交额")) / 1e8
                prev_sz = safe_float(sz_hist.iloc[-2].get("成交额")) / 1e8
                if prev_sh + prev_sz > 0:
                    prev_turnover_yi = round(prev_sh + prev_sz, 2)
                    turnover_delta_yi = round(total_turnover_yi - prev_turnover_yi, 2)
                    prev_resolved = True
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"昨日成交额对比获取失败: {exc}")

    if not prev_resolved and prev_market:
        prev_td = str(prev_market.get("trade_date") or "")
        prev_to = prev_market.get("turnover") or {}
        if prev_td and prev_td < trade_date_iso and safe_float(prev_to.get("total_yi")) > 0:
            prev_turnover_yi = round(safe_float(prev_to.get("total_yi")), 2)
            turnover_delta_yi = round(total_turnover_yi - prev_turnover_yi, 2)
        elif prev_td == trade_date_iso and safe_float(prev_to.get("prev_yi")) > 0:
            prev_turnover_yi = round(safe_float(prev_to.get("prev_yi")), 2)
            turnover_delta_yi = round(total_turnover_yi - prev_turnover_yi, 2)

    pools_available = zt_count is not None and dt_count is not None and zb_count is not None
    limit_up = zt_count if zt_count is not None else 0
    limit_down = dt_count if dt_count is not None else 0
    broken_boards = zb_count if zb_count is not None else 0
    seal_denom = limit_up + broken_boards
    seal_rate = round((limit_up / seal_denom) * 100.0, 1) if pools_available and seal_denom > 0 else None

    breadth = {
        "up": up,
        "down": down,
        "flat": flat,
        "limit_up": limit_up if zt_count is not None else None,
        "limit_down": limit_down if dt_count is not None else None,
        "broken_boards": broken_boards if zb_count is not None else None,
        "seal_rate": seal_rate,
        "promotion_rate": round(promotion_rate, 1) if promotion_rate is not None else None,
    }

    facts = ladder_stats or {}
    market_state = evaluate_market_state(
        breadth, indices, pools_available=pools_available,
        promotion_tiers=facts.get("promotion_tiers"), prev_zt_perf=facts.get("prev_zt_perf"),
        down_breakdown=facts.get("limit_down_breakdown"), max_boards=facts.get("max_boards"),
    )
    state_names = {
        "低温试探": ("冰点强分歧", "cold"), "升温": ("修复回暖", "warm"),
        "高温加速": ("普涨高潮", "hot"), "过热分歧": ("强分歧", "neutral"),
        "降温退潮": ("退潮期", "freeze"), "未知": ("未知", "neutral"),
    }
    phase, phase_level = state_names[market_state["temp_state"]]
    position_advice = market_state["risk_gate"]["headline"]

    # 3. ETF Radar (if not already populated by Tencent/Sina fallback)
    if not etf_radar and ak is not None and trade_date_ymd == now_bj().strftime("%Y%m%d"):
        try:
            etf_df = retry_call(lambda: ak.fund_etf_spot_em(), retries=1, label="etf_spot_em")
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
        except Exception:  # noqa: BLE001
            quotes, _ = fetch_quotes_fallback([c for c, _, _ in TARGET_ETFS], is_index=True)
            for code, default_name, role_prefix in TARGET_ETFS:
                q = quotes.get(code)
                if q:
                    pct = q["pct_chg"]
                    hint = "逆势微红，承接尚可" if pct >= 0 else "缩量回踩，观察均线支撑"
                    etf_radar.append(
                        {
                            "code": code,
                            "name": q.get("name") or default_name,
                            "price": q["close"],
                            "pct_chg": pct,
                            "turnover_yi": q["turnover_yi"],
                            "role": f"{role_prefix} · {hint}",
                        }
                    )

    hot_sectors, cold_sectors, concept_sectors, sectors_source = fetch_live_sectors(ak, warnings, top_n=5)

    etf_moves = {etf["code"]: etf.get("pct_chg") for etf in etf_radar}
    weight_sectors = [
        sector for sector in hot_sectors + concept_sectors.get("hot", [])
        if any(label in sector.get("name", "") for label in ("银行", "红利"))
    ]
    weight_alert = None
    if (
        market_state["index_axis"] == "强" and market_state["sentiment_axis"] in ("弱", "分歧")
        and (etf_moves.get("510300") or 0) > 0
        and ((etf_moves.get("512800") or 0) > 0 or any(x.get("pct_chg", 0) > 0 for x in weight_sectors))
    ):
        weight_alert = "沪深300及银行/红利相对走强，留意短线题材抽血风险"

    return (
        {
            "trade_date": trade_date_iso,
            "phase": phase,
            "phase_level": phase_level,
            "position_advice": position_advice,
            **market_state,
            "weight_support_alert": weight_alert,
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
            "concept_sectors": concept_sectors,
        },
        indices_source,
        sectors_source,
    )


def fetch_live_ladders(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    warnings: List[str],
    tagger: Optional[RoleTagger] = None,
) -> Tuple[Optional[Dict[str, Any]], Dict[str, Any]]:
    """Fetch limit-up ladders (incl. 首板), 688 radar, broken_watch, and limit-down list."""
    stats: Dict[str, Any] = {
        "zt_count": None,
        "dt_count": None,
        "zb_count": None,
        "promotion_rate": None,
        "promotion_tiers": {k: {"hit": 0, "total": 0, "rate": None} for k in ("1to2", "2to3", "3plus", "overall")},
        "prev_zt_perf": {"sample_count": 0, "coverage": None, "red_rate": None, "avg_pct_chg": None,
                         "first_board_avg_pct": None, "multi_board_avg_pct": None, "big_loss_count": 0, "limit_down_count": 0},
    }
    if ak is None:
        return None, stats

    zt_df = None
    try:
        zt_df = retry_call(lambda: ak.stock_zt_pool_em(date=trade_date_ymd), retries=1, label="zt_pool")
        stats["zt_count"] = int(len(zt_df))
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"涨停池获取失败: {exc}")

    zb_df = None
    try:
        zb_df = retry_call(lambda: ak.stock_zt_pool_zbgc_em(date=trade_date_ymd), retries=1, label="zb_pool")
        stats["zb_count"] = int(len(zb_df))
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"炸板池获取失败: {exc}")

    dt_list: List[Dict[str, Any]] = []
    try:
        dt_df = retry_call(lambda: ak.stock_zt_pool_dtgc_em(date=trade_date_ymd), retries=1, label="dt_pool")
        stats["dt_count"] = int(len(dt_df))
        for _, r in dt_df.iterrows():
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

    zt_codes = {str(row["代码"]).zfill(6) for row in zt_df.to_dict("records")}
    prev_df = None
    try:
        prev_df = retry_call(
            lambda: ak.stock_zt_pool_previous_em(date=trade_date_ymd),
            retries=1,
            label="prev_zt_pool",
        )
        previous_rows = prev_df.to_dict("records")
        today_heights = {
            str(row["代码"]).zfill(6): safe_int(row.get("连板数"))
            for row in zt_df.to_dict("records")
        }
        stats["promotion_tiers"] = calculate_promotion_tiers(previous_rows, today_heights)
        stats["promotion_rate"] = stats["promotion_tiers"]["overall"]["rate"]
        prev_codes = sorted({str(row["代码"]).zfill(6) for row in previous_rows})
        cohort_quotes = fetch_quotes(prev_codes, "tencent")
        valid_quotes = {
            code: quote for code, quote in cohort_quotes.items()
            if quote.get("quote_date") == trade_date_ymd and quote.get("close", 0) > 0
            and quote.get("pre_close", 0) > 0
        }
        for quote in valid_quotes.values():
            warnings.extend(quote_anomalies(quote))
        stats["prev_zt_perf"] = calculate_prev_zt_perf(previous_rows, valid_quotes)
    except Exception as exc:
        warnings.append(f"昨涨停样本获取失败: {exc}")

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
        open_count = safe_int(r.get("炸板次数"), -1)
        approx_10d = round(min(boards * (20.0 if board_type in ("创业板", "科创板") else 10.5), 160.0), 1)
        abnormal_risk = evaluate_abnormal_risk(approx_10d, boards)

        if not tradable:
            radar_688.append(
                {
                    "code": code,
                    "name": name,
                    "board_type": board_type,
                    "tradable": False,
                    "boards": boards,
                    "first_seal_time": first_seal,
                    "open_count": open_count,
                    "pct_chg": pct_chg,
                    "turnover_yi": turnover_yi,
                    "sector": sector,
                    "note": f"{boards}连板 · {board_type}情绪锚，仅观察",
                }
            )
        else:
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
        stocks = sorted(
            grouped[b],
            key=lambda x: (-x["turnover_yi"], x.get("first_seal_time") or "15:00:00"),
        )
        ladders_groups.append({"boards": b, "count": len(stocks), "stocks": stocks})

    # Build broken_watch from previous limit-up pool + today's broken-board pool
    broken_candidates: Dict[str, Dict[str, Any]] = {}
    if prev_df is not None and not prev_df.empty:
        for _, r in prev_df.iterrows():
            code = str(r.get("代码", "")).zfill(6)
            if code in zt_codes:
                continue
            board_type, tradable = classify_board(code)
            prev_b = max(safe_int(r.get("昨日连板数"), 1), 1)
            pct = round(safe_float(r.get("涨跌幅")), 2)
            close_p = round(safe_float(r.get("最新价")), 2)
            amt_yi = round(safe_float(r.get("成交额")) / 1e8, 2)
            sector = str(r.get("所属行业", ""))
            broken_candidates[code] = {
                "code": code,
                "name": str(r.get("名称", "")),
                "board_type": board_type,
                "tradable": tradable,
                "prev_boards": prev_b,
                "pct_chg": pct,
                "close": close_p,
                "turnover_yi": amt_yi,
                "sector": sector,
                "from_zb": False,
            }

    if zb_df is not None and not zb_df.empty:
        for _, r in zb_df.iterrows():
            code = str(r.get("代码", "")).zfill(6)
            if code in zt_codes:
                continue
            board_type, tradable = classify_board(code)
            pct = round(safe_float(r.get("涨跌幅")), 2)
            close_p = round(safe_float(r.get("最新价")), 2)
            amt_yi = round(safe_float(r.get("成交额")) / 1e8, 2)
            sector = str(r.get("所属行业", ""))
            if code in broken_candidates:
                broken_candidates[code]["from_zb"] = True
            else:
                broken_candidates[code] = {
                    "code": code,
                    "name": str(r.get("名称", "")),
                    "board_type": board_type,
                    "tradable": tradable,
                    "prev_boards": 1,
                    "pct_chg": pct,
                    "close": close_p,
                    "turnover_yi": amt_yi,
                    "sector": sector,
                    "from_zb": True,
                }

    # Cross-check with Tencent live quotes so close/pct_chg/turnover are fresh
    if broken_candidates:
        try:
            q_map, _ = fetch_quotes_fallback(list(broken_candidates.keys())[:45], is_index=False)
            for c, item in broken_candidates.items():
                q = q_map.get(c)
                if q and q.get("quote_date") == trade_date_ymd and q.get("close", 0) > 0:
                    warnings.extend(quote_anomalies(q))
                    item["close"] = q["close"]
                    item["pct_chg"] = q["pct_chg"]
                    if q.get("turnover_yi", 0) > 0:
                        item["turnover_yi"] = q["turnover_yi"]
        except Exception:  # noqa: BLE001
            pass

    known_profiles = tagger.stocks if tagger else {}
    broken_watch: List[Dict[str, Any]] = []
    for c, item in broken_candidates.items():
        if not item["tradable"] or item["pct_chg"] <= -6.5:
            continue
        is_interesting = (
            item["prev_boards"] >= 2
            or item["turnover_yi"] >= 15.0
            or c in known_profiles
        )
        if not is_interesting:
            continue
        if item["prev_boards"] >= 3 and item["pct_chg"] > -2.0:
            wtype = "主动绕异动"
            note = f"昨{item['prev_boards']}板高位控幅换手，观察绕异动弱转强"
        elif item["from_zb"] and item["pct_chg"] >= 2.0:
            wtype = "炸板强承接"
            note = f"盘中炸板仍稳于+{item['pct_chg']:.1f}%，资金承接扎实"
        elif item["turnover_yi"] >= 25.0 and item["pct_chg"] >= 0:
            wtype = "趋势断板承接"
            note = "大容量中军断板放量收红，关注回踩5日线低吸"
        else:
            wtype = "断板反包观察"
            note = f"昨{item['prev_boards']}板断板换手未核按钮，观察次日主线反包"
        broken_watch.append(
            {
                "code": item["code"],
                "name": item["name"],
                "board_type": item["board_type"],
                "tradable": item["tradable"],
                "prev_boards": item["prev_boards"],
                "pct_chg": item["pct_chg"],
                "close": item["close"],
                "turnover_yi": item["turnover_yi"],
                "sector": item["sector"],
                "watch_type": wtype,
                "note": note,
                **({"verify_gate": "仅观察节点 · 需次日竞价+开盘承接+板块助攻三重验证"}
                   if wtype in ("主动绕异动", "卡异动") else {}),
            }
        )

    broken_watch.sort(key=lambda x: (-x["prev_boards"], -x["turnover_yi"]))
    broken_watch = broken_watch[:15]

    if tagger is not None:
        tagger.enrich_ladders(
            ladders_groups,
            radar_688,
            limit_down_list=dt_list,
            broken_watch=broken_watch,
            ak=ak,
            enable_live_lookup=True,
        )

    core_stocks = [stock for group in ladders_groups if group["boards"] >= 2 for stock in group["stocks"]]
    core_stocks.extend(stock for stock in radar_688 if stock.get("boards", 0) >= 2)
    core_stocks.extend(broken_watch)
    core_codes = [stock["code"] for stock in core_stocks]
    primary_core = fetch_quotes(core_codes, "tencent")
    secondary_core = fetch_quotes(core_codes, "sina")
    verified_core = set()
    for code, quote in primary_core.items():
        if quote.get("quote_date") != trade_date_ymd:
            continue
        second = secondary_core.get(code)
        warnings.extend(quote_anomalies(quote, second))
        if quotes_comparable(quote, second):
            verified_core.add(code)
    stats["core_quotes_cross_checked"] = verified_core == set(core_codes)

    previous_codes = {str(row["代码"]).zfill(6) for row in prev_df.to_dict("records")} if prev_df is not None else set()
    if tagger:
        for item in dt_list:
            item["high_profile_leader"] = bool(set(tagger.get_profile(item["code"])["base_roles"]) & {"情绪龙头", "板块龙头", "行业龙头"})

    breakdown = classify_limit_down_breakdown(dt_list, previous_codes) if stats["dt_count"] is not None else None
    stats["limit_down_breakdown"] = breakdown
    stats["max_boards"] = max(max_boards, max((stock["boards"] for stock in radar_688), default=0))


    return (
        {
            "trade_date": trade_date_iso,
            "max_boards": stats["max_boards"],
            "total_limit_up": int(len(zt_df)),
            "ladders": ladders_groups,
            "radar_688": radar_688,
            "limit_down_list": dt_list,
            "limit_down_breakdown": breakdown,
            "promotion_tiers": stats["promotion_tiers"],
            "prev_zt_perf": stats["prev_zt_perf"],
            "broken_watch": broken_watch,
        },
        stats,
    )


def fetch_live_lhb(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    matcher: SeatMatcher,
    warnings: List[str],
    max_items: int = 35,
) -> Tuple[Optional[Dict[str, Any]], str]:
    """Fetch latest published LHB: Eastmoney DataCenter bulk API FIRST -> fallback akshare."""
    dc_data, dc_src = fetch_lhb_datacenter_em(matcher=matcher, max_items=max_items)
    if dc_data is not None and dc_data.get("trade_date", "") <= trade_date_iso:
        return dc_data, dc_src

    if ak is None:
        return None, "none"
    is_before_lhb_release = now_bj().weekday() < 5 and now_bj().hour < 17 and trade_date_iso == now_bj().strftime("%Y-%m-%d")
    try:
        lhb_df = retry_call(
            lambda: ak.stock_lhb_detail_em(start_date=trade_date_ymd, end_date=trade_date_ymd),
            retries=1,
            label="lhb_detail",
        )
    except Exception as exc:  # noqa: BLE001
        if is_before_lhb_release:
            warnings.append("盘中时段（17:00前）当日龙虎榜尚未公布，保留最近交易日榜单")
        else:
            warnings.append(f"龙虎榜列表获取失败: {exc}")
        return None, "none"

    if lhb_df is None or lhb_df.empty:
        if is_before_lhb_release:
            warnings.append("盘中时段（17:00前）当日龙虎榜尚未公布，保留最近交易日榜单")
        else:
            warnings.append(f"{trade_date_ymd} 暂未公布龙虎榜数据")
        return None, "none"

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
                delay=0.5,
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
                delay=0.5,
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
        return None, "none"

    grade_order = {"S": 0, "A": 1, "C": 2}
    items.sort(
        key=lambda x: (
            grade_order.get(x["grade"], 9),
            0 if x["tradable"] else 1,
            -x["net_buy_wan"],
        )
    )

    return (
        {
            "trade_date": trade_date_iso,
            "summary": {
                "total": len(items),
                "s_count": sum(1 for x in items if x["grade"] == "S"),
                "a_count": sum(1 for x in items if x["grade"] == "A"),
                "c_count": sum(1 for x in items if x["grade"] == "C"),
            },
            "items": items,
        },
        "akshare_em",
    )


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

    if ladders_data:
        for grp in ladders_data.get("ladders", []):
            if grp.get("boards", 0) >= 2:
                for st in grp.get("stocks", []):
                    add(st["code"], st["name"], st.get("board_type", "主板"))
        for st in ladders_data.get("radar_688", []):
            if st.get("boards", 0) >= 2:
                add(st["code"], st["name"], st.get("board_type", "科创板"))
        for st in ladders_data.get("broken_watch", []):
            add(st["code"], st["name"], st.get("board_type", "主板"))
    required_codes = set(seen)

    if lhb_data:
        for item in lhb_data.get("items", []):
            add(item["code"], item["name"], item.get("board_type", "主板"))

    if ladders_data:
        for grp in ladders_data.get("ladders", []):
            for st in grp.get("stocks", []):
                add(st["code"], st["name"], st.get("board_type", "主板"))
        for st in ladders_data.get("broken_watch", []):
            add(st["code"], st["name"], st.get("board_type", "主板"))
        for st in ladders_data.get("radar_688", []):
            add(st["code"], st["name"], st.get("board_type", "科创板"))
        for st in ladders_data.get("limit_down_list", []):
            add(st["code"], st["name"], st.get("board_type", "主板"))

    return list(seen.values())[:max(max_symbols, len(required_codes))]


def fetch_live_klines(
    ak: Any,
    trade_date_ymd: str,
    trade_date_iso: str,
    symbols: List[Dict[str, Any]],
    warnings: List[str],
    days: int = 120,
) -> Tuple[Optional[Dict[str, Any]], str, str]:
    """Fetch ~120d daily OHLCV + intraday timeshare per symbol with multi-source failover."""
    if not symbols:
        return None, "none", "none"

    end_dt = dt.datetime.strptime(trade_date_ymd, "%Y%m%d")
    start_ymd = (end_dt - dt.timedelta(days=days * 2 + 30)).strftime("%Y%m%d")
    stocks: Dict[str, Any] = {}
    kline_sources: Counter = Counter()
    intraday_sources: Counter = Counter()
    failed = 0

    for sym in symbols:
        code = sym["code"]
        is_etf = bool(sym.get("is_etf")) or code in ETF_CODES
        bars, k_src = fetch_daily_kline_multi(
            ak=ak,
            code=code,
            is_etf=is_etf,
            start_ymd=start_ymd,
            end_ymd=trade_date_ymd,
            days=days,
        )
        bars = [bar for bar in bars if bar["date"] <= trade_date_iso]
        pre_close_intra, intraday_pts, i_src = fetch_intraday_multi(
            ak=ak,
            code=code,
            is_etf=is_etf,
        )
        if k_src != "none":
            kline_sources[k_src] += 1
        if i_src != "none":
            intraday_sources[i_src] += 1

        if not bars and not intraday_pts:
            failed += 1
            continue

        pre_close = pre_close_intra
        if pre_close is None:
            if len(bars) >= 2:
                pre_close = bars[-2]["close"]
            elif bars:
                pre_close = bars[-1]["open"]
            elif intraday_pts:
                pre_close = intraday_pts[0]["price"]

        stocks[code] = {
            "code": code,
            "name": sym["name"],
            "board_type": sym["board_type"],
            "pre_close": pre_close,
            "intraday": intraday_pts,
            "bars": bars,
        }

    if not stocks:
        warnings.append("K线与分时数据全部拉取失败")
        return None, "none", "none"
    if failed > 0:
        warnings.append(f"K线/分时拉取完成 {len(stocks)} 只，{failed} 只失败已跳过")

    top_k_src = kline_sources.most_common(1)[0][0] if kline_sources else "none"
    top_i_src = intraday_sources.most_common(1)[0][0] if intraday_sources else "none"
    return (
        {
            "trade_date": trade_date_iso,
            "stocks": stocks,
        },
        top_k_src,
        top_i_src,
    )


def enrich_abnormal_moves(ladders: Dict[str, Any], kline_stocks: Dict[str, Any], trade_date: str) -> None:
    """Apply rolling returns only when the closing bar matches the requested session."""
    candidates = [
        (stock, group["boards"])
        for group in ladders.get("ladders", []) if group["boards"] >= 2
        for stock in group.get("stocks", [])
    ]
    candidates.extend((stock, stock["boards"]) for stock in ladders.get("radar_688", []) if stock.get("boards", 0) >= 2)
    candidates.extend((stock, stock.get("prev_boards", 1)) for stock in ladders.get("broken_watch", []))
    for stock, boards in candidates:
        bars = kline_stocks.get(stock["code"], {}).get("bars", [])
        bars_by_date = {bar["date"]: bar["close"] for bar in bars if bar["date"] <= trade_date}
        closes = [bars_by_date[date] for date in sorted(bars_by_date)] if trade_date in bars_by_date else []
        moves = calculate_abnormal_moves(closes, boards, stock.get("board_type", "主板"))
        stock.update(moves)
        stock["abnormal_risk"] = evaluate_abnormal_risk(moves["abnormal_10d_pct"], boards, moves["abnormal_30d_pct"])


def fetch_live_news(
    ak: Any,
    warnings: List[str],
    max_items: int = 25,
) -> Tuple[Optional[Dict[str, Any]], str]:
    """Fetch breaking domestic & international news via multi-source failover."""
    raw_items, news_src = fetch_news_multi(ak)
    if not raw_items:
        warnings.append("国内外要闻多源拉取均失败")
        return None, "none"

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

    return (
        {
            "updated_at": now_bj().strftime("%Y-%m-%d %H:%M:%S"),
            "items": selected,
        },
        news_src,
    )


def run_pipeline(
    mode: str,
    out_dir: Path,
    seats_path: Path,
    date_override: Optional[str] = None,
    profiles_path: Path = DEFAULT_PROFILES_PATH,
) -> int:
    """Execute the full fetch/analyze pipeline and write JSON outputs."""
    out_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(seats_path, out_dir / "seats.json")
    shutil.copy2(REPO_ROOT / "config" / "theme_etfs.json", out_dir / "theme_etfs.json")
    if profiles_path.exists():
        shutil.copy2(profiles_path, out_dir / "stock_profiles.json")
    matcher = SeatMatcher(config_path=seats_path)
    tagger = RoleTagger(config_path=profiles_path)

    if mode == "demo":
        dataset = build_demo_dataset(matcher)
        write_json(out_dir / "meta.json", dataset["meta"])
        write_json(out_dir / "market.json", dataset["market"])
        write_json(out_dir / "ladders.json", dataset["ladders"])
        write_json(out_dir / "lhb.json", dataset["lhb"])
        write_json(out_dir / "klines.json", dataset["klines"])
        write_json(out_dir / "news.json", dataset["news"])
        _log_summary(dataset["meta"])
        return 0

    warnings: List[str] = []
    ak = None
    try:
        import akshare as _ak  # type: ignore

        ak = _ak
    except ImportError as exc:
        warnings.append(f"akshare 未安装 ({exc})，将尝试腾讯/新浪/财联社直连备用源")

    trade_date_ymd = get_latest_trade_date(ak, date_override=date_override)
    trade_date_iso = f"{trade_date_ymd[0:4]}-{trade_date_ymd[4:6]}-{trade_date_ymd[6:8]}"

    ladders_data, ladder_stats = fetch_live_ladders(
        ak, trade_date_ymd, trade_date_iso, warnings, tagger=tagger
    )
    existing_market = load_existing_json(out_dir / "market.json")
    market_data, indices_src, sectors_src = fetch_live_market(
        ak,
        trade_date_ymd,
        trade_date_iso,
        warnings,
        zt_count=ladder_stats["zt_count"],
        dt_count=ladder_stats["dt_count"],
        zb_count=ladder_stats["zb_count"],
        promotion_rate=ladder_stats["promotion_rate"],
        prev_market=existing_market,
        ladder_stats=ladder_stats,
    )
    if market_data:
        market_data["promotion_tiers"] = ladder_stats["promotion_tiers"]
        market_data["prev_zt_perf"] = ladder_stats["prev_zt_perf"]
        if ladders_data:
            market_data["limit_down_breakdown"] = ladders_data.get("limit_down_breakdown")
    lhb_data, lhb_src = fetch_live_lhb(ak, trade_date_ymd, trade_date_iso, matcher, warnings)
    if lhb_data is not None:
        ladder_roles_map: Dict[str, List[str]] = {}
        if ladders_data:
            for grp in ladders_data.get("ladders", []):
                for st in grp.get("stocks", []):
                    ladder_roles_map[st["code"]] = st.get("roles", [])
        tagger.enrich_lhb_items(lhb_data.get("items", []), ladder_roles_map=ladder_roles_map)
    news_data, news_src = fetch_live_news(ak, warnings)

    # Use live or existing ladders/lhb/market to determine symbols for K-line & intraday fetch
    sym_market = market_data or load_existing_json(out_dir / "market.json")
    sym_ladders = ladders_data or load_existing_json(out_dir / "ladders.json")
    sym_lhb = lhb_data or load_existing_json(out_dir / "lhb.json")
    target_symbols = collect_target_symbols(sym_market, sym_ladders, sym_lhb, max_symbols=40)
    klines_data, klines_src, intraday_src = fetch_live_klines(
        ak, trade_date_ymd, trade_date_iso, target_symbols, warnings, days=120
    )

    if ladders_data:
        enrich_abnormal_moves(ladders_data, (klines_data or {}).get("stocks", {}), trade_date_iso)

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

    def resolve_section(name: str, live_val: Optional[Dict[str, Any]]) -> Tuple[Dict[str, Any], str]:
        if live_val is not None:
            return live_val, "live"
        existing = load_existing_json(out_dir / f"{name}.json")
        if existing is not None:
            warnings.append(f"{name}.json 实时拉取失败，保留上次成功数据")
            return existing, "cached_fallback"
        warnings.append(f"{name}.json 实时拉取失败，使用演示数据兜底")
        return demo_fallback[name], "demo"

    m_out, m_state = resolve_section("market", market_data)
    ld_out, ld_state = resolve_section("ladders", ladders_data)
    lhb_out, lhb_state = resolve_section("lhb", lhb_data)
    kl_out, kl_state = resolve_section("klines", klines_data)
    nw_out, nw_state = resolve_section("news", news_data)

    write_json(out_dir / "market.json", m_out)
    write_json(out_dir / "ladders.json", ld_out)
    write_json(out_dir / "lhb.json", lhb_out)
    write_json(out_dir / "klines.json", kl_out)
    write_json(out_dir / "news.json", nw_out)

    sources_used = {
        "indices": indices_src if m_state == "live" else m_state,
        "sectors": sectors_src if m_state == "live" else m_state,
        "klines": klines_src if kl_state == "live" else kl_state,
        "intraday": intraday_src if kl_state == "live" else kl_state,
        "news": news_src if nw_state == "live" else nw_state,
        "lhb": lhb_src if lhb_state == "live" else lhb_state,
    }

    section_states = {"market": m_state, "ladders": ld_state, "lhb": lhb_state, "klines": kl_state, "news": nw_state}
    missing_modules = [name for name, state in section_states.items() if state != "live"]
    missing_modules.extend(label for key, label in (
        ("zt_count", "limit_up_pool"), ("dt_count", "limit_down_pool"), ("zb_count", "broken_board_pool"),
    ) if ladder_stats[key] is None)
    if ladder_stats["prev_zt_perf"]["coverage"] != 1:
        missing_modules.append("prev_zt_quotes")
    if not ladder_stats.get("indices_cross_checked"):
        missing_modules.append("index_quote_cross_check")
    if not ladder_stats.get("core_quotes_cross_checked"):
        missing_modules.append("core_quote_cross_check")
    anomalies = list(dict.fromkeys(warning for warning in warnings if "偏差" in warning))
    quality_status = "degraded" if "demo" in section_states.values() else "partial" if missing_modules or anomalies else "ok"

    meta = {
        "updated_at": now_bj().isoformat(timespec="seconds"),
        "trade_date": trade_date_iso,
        "mode": determine_live_mode(),
        "source": "multi_source_live",
        "strategy_version": "4.0",
        "data_quality": {"status": quality_status, "missing_modules": missing_modules, "anomalies": anomalies},
        "sources_used": sources_used,
        "warnings": warnings,
    }
    write_json(out_dir / "meta.json", meta)
    _log_summary(meta)
    return 0


def _log_summary(meta: Dict[str, Any]) -> None:
    """Print a crisp single-line summary to stdout for GitHub Actions logs."""
    sources_str = json.dumps(meta.get("sources_used", {}), ensure_ascii=False, separators=(",", ":"))
    warnings_list = meta.get("warnings") or []
    print(
        f"[dragon-radar] mode={meta.get('mode')} trade_date={meta.get('trade_date')} "
        f"sources_used={sources_str} warnings={len(warnings_list)}"
    )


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
    fb_label = "cached_fallback" if kept_existing else "demo"
    meta = {
        "updated_at": now_bj().isoformat(timespec="seconds"),
        "trade_date": (existing_meta or demo_dataset["meta"]).get("trade_date", "2026-12-01"),
        "mode": "demo" if not kept_existing else (existing_meta or {}).get("mode", "demo"),
        "source": "cached_fallback" if kept_existing else "demo_2026_12_01",
        "strategy_version": "4.0",
        "data_quality": {"status": "partial" if kept_existing else "degraded", "missing_modules": [], "anomalies": ["演示或缓存回退"]},
        "sources_used": {
            "indices": fb_label,
            "sectors": fb_label,
            "klines": fb_label,
            "intraday": fb_label,
            "news": fb_label,
            "lhb": fb_label,
        },
        "warnings": warnings,
    }
    write_json(out_dir / "meta.json", meta)
    _log_summary(meta)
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
