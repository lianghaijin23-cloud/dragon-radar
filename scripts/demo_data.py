"""Realistic demo dataset modeled on the 2026-12-01 A-share trading session."""

from __future__ import annotations

import datetime as dt
import hashlib
import random
from typing import Any, Dict, List

from role_tagger import DEFAULT_PROFILES_PATH, RoleTagger
from seat_matcher import (
    SeatMatcher,
    classify_board,
    calculate_abnormal_moves,
    classify_limit_down_breakdown,
    evaluate_abnormal_risk,
    evaluate_sentiment,
)


def _recent_trading_dates(end_date_iso: str, count: int = 120) -> List[str]:
    """Generate `count` weekday trading dates ending on `end_date_iso` (ascending)."""
    end_d = dt.date.fromisoformat(end_date_iso)
    dates: List[str] = []
    cur = end_d
    while len(dates) < count:
        if cur.weekday() < 5:
            dates.append(cur.isoformat())
        cur -= dt.timedelta(days=1)
    dates.reverse()
    return dates


def _intraday_minute_labels() -> List[str]:
    """Return standard 241 A-share intraday minute timestamps (09:30-11:30, 13:00-15:00)."""
    labels: List[str] = []
    cur = dt.datetime(2026, 12, 1, 9, 30)
    end_am = dt.datetime(2026, 12, 1, 11, 30)
    while cur <= end_am:
        labels.append(cur.strftime("%H:%M"))
        cur += dt.timedelta(minutes=1)
    cur = dt.datetime(2026, 12, 1, 13, 1)
    end_pm = dt.datetime(2026, 12, 1, 15, 0)
    while cur <= end_pm:
        labels.append(cur.strftime("%H:%M"))
        cur += dt.timedelta(minutes=1)
    return labels


def _generate_demo_intraday(
    code: str,
    pre_close: float,
    final_close: float,
    final_pct_chg: float,
    first_seal_time: str = "",
    is_etf: bool = False,
    is_limit_down: bool = False,
) -> List[Dict[str, Any]]:
    """Generate realistic 241-point intraday timeshare curve with VWAP `avg` and `volume`."""
    labels = _intraday_minute_labels()
    n = len(labels)
    seed = int(hashlib.md5(f"{code}_intra".encode("utf-8")).hexdigest()[:8], 16)
    rng = random.Random(seed)
    digits = 3 if is_etf else 2
    limit_pct = 20.0 if code.startswith(("300", "301", "688")) else 10.0
    is_limit_up = (not is_etf) and (final_pct_chg >= limit_pct - 0.3)

    # Determine seal minute index for limit-up stocks
    seal_idx = n - 1
    if is_limit_up:
        hhmm = first_seal_time[:5] if first_seal_time else "10:15"
        if hhmm in labels:
            seal_idx = labels.index(hhmm)
        else:
            seal_idx = min(max(int(n * 0.25), 10), n - 20)

    # Determine start price at 09:30
    if is_limit_up:
        open_p = round(pre_close * (1.0 + rng.uniform(0.015, 0.045)), digits)
    elif is_limit_down:
        open_p = round(pre_close * (1.0 - rng.uniform(0.03, 0.07)), digits)
    elif is_etf:
        open_p = round(pre_close * (1.0 + rng.uniform(-0.004, 0.004)), digits)
    else:
        open_p = round(pre_close * (1.0 + rng.uniform(-0.015, 0.025)), digits)

    hi_bound = round(pre_close * (1.0 + limit_pct / 100.0), digits) if not is_etf else pre_close * 1.1
    lo_bound = round(pre_close * (1.0 - limit_pct / 100.0), digits) if not is_etf else pre_close * 0.9

    prices: List[float] = []
    cur_p = open_p
    for i in range(n):
        if is_limit_up:
            if i >= seal_idx:
                cur_p = final_close
            else:
                progress = i / max(seal_idx, 1)
                target = open_p + (final_close - open_p) * (progress ** 0.85)
                noise = rng.gauss(0, pre_close * 0.005)
                cur_p = round(min(max(target + noise, lo_bound), final_close), digits)
        elif is_limit_down:
            drop_idx = min(35, n - 1)
            if i >= drop_idx:
                cur_p = final_close
            else:
                progress = i / max(drop_idx, 1)
                target = open_p + (final_close - open_p) * progress
                noise = rng.gauss(0, pre_close * 0.004)
                cur_p = round(max(min(target + noise, hi_bound), final_close), digits)
        else:
            progress = i / max(n - 1, 1)
            target = open_p + (final_close - open_p) * progress
            amp = pre_close * (0.0018 if is_etf else 0.0065)
            cur_p = round(cur_p + (target - cur_p) * 0.14 + rng.gauss(0, amp), digits)
            cur_p = round(min(max(cur_p, lo_bound), hi_bound), digits)
        prices.append(cur_p)
    prices[-1] = round(final_close, digits)

    base_vol = 28000 if is_etf else int(rng.uniform(4000, 14000))
    points: List[Dict[str, Any]] = []
    cum_pv = 0.0
    cum_v = 0
    for i, t_str in enumerate(labels):
        p = prices[i]
        # U-shaped intraday volume profile, lower while flat-sealed
        if i < 15 or i > n - 15:
            mult = rng.uniform(1.5, 2.6)
        elif is_limit_up and i > seal_idx + 2:
            mult = rng.uniform(0.15, 0.45)
        elif is_limit_down and i > 38:
            mult = rng.uniform(0.2, 0.6)
        else:
            mult = rng.uniform(0.6, 1.4)
        vol = max(int(base_vol * mult), 200)
        cum_pv += p * vol
        cum_v += vol
        avg_p = round(cum_pv / cum_v, digits)
        points.append(
            {
                "time": t_str,
                "price": p,
                "avg": avg_p,
                "volume": vol,
            }
        )
    return points


def _generate_demo_kline_bars(
    code: str,
    final_close: float,
    final_pct_chg: float,
    dates: List[str],
    boards: int = 0,
    is_etf: bool = False,
    is_limit_down: bool = False,
) -> List[Dict[str, Any]]:
    """Generate deterministic 120-day OHLCV bars matching the final bar's close & pct_chg."""
    seed = int(hashlib.md5(code.encode("utf-8")).hexdigest()[:8], 16)
    rng = random.Random(seed)
    n = len(dates)
    digits = 3 if is_etf else 2
    limit_pct = 20.0 if code.startswith(("300", "301", "688")) else 10.0

    pcts: List[float] = [0.0] * n
    pcts[-1] = float(final_pct_chg)

    tail_boards = max(boards - 1, 0)
    for i in range(1, tail_boards + 1):
        idx = n - 1 - i
        if idx >= 0:
            pcts[idx] = round(limit_pct + rng.uniform(-0.04, 0.04), 2)

    vol_scale = 1.1 if is_etf else (3.6 if limit_pct >= 20.0 else 2.6)
    end_random = n - 1 - tail_boards
    for idx in range(end_random):
        wave = 0.25 if (idx > end_random - 14 and not is_limit_down) else (
            -0.25 if (idx > end_random - 8 and is_limit_down) else 0.04
        )
        raw = rng.gauss(wave, vol_scale)
        cap = 4.5 if is_etf else min(limit_pct - 0.5, 9.5)
        pcts[idx] = round(max(-cap, min(cap, raw)), 2)

    closes: List[float] = [0.0] * n
    closes[-1] = round(final_close, digits)
    for idx in range(n - 2, -1, -1):
        denom = 1.0 + pcts[idx + 1] / 100.0
        prev_c = closes[idx + 1] / max(denom, 0.5)
        closes[idx] = round(max(prev_c, 0.1), digits)

    base_vol = int(rng.uniform(420000, 1400000)) if not is_etf else int(rng.uniform(3500000, 9000000))
    bars: List[Dict[str, Any]] = []
    for idx, d in enumerate(dates):
        close = closes[idx]
        prev_close = closes[idx - 1] if idx > 0 else round(close / (1.0 + pcts[idx] / 100.0), digits)
        actual_pct = round(((close - prev_close) / prev_close) * 100.0, 2) if prev_close > 0 else 0.0
        if idx == n - 1:
            actual_pct = round(final_pct_chg, 2)

        if idx >= n - max(boards, 1) and boards >= 2:
            open_gap = rng.uniform(0.01, 0.045)
        elif idx == n - 1 and is_limit_down:
            open_gap = rng.uniform(-0.06, -0.01)
        else:
            open_gap = rng.uniform(-0.018, 0.018)
        open_p = round(max(prev_close * (1.0 + open_gap), 0.05), digits)

        upper_wick = abs(rng.gauss(0.012 if not is_etf else 0.005, 0.008))
        lower_wick = abs(rng.gauss(0.012 if not is_etf else 0.005, 0.008))
        high_p = round(max(open_p, close) * (1.0 + (0.0 if actual_pct >= limit_pct - 0.2 else upper_wick)), digits)
        low_p = round(min(open_p, close) * (1.0 - (0.0 if actual_pct <= -limit_pct + 0.2 else lower_wick)), digits)
        high_p = max(high_p, open_p, close)
        low_p = min(low_p, open_p, close)

        vol_mult = 1.0 + min(abs(actual_pct) / 6.0, 2.5) + rng.uniform(-0.25, 0.45)
        if idx >= n - max(boards, 1) and boards >= 2:
            vol_mult *= 1.45
        volume = max(int(base_vol * max(vol_mult, 0.35)), 10000)

        bars.append(
            {
                "date": d,
                "open": open_p,
                "high": high_p,
                "low": low_p,
                "close": close,
                "volume": volume,
                "pct_chg": actual_pct,
            }
        )

    return bars


def build_demo_news() -> Dict[str, Any]:
    """Return 12 realistic domestic & international breaking news items for 2026-12-01."""
    items = [
        {
            "id": "n1",
            "time": "2026-12-01 18:15",
            "region": "domestic",
            "importance": "high",
            "sentiment": "bullish",
            "title": "工信部等部门推进算力基础设施高质量发展，加速1.6T光模块与国产智算集群部署",
            "summary": "政策明确提出加快高速光互联、液冷智算中心及国产算力卡规模化落地，CPO/光模块及华为昇腾生态链迎持续催化。",
            "source": "财联社",
            "sectors": ["CPO/光模块", "华为算力"],
        },
        {
            "id": "n2",
            "time": "2026-12-01 17:48",
            "region": "domestic",
            "importance": "high",
            "sentiment": "bearish",
            "title": "5连板证通电子盘后公告澄清：目前未与华为昇腾开展算力合作",
            "summary": "连板高度标证通电子发布异动澄清公告，提示短期涨幅偏离基本面且不存在市场传闻合作，次日需严防高标竞价核按钮。",
            "source": "证券时报",
            "sectors": ["华为算力", "信创/金融科技"],
        },
        {
            "id": "n3",
            "time": "2026-12-01 17:20",
            "region": "international",
            "importance": "high",
            "sentiment": "bullish",
            "title": "英伟达新一代AI机柜光互联需求超预期，北美云厂商上调2027年光模块采购指引",
            "summary": "华尔街研报显示北美四大云巨头800G/1.6T光模块订单能见度延伸至明年下半年，海外AI硬件链走强直接提振A股CPO中军。",
            "source": "华尔街见闻",
            "sectors": ["CPO/光模块", "半导体/AI芯片"],
        },
        {
            "id": "n4",
            "time": "2026-12-01 16:55",
            "region": "international",
            "importance": "high",
            "sentiment": "neutral",
            "title": "美联储多位官员释放谨慎降息信号，美元指数小幅反弹至高位震荡",
            "summary": "市场对年底议息会议降息节奏分歧加大，美债收益率维持高位，外资配置盘短期偏向业绩确定性高的科技中军。",
            "source": "金十数据",
            "sectors": ["宏观/汇率"],
        },
        {
            "id": "n5",
            "time": "2026-12-01 16:30",
            "region": "domestic",
            "importance": "high",
            "sentiment": "bearish",
            "title": "科蓝软件突发收到行政处罚事先告知书，股票将被实施其他风险警示（ST）",
            "summary": "个股因历史财务披露违规触发ST红线，一字20cm跌停引发部分高位游资踩雷，再次警示龙虎榜排雷须紧盯盘后公告。",
            "source": "财联社",
            "sectors": ["信创/金融科技"],
        },
        {
            "id": "n6",
            "time": "2026-12-01 15:40",
            "region": "domestic",
            "importance": "normal",
            "sentiment": "bullish",
            "title": "两市缩量至1.9万亿但机构与北向逆势大买光通信，福晶科技/光迅科技获超7亿净买入",
            "summary": "龙虎榜显示全市场强分歧缩量背景下，真机构席位与深股通逆势重仓硬科技光学及光模块核心，筹码结构显著优于纯情绪小票。",
            "source": "东方财富",
            "sectors": ["CPO/光模块", "半导体/AI芯片"],
        },
        {
            "id": "n7",
            "time": "2026-12-01 14:50",
            "region": "international",
            "importance": "high",
            "sentiment": "bearish",
            "title": "美国拟对部分东南亚光伏组件及小家电供应链升级关税审查",
            "summary": "海外贸易摩擦担忧升温，出口依赖度较高的光伏设备与小家电板块承压明显，机构资金加速撤离相关权重与题材股。",
            "source": "路透财经",
            "sectors": ["新能源/光伏", "消费/家电"],
        },
        {
            "id": "n8",
            "time": "2026-12-01 13:15",
            "region": "international",
            "importance": "normal",
            "sentiment": "bullish",
            "title": "国际现货黄金站稳高位，中东地缘风险反复推动避险买盘回流",
            "summary": "COMEX黄金与布伦特原油日内小幅走强，海外避险情绪升温但对A股内资科技主线扰动有限。",
            "source": "金十数据",
            "sectors": ["贵金属/原油"],
        },
        {
            "id": "n9",
            "time": "2026-12-01 11:25",
            "region": "domestic",
            "importance": "normal",
            "sentiment": "bullish",
            "title": "国内多家头部车企公布2026人形机器人量产时间表，精密轴承与灵巧手订单加速",
            "summary": "机器人产业链由概念炒作转向定点量产验证，汽车零部件跨界标的获资金轮动关注。",
            "source": "财联社",
            "sectors": ["机器人"],
        },
        {
            "id": "n10",
            "time": "2026-12-01 10:18",
            "region": "international",
            "importance": "normal",
            "sentiment": "bullish",
            "title": "台积电与海力士加速扩充CoWoS与HBM4先进封装产能，国产封测设备迎外溢机遇",
            "summary": "全球AI算力芯片供不应求推动先进封装资本开支上调，A股半导体封装与设备板块盘中异动走强。",
            "source": "华尔街见闻",
            "sectors": ["半导体/AI芯片"],
        },
        {
            "id": "n11",
            "time": "2026-12-01 09:42",
            "region": "domestic",
            "importance": "normal",
            "sentiment": "neutral",
            "title": "央行今日开展逆回购操作维稳月初流动性，银行间资金面保持平稳",
            "summary": "跨月后市场短期利率回落，宏观流动性充裕，但短线量能萎缩制约题材普涨高度。",
            "source": "财联社",
            "sectors": ["宏观/汇率"],
        },
        {
            "id": "n12",
            "time": "2026-12-01 08:30",
            "region": "international",
            "importance": "normal",
            "sentiment": "neutral",
            "title": "日本央行行长重申视通胀数据审慎评估加息路径，日元汇率小幅波动",
            "summary": "亚太市场早盘反应平淡，日经指数窄幅震荡，未引发跨境套息交易剧烈平仓。",
            "source": "金十数据",
            "sectors": ["宏观/汇率"],
        },
    ]
    return {
        "updated_at": "2026-12-01 18:30:00",
        "items": items,
    }


def build_demo_dataset(matcher: SeatMatcher) -> Dict[str, Any]:
    """Generate complete demo payloads for meta, market, ladders, lhb, klines, and news."""
    trade_date = "2026-12-01"
    updated_at = "2026-12-01T15:30:00+08:00"

    # 1. Market data
    turnover_yi = 18995.65
    turnover_delta_yi = -4241.80
    prev_turnover_yi = round(turnover_yi - turnover_delta_yi, 2)

    breadth = {
        "up": 1842,
        "down": 3295,
        "flat": 218,
        "limit_up": 72,
        "limit_down": 18,
        "broken_boards": 38,
        "seal_rate": round(72 / (72 + 38) * 100.0, 1),
        "promotion_rate": 28.6,
    }

    phase, phase_level, position_advice = evaluate_sentiment(
        breadth=breadth,
        turnover_yi=turnover_yi,
        turnover_delta_yi=turnover_delta_yi,
        sh_pct_chg=-0.58,
    )

    market = {
        "trade_date": trade_date,
        "phase": phase,
        "phase_level": phase_level,
        "position_advice": position_advice,
        "index_axis": "弱",
        "sentiment_axis": "分歧",
        "quadrant": "未知",
        "temp_state": "过热分歧",
        "risk_gate": {"posture": "减仓防分歧", "headline": "演示数据：高位分歧加大，收缩风险预算并验证开盘承接", "triggers": []},
        "weight_support_alert": None,
        "promotion_tiers": {"1to2": {"hit": 12, "total": 42, "rate": 28.6}, "2to3": {"hit": 5, "total": 16, "rate": 31.2}, "3plus": {"hit": 2, "total": 5, "rate": 40.0}, "overall": {"hit": 19, "total": 63, "rate": 30.2}},
        "prev_zt_perf": {"sample_count": 63, "coverage": 1.0, "red_rate": 0.63, "avg_pct_chg": 2.14, "first_board_avg_pct": 1.72, "multi_board_avg_pct": 3.08, "big_loss_count": 4, "limit_down_count": 1},
        "indices": [
            {
                "code": "000001",
                "name": "上证指数",
                "close": 3653.22,
                "pct_chg": -0.58,
                "chg": -21.31,
                "turnover_yi": 7684.20,
            },
            {
                "code": "399001",
                "name": "深证成指",
                "close": 11842.65,
                "pct_chg": -0.84,
                "chg": -100.32,
                "turnover_yi": 11311.45,
            },
            {
                "code": "399006",
                "name": "创业板指",
                "close": 2546.18,
                "pct_chg": -1.12,
                "chg": -28.84,
                "turnover_yi": 5218.90,
            },
            {
                "code": "000688",
                "name": "科创50",
                "close": 1088.45,
                "pct_chg": 0.46,
                "chg": 4.98,
                "turnover_yi": 1492.30,
            },
            {
                "code": "899050",
                "name": "北证50",
                "close": 1312.74,
                "pct_chg": -1.65,
                "chg": -22.02,
                "turnover_yi": 286.50,
            },
        ],
        "turnover": {
            "total_yi": turnover_yi,
            "delta_yi": turnover_delta_yi,
            "prev_yi": prev_turnover_yi,
        },
        "breadth": breadth,
        "etf_radar": [
            {
                "code": "588000",
                "name": "科创50ETF",
                "price": 1.124,
                "pct_chg": 0.54,
                "turnover_yi": 58.62,
                "role": "硬科技风向标 · 逆势微红，算力/光学方向承接较强",
            },
            {
                "code": "510300",
                "name": "沪深300ETF",
                "price": 4.182,
                "pct_chg": -0.43,
                "turnover_yi": 64.15,
                "role": "权重大盘锚 · 缩量回踩均线，无恐慌性抛压",
            },
            {"code": "512800", "name": "银行ETF", "price": 1.312, "pct_chg": 0.22, "turnover_yi": 12.3, "role": "银行红利权重锚"},
        ],
        "hot_sectors": [
            {"name": "CPO/光模块", "pct_chg": 3.82, "tag": "9涨停 · 领涨 光迅科技"},
            {"name": "华为算力/信创", "pct_chg": 2.94, "tag": "11涨停 · 领涨 拓维信息"},
            {"name": "光学光电子/PCB", "pct_chg": 2.41, "tag": "7涨停 · 领涨 福晶科技"},
            {"name": "机器人/汽车零部件", "pct_chg": 1.76, "tag": "8涨停 · 领涨 光洋股份"},
        ],
        "cold_sectors": [
            {"name": "小家电/消费", "pct_chg": -2.85, "tag": "4跌停 · 领跌 九阳股份"},
            {"name": "稀土永磁", "pct_chg": -2.14, "tag": "机构派发 · 中国稀土"},
            {"name": "光伏设备", "pct_chg": -1.96, "tag": "3跌停 · 领跌 双良节能"},
            {"name": "白酒/食品饮料", "pct_chg": -1.68, "tag": "资金流出 · 弱势补跌"},
        ],
    }

    # 2. Ladders data
    def make_ladder_stock(
        code: str,
        name: str,
        boards: int,
        pct_chg: float,
        turnover_yi: float,
        sector: str,
        first_seal_time: str,
        open_count: int,
        abnormal_10d_pct: float,
        risk_note: str = "",
    ) -> Dict[str, Any]:
        board_type, tradable = classify_board(code)
        abnormal_risk = evaluate_abnormal_risk(abnormal_10d_pct, boards)
        return {
            "code": code,
            "name": name,
            "board_type": board_type,
            "tradable": tradable,
            "pct_chg": pct_chg,
            "turnover_yi": turnover_yi,
            "sector": sector,
            "first_seal_time": first_seal_time,
            "open_count": open_count,
            "abnormal_10d_pct": abnormal_10d_pct,
            "abnormal_10d_headroom": round(100.0 - abnormal_10d_pct, 1),
            "abnormal_basis": "board_approx",
            "abnormal_risk": abnormal_risk,
            "risk_note": risk_note,
        }

    ladders_groups = [
        {
            "boards": 5,
            "stocks": [
                make_ladder_stock(
                    "002197", "证通电子", 5, 10.02, 18.45, "华为算力/信创",
                    "09:32:15", 1, 61.2, "盘后公告澄清无华为昇腾合作，严防次日竞价核按钮",
                )
            ],
        },
        {
            "boards": 4,
            "stocks": [
                make_ladder_stock(
                    "002261", "拓维信息", 4, 10.01, 68.40, "华为算力/信创",
                    "10:18:42", 2, 48.5, "容量核心换手板，卖一开源量化止盈，机构+北向承接强劲",
                ),
                make_ladder_stock(
                    "000158", "常山北明", 4, 10.00, 74.12, "华为算力/信创",
                    "10:42:09", 3, 56.8, "4板高换手分歧晋级，需观察次日承接力度",
                ),
            ],
        },
        {
            "boards": 3,
            "stocks": [
                make_ladder_stock(
                    "000823", "超声电子", 3, 10.03, 24.36, "CPO/光模块",
                    "09:46:30", 1, 35.4, "机构+北向+成都天府大道共振，筹码健康",
                ),
                make_ladder_stock(
                    "002708", "光洋股份", 3, 10.05, 19.82, "机器人/汽车零部件",
                    "10:05:18", 1, 34.8, "板块前排换手身位龙",
                ),
                make_ladder_stock(
                    "603005", "晶方科技", 3, 10.01, 31.25, "半导体/AI芯片",
                    "13:21:05", 2, 36.2, "午后回封，封单偏弱需防次日分歧",
                ),
            ],
        },
        {
            "boards": 2,
            "stocks": [
                make_ladder_stock(
                    "002281", "光迅科技", 2, 10.00, 46.82, "CPO/光模块",
                    "10:11:24", 0, 24.6, "机构净买2.66亿+北向+格局游资共振，S级中军",
                ),
                make_ladder_stock(
                    "002222", "福晶科技", 2, 10.01, 39.54, "CPO/光模块",
                    "09:54:12", 0, 25.1, "机构净买4.83亿主导，趋势主升形态",
                ),
                make_ladder_stock(
                    "300308", "中际旭创", 2, 20.00, 112.40, "CPO/光模块",
                    "13:45:00", 1, 42.3, "20cm权重中军放量涨停，引领算力硬件回流",
                ),
                make_ladder_stock(
                    "002413", "雷科防务", 2, 10.04, 14.62, "商业航天/雷达",
                    "14:18:33", 2, 23.5, "尾盘偷袭封板，量化扎堆注意次日兑现",
                ),
            ],
        },
        {
            "boards": 1,
            "stocks": [
                make_ladder_stock(
                    "002050", "三花智控", 1, 10.00, 58.40, "人形机器人/汽配",
                    "09:52:10", 0, 14.2, "机器人+特斯拉链双属性中军放量首板突破",
                ),
                make_ladder_stock(
                    "600111", "北方稀土", 1, 10.02, 49.30, "稀土永磁",
                    "10:14:05", 0, 13.8, "轻稀土行业龙头放量启动首板",
                ),
                make_ladder_stock(
                    "000002", "万科A", 1, 10.04, 44.15, "房地产/化债",
                    "10:28:40", 1, 12.6, "地产核心中军政策预期驱动涨停",
                ),
                make_ladder_stock(
                    "300058", "蓝色光标", 1, 20.00, 52.80, "AI应用/传媒",
                    "11:02:18", 1, 24.5, "20cm AI营销应用容量中军首板",
                ),
                make_ladder_stock(
                    "000733", "振华科技", 1, 10.00, 21.60, "军工电子/商业航天",
                    "10:36:22", 0, 11.4, "军工电子+商业航天行业龙头首板",
                ),
                make_ladder_stock(
                    "600392", "盛和资源", 1, 10.01, 26.40, "稀土永磁",
                    "10:48:15", 1, 13.1, "稀土板块中军协同涨停",
                ),
                make_ladder_stock(
                    "001696", "宗申动力", 1, 10.03, 28.90, "低空经济",
                    "13:18:04", 1, 15.2, "低空航发人气标的放量首板",
                ),
                make_ladder_stock(
                    "002585", "双星新材", 1, 10.06, 9.85, "光学膜/固态电池",
                    "13:55:12", 1, 11.8, "多属性低位首板补涨跟风",
                ),
                make_ladder_stock(
                    "002657", "中科金财", 1, 10.02, 12.40, "金融科技/AI应用",
                    "14:22:30", 2, 14.0, "尾盘跟随AI应用与互金情绪封板",
                ),
            ],
        },
    ]

    for grp in ladders_groups:
        grp["count"] = len(grp["stocks"])

    broken_watch = [
        {
            "code": "002371",
            "name": "北方华创",
            "board_type": "主板",
            "tradable": True,
            "prev_boards": 2,
            "pct_chg": 3.45,
            "close": 412.50,
            "turnover_yi": 68.20,
            "sector": "半导体设备",
            "watch_type": "趋势断板承接",
            "note": "昨日涨停今日放量换手收红，机构承接强，关注回踩5日线低吸",
        },
        {
            "code": "300339",
            "name": "润和软件",
            "board_type": "创业板",
            "tradable": True,
            "prev_boards": 2,
            "pct_chg": 4.82,
            "close": 56.40,
            "turnover_yi": 82.60,
            "sector": "华为鸿蒙/金融科技",
            "watch_type": "断板反包观察",
            "note": "鸿蒙+互金双属性20cm高人气中军，断板放量收阳具备强反包基因",
        },
        {
            "code": "603960",
            "name": "克来机电",
            "board_type": "主板",
            "tradable": True,
            "prev_boards": 4,
            "pct_chg": 1.65,
            "close": 31.42,
            "turnover_yi": 29.80,
            "sector": "人形机器人/工业母机",
            "watch_type": "主动绕异动",
            "note": "4连板后主动控幅收小红盘绕开10日严重异动红线，盯紧次日弱转强",
            "verify_gate": "仅观察节点 · 需次日竞价+开盘承接+板块助攻三重验证",
        },
        {
            "code": "000636",
            "name": "风华高科",
            "board_type": "主板",
            "tradable": True,
            "prev_boards": 1,
            "pct_chg": 5.18,
            "close": 16.85,
            "turnover_yi": 22.40,
            "sector": "MLCC/被动元件",
            "watch_type": "炸板强承接",
            "note": "盘中冲板受缩量环境影响炸板，尾盘稳住+5%上方，承接扎实",
        },
        {
            "code": "002456",
            "name": "欧菲光",
            "board_type": "主板",
            "tradable": True,
            "prev_boards": 2,
            "pct_chg": -1.85,
            "close": 14.32,
            "turnover_yi": 54.10,
            "sector": "华为手机/消费电子",
            "watch_type": "断板反包观察",
            "note": "多属性超级人气大票，缩量回踩5日线未破位，观察主线回流反包",
        },
    ]

    radar_688 = [
        {
            "code": "688313", "name": "仕佳光子", "board_type": "科创板", "tradable": False,
            "pct_chg": 20.00, "turnover_yi": 21.85, "sector": "CPO/光模块",
            "note": "20cm涨停带动主板光迅科技/福晶科技走强（无688权限仅观察）",
        },
        {
            "code": "688256", "name": "寒武纪", "board_type": "科创板", "tradable": False,
            "pct_chg": 12.45, "turnover_yi": 84.20, "sector": "半导体/AI芯片",
            "note": "AI算力方向情绪风向标（无688权限仅观察）",
        },
        {
            "code": "688041", "name": "海光信息", "board_type": "科创板", "tradable": False,
            "pct_chg": 8.62, "turnover_yi": 62.10, "sector": "华为算力/信创",
            "note": "映射主板信创与算力中军情绪（无688权限仅观察）",
        },
    ]

    limit_down_list = [
        {
            "code": "002242", "name": "九阳股份", "board_type": "主板", "tradable": True,
            "pct_chg": -10.01, "turnover_yi": 14.28, "sector": "小家电/消费",
            "reason": "机构净卖1.49亿，国信浙江互联网+拉萨系抄底接盘，C级避坑",
        },
        {
            "code": "300663", "name": "科蓝软件", "board_type": "创业板", "tradable": True,
            "pct_chg": -20.00, "turnover_yi": 9.65, "sector": "信创/金融科技",
            "reason": "突发行政处罚拟实施ST，一字跌停排雷警示",
        },
        {
            "code": "600481", "name": "双良节能", "board_type": "主板", "tradable": True,
            "pct_chg": -9.98, "turnover_yi": 11.42, "sector": "光伏设备",
            "reason": "高位补跌放量封死跌停，严禁盲目抄底",
        },
    ]

    tagger = RoleTagger(config_path=DEFAULT_PROFILES_PATH)
    tagger.enrich_ladders(ladders_groups, radar_688, limit_down_list, broken_watch)

    market["limit_down_breakdown"] = classify_limit_down_breakdown(limit_down_list, {"002242"})

    ladders = {
        "trade_date": trade_date,
        "max_boards": 5,
        "total_limit_up": breadth["limit_up"],
        "ladders": ladders_groups,
        "radar_688": radar_688,
        "limit_down_list": limit_down_list,
        "limit_down_breakdown": market["limit_down_breakdown"],
        "promotion_tiers": market["promotion_tiers"],
        "prev_zt_perf": market["prev_zt_perf"],
        "broken_watch": broken_watch,
    }

    # 3. LHB data
    raw_lhb_cases: List[Dict[str, Any]] = [
        {
            "code": "002222", "name": "福晶科技", "pct_chg": 10.01, "close": 41.88,
            "turnover_yi": 39.54, "extra_tags": ["光学晶体", "2连板"],
            "buy_seats": [
                {"name": "机构专用", "buy_wan": 21540.0, "sell_wan": 820.0},
                {"name": "机构专用", "buy_wan": 17260.0, "sell_wan": 540.0},
                {"name": "机构专用", "buy_wan": 11850.0, "sell_wan": 390.0},
                {"name": "兴业证券股份有限公司陕西分公司", "buy_wan": 8640.0, "sell_wan": 120.0},
                {"name": "深股通专用", "buy_wan": 7420.0, "sell_wan": 3120.0},
            ],
            "sell_seats": [
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 650.0, "sell_wan": 6840.0},
                {"name": "中国国际金融股份有限公司上海分公司", "buy_wan": 420.0, "sell_wan": 5210.0},
                {"name": "东方财富证券股份有限公司拉萨团结路第二证券营业部", "buy_wan": 310.0, "sell_wan": 3890.0},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 1200.0, "sell_wan": 3140.0},
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 2350.0},
            ],
        },
        {
            "code": "002281", "name": "光迅科技", "pct_chg": 10.00, "close": 54.12,
            "turnover_yi": 46.82, "extra_tags": ["光模块中军", "2连板"],
            "buy_seats": [
                {"name": "机构专用", "buy_wan": 16800.0, "sell_wan": 1120.0},
                {"name": "机构专用", "buy_wan": 12450.0, "sell_wan": 680.0},
                {"name": "深股通专用", "buy_wan": 11240.0, "sell_wan": 4850.0},
                {"name": "国泰海通证券股份有限公司南京太平南路证券营业部", "buy_wan": 9380.0, "sell_wan": 210.0},
                {"name": "招商证券股份有限公司福州六一中路证券营业部", "buy_wan": 8150.0, "sell_wan": 0.0},
            ],
            "sell_seats": [
                {"name": "开源证券股份有限公司西安西大街证券营业部", "buy_wan": 920.0, "sell_wan": 7420.0},
                {"name": "深股通专用", "buy_wan": 0.0, "sell_wan": 4850.0},
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 2650.0},
                {"name": "华泰证券股份有限公司总部", "buy_wan": 540.0, "sell_wan": 4120.0},
                {"name": "国盛证券有限责任公司宁波桑田路证券营业部", "buy_wan": 180.0, "sell_wan": 3280.0},
            ],
        },
        {
            "code": "002261", "name": "拓维信息", "pct_chg": 10.01, "close": 28.68,
            "turnover_yi": 68.40, "extra_tags": ["华为算力", "4连板"],
            "buy_seats": [
                {"name": "深股通专用", "buy_wan": 15420.0, "sell_wan": 6120.0},
                {"name": "机构专用", "buy_wan": 12860.0, "sell_wan": 1450.0},
                {"name": "中信证券股份有限公司北京呼家楼证券营业部", "buy_wan": 11400.0, "sell_wan": 320.0},
                {"name": "国泰海通证券股份有限公司上海江苏路证券营业部", "buy_wan": 9650.0, "sell_wan": 180.0},
                {"name": "机构专用", "buy_wan": 7820.0, "sell_wan": 960.0},
            ],
            "sell_seats": [
                {"name": "开源证券股份有限公司西安西大街证券营业部", "buy_wan": 1120.0, "sell_wan": 8140.0},
                {"name": "深股通专用", "buy_wan": 0.0, "sell_wan": 6120.0},
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 760.0, "sell_wan": 5890.0},
                {"name": "中国银河证券股份有限公司绍兴证券营业部", "buy_wan": 340.0, "sell_wan": 4650.0},
                {"name": "财通证券股份有限公司杭州上塘路证券营业部", "buy_wan": 110.0, "sell_wan": 3920.0},
            ],
        },
        {
            "code": "000823", "name": "超声电子", "pct_chg": 10.03, "close": 14.59,
            "turnover_yi": 24.36, "extra_tags": ["PCB硬件", "3连板"],
            "buy_seats": [
                {"name": "机构专用", "buy_wan": 8420.0, "sell_wan": 560.0},
                {"name": "深股通专用", "buy_wan": 6850.0, "sell_wan": 2140.0},
                {"name": "国泰海通证券股份有限公司成都天府大道证券营业部", "buy_wan": 5920.0, "sell_wan": 180.0},
                {"name": "中信证券股份有限公司北京光华路证券营业部", "buy_wan": 5140.0, "sell_wan": 0.0},
                {"name": "机构专用", "buy_wan": 4680.0, "sell_wan": 320.0},
            ],
            "sell_seats": [
                {"name": "东方财富证券股份有限公司拉萨东环路第二证券营业部", "buy_wan": 420.0, "sell_wan": 3150.0},
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 210.0, "sell_wan": 2980.0},
                {"name": "深股通专用", "buy_wan": 0.0, "sell_wan": 2140.0},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 520.0, "sell_wan": 1960.0},
                {"name": "广发证券股份有限公司广州天河路证券营业部", "buy_wan": 90.0, "sell_wan": 1540.0},
            ],
        },
        {
            "code": "000158", "name": "常山北明", "pct_chg": 10.00, "close": 26.40,
            "turnover_yi": 74.12, "extra_tags": ["华为信创", "4连板"],
            "buy_seats": [
                {"name": "中国银河证券股份有限公司大连黄河路证券营业部", "buy_wan": 12400.0, "sell_wan": 840.0},
                {"name": "中国银河证券股份有限公司上海浦东新闸路证券营业部", "buy_wan": 9850.0, "sell_wan": 420.0},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 8120.0, "sell_wan": 3640.0},
                {"name": "深股通专用", "buy_wan": 7650.0, "sell_wan": 6980.0},
                {"name": "国盛证券有限责任公司宁波桑田路证券营业部", "buy_wan": 6420.0, "sell_wan": 510.0},
            ],
            "sell_seats": [
                {"name": "深股通专用", "buy_wan": 0.0, "sell_wan": 6980.0},
                {"name": "中信证券股份有限公司上海溧阳路证券营业部", "buy_wan": 450.0, "sell_wan": 6420.0},
                {"name": "开源证券股份有限公司西安西大街证券营业部", "buy_wan": 610.0, "sell_wan": 5380.0},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 0.0, "sell_wan": 3640.0},
                {"name": "华鑫证券有限责任公司上海宛平南路证券营业部", "buy_wan": 220.0, "sell_wan": 3120.0},
            ],
        },
        {
            "code": "002413", "name": "雷科防务", "pct_chg": 10.04, "close": 7.89,
            "turnover_yi": 14.62, "extra_tags": ["商业航天", "尾盘板"],
            "buy_seats": [
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 4280.0, "sell_wan": 620.0},
                {"name": "开源证券股份有限公司西安西大街证券营业部", "buy_wan": 3650.0, "sell_wan": 480.0},
                {"name": "中国国际金融股份有限公司上海分公司", "buy_wan": 3120.0, "sell_wan": 540.0},
                {"name": "华泰证券股份有限公司总部", "buy_wan": 2840.0, "sell_wan": 310.0},
                {"name": "国泰海通证券股份有限公司宜昌珍珠路证券营业部", "buy_wan": 2410.0, "sell_wan": 0.0},
            ],
            "sell_seats": [
                {"name": "东方财富证券股份有限公司拉萨金融城南环路证券营业部", "buy_wan": 320.0, "sell_wan": 2650.0},
                {"name": "招商证券股份有限公司深圳深南东路证券营业部", "buy_wan": 180.0, "sell_wan": 2140.0},
                {"name": "光大证券股份有限公司佛山绿景路证券营业部", "buy_wan": 0.0, "sell_wan": 1980.0},
                {"name": "平安证券股份有限公司深圳深南东路罗湖商务中心证券营业部", "buy_wan": 110.0, "sell_wan": 1620.0},
                {"name": "国信证券股份有限公司浙江互联网分公司", "buy_wan": 420.0, "sell_wan": 1490.0},
            ],
        },
        {
            "code": "000831", "name": "中国稀土", "pct_chg": 3.42, "close": 34.18,
            "turnover_yi": 41.25, "extra_tags": ["稀土永磁", "游资机构博弈"],
            "buy_seats": [
                {"name": "国泰海通证券股份有限公司上海江苏路证券营业部", "buy_wan": 9840.0, "sell_wan": 320.0},
                {"name": "深股通专用", "buy_wan": 6420.0, "sell_wan": 5980.0},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 5210.0, "sell_wan": 2140.0},
                {"name": "机构专用", "buy_wan": 3150.0, "sell_wan": 480.0},
                {"name": "东方财富证券股份有限公司拉萨团结路第一证券营业部", "buy_wan": 2890.0, "sell_wan": 1120.0},
            ],
            "sell_seats": [
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 6450.0},
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 5120.0},
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 3380.0},
                {"name": "深股通专用", "buy_wan": 0.0, "sell_wan": 5980.0},
                {"name": "中信证券股份有限公司上海分公司", "buy_wan": 410.0, "sell_wan": 3240.0},
            ],
        },
        {
            "code": "002242", "name": "九阳股份", "pct_chg": -10.01, "close": 11.42,
            "turnover_yi": 14.28, "extra_tags": ["跌停板", "小家电"],
            "buy_seats": [
                {"name": "国信证券股份有限公司浙江互联网分公司", "buy_wan": 2840.0, "sell_wan": 410.0},
                {"name": "东方财富证券股份有限公司拉萨团结路第二证券营业部", "buy_wan": 2310.0, "sell_wan": 680.0},
                {"name": "东方财富证券股份有限公司拉萨东环路第一证券营业部", "buy_wan": 1950.0, "sell_wan": 520.0},
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 1420.0, "sell_wan": 890.0},
                {"name": "平安证券股份有限公司深圳分公司", "buy_wan": 1180.0, "sell_wan": 210.0},
            ],
            "sell_seats": [
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 6820.0},
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 4950.0},
                {"name": "机构专用", "buy_wan": 0.0, "sell_wan": 3130.0},
                {"name": "深股通专用", "buy_wan": 420.0, "sell_wan": 2640.0},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 310.0, "sell_wan": 1820.0},
            ],
        },
        {
            "code": "688313", "name": "仕佳光子", "pct_chg": 20.00, "close": 24.72,
            "turnover_yi": 21.85, "extra_tags": ["光芯片", "20cm首板"],
            "buy_seats": [
                {"name": "机构专用", "buy_wan": 7650.0, "sell_wan": 320.0},
                {"name": "沪股通专用", "buy_wan": 5840.0, "sell_wan": 1820.0},
                {"name": "国泰海通证券股份有限公司上海江苏路证券营业部", "buy_wan": 4920.0, "sell_wan": 0.0},
                {"name": "机构专用", "buy_wan": 4120.0, "sell_wan": 190.0},
                {"name": "华鑫证券有限责任公司上海宛平南路证券营业部", "buy_wan": 3280.0, "sell_wan": 110.0},
            ],
            "sell_seats": [
                {"name": "开源证券股份有限公司西安太华路证券营业部", "buy_wan": 410.0, "sell_wan": 3620.0},
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 280.0, "sell_wan": 2940.0},
                {"name": "沪股通专用", "buy_wan": 0.0, "sell_wan": 1820.0},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 350.0, "sell_wan": 1540.0},
                {"name": "东方财富证券股份有限公司拉萨金融大道证券营业部", "buy_wan": 220.0, "sell_wan": 1210.0},
            ],
        },
    ]

    lhb_items = [
        matcher.grade_lhb_item(
            code=item["code"],
            name=item["name"],
            pct_chg=item["pct_chg"],
            close=item["close"],
            turnover_yi=item["turnover_yi"],
            raw_buy_seats=item["buy_seats"],
            raw_sell_seats=item["sell_seats"],
            extra_tags=item.get("extra_tags"),
        )
        for item in raw_lhb_cases
    ]

    grade_order = {"S": 0, "A": 1, "C": 2}
    lhb_items.sort(
        key=lambda x: (
            grade_order.get(x["grade"], 9),
            0 if x["tradable"] else 1,
            -x["net_buy_wan"],
        )
    )

    ladder_roles_map: Dict[str, List[str]] = {}
    for grp in ladders_groups:
        for st in grp["stocks"]:
            ladder_roles_map[st["code"]] = st.get("roles", [])
    tagger.enrich_lhb_items(lhb_items, ladder_roles_map=ladder_roles_map)

    lhb = {
        "trade_date": trade_date,
        "summary": {
            "total": len(lhb_items),
            "s_count": sum(1 for x in lhb_items if x["grade"] == "S"),
            "a_count": sum(1 for x in lhb_items if x["grade"] == "A"),
            "c_count": sum(1 for x in lhb_items if x["grade"] == "C"),
        },
        "items": lhb_items,
    }

    # 4. K-lines data (120 trading days + 241-point intraday curve per stock)
    dates_120 = _recent_trading_dates(trade_date, count=120)
    demo_close_map: Dict[str, float] = {
        "002197": 13.84,
        "002708": 12.16,
        "603005": 35.62,
        "300308": 156.40,
        "688256": 584.20,
        "688041": 136.85,
        "300663": 14.24,
        "600481": 6.22,
        "002050": 27.94,
        "600111": 24.16,
        "000002": 9.32,
        "300058": 11.40,
        "000733": 52.80,
        "600392": 13.48,
        "001696": 26.85,
        "002585": 7.34,
        "002657": 24.60,
    }
    for bw in broken_watch:
        demo_close_map[bw["code"]] = float(bw["close"])
    for item in lhb_items:
        demo_close_map[item["code"]] = float(item["close"])
    for etf in market["etf_radar"]:
        demo_close_map[etf["code"]] = float(etf["price"])

    kline_specs: Dict[str, Dict[str, Any]] = {}
    for grp in ladders_groups:
        boards = int(grp["boards"])
        for st in grp["stocks"]:
            kline_specs[st["code"]] = {
                "code": st["code"],
                "name": st["name"],
                "board_type": st["board_type"],
                "close": demo_close_map.get(st["code"], 20.0),
                "pct_chg": float(st["pct_chg"]),
                "boards": boards,
                "first_seal_time": st.get("first_seal_time", ""),
                "is_etf": False,
                "is_limit_down": False,
            }
    for st in radar_688:
        kline_specs.setdefault(
            st["code"],
            {
                "code": st["code"],
                "name": st["name"],
                "board_type": st["board_type"],
                "close": demo_close_map.get(st["code"], 50.0),
                "pct_chg": float(st["pct_chg"]),
                "boards": 1 if float(st["pct_chg"]) >= 19.5 else 0,
                "first_seal_time": "10:36:14" if float(st["pct_chg"]) >= 19.5 else "",
                "is_etf": False,
                "is_limit_down": False,
            },
        )
    for st in broken_watch:
        kline_specs.setdefault(
            st["code"],
            {
                "code": st["code"],
                "name": st["name"],
                "board_type": st["board_type"],
                "close": float(st["close"]),
                "pct_chg": float(st["pct_chg"]),
                "boards": 0,
                "first_seal_time": "",
                "is_etf": False,
                "is_limit_down": False,
            },
        )
    for st in limit_down_list:
        kline_specs.setdefault(
            st["code"],
            {
                "code": st["code"],
                "name": st["name"],
                "board_type": st["board_type"],
                "close": demo_close_map.get(st["code"], 10.0),
                "pct_chg": float(st["pct_chg"]),
                "boards": 0,
                "first_seal_time": "",
                "is_etf": False,
                "is_limit_down": True,
            },
        )
    for item in lhb_items:
        kline_specs.setdefault(
            item["code"],
            {
                "code": item["code"],
                "name": item["name"],
                "board_type": item["board_type"],
                "close": float(item["close"]),
                "pct_chg": float(item["pct_chg"]),
                "boards": 0,
                "first_seal_time": "",
                "is_etf": False,
                "is_limit_down": float(item["pct_chg"]) <= -9.5,
            },
        )
    for etf in market["etf_radar"]:
        kline_specs[etf["code"]] = {
            "code": etf["code"],
            "name": etf["name"],
            "board_type": "ETF",
            "close": float(etf["price"]),
            "pct_chg": float(etf["pct_chg"]),
            "boards": 0,
            "first_seal_time": "",
            "is_etf": True,
            "is_limit_down": False,
        }

    kline_stocks: Dict[str, Any] = {}
    for code, spec in kline_specs.items():
        bars = _generate_demo_kline_bars(
            code=code,
            final_close=spec["close"],
            final_pct_chg=spec["pct_chg"],
            dates=dates_120,
            boards=spec["boards"],
            is_etf=spec["is_etf"],
            is_limit_down=spec["is_limit_down"],
        )
        pre_close = bars[-2]["close"] if len(bars) >= 2 else spec["close"]
        intraday = _generate_demo_intraday(
            code=code,
            pre_close=pre_close,
            final_close=spec["close"],
            final_pct_chg=spec["pct_chg"],
            first_seal_time=spec["first_seal_time"],
            is_etf=spec["is_etf"],
            is_limit_down=spec["is_limit_down"],
        )
        kline_stocks[code] = {
            "code": code,
            "name": spec["name"],
            "board_type": spec["board_type"],
            "pre_close": pre_close,
            "intraday": intraday,
            "bars": bars,
        }

    rolling_candidates = [
        (stock, group["boards"]) for group in ladders_groups if group["boards"] >= 2
        for stock in group["stocks"]
    ]
    rolling_candidates.extend((stock, stock["prev_boards"]) for stock in broken_watch)
    for stock, boards in rolling_candidates:
        bars = kline_stocks[stock["code"]]["bars"]
        moves = calculate_abnormal_moves([bar["close"] for bar in bars], boards, stock["board_type"])
        stock.update(moves)
        stock["abnormal_risk"] = evaluate_abnormal_risk(moves["abnormal_10d_pct"], boards, moves["abnormal_30d_pct"])

    klines = {
        "trade_date": trade_date,
        "stocks": kline_stocks,
    }

    # 5. News data
    news = build_demo_news()

    meta = {
        "updated_at": updated_at,
        "trade_date": trade_date,
        "mode": "demo",
        "source": "demo_2026_12_01",
        "strategy_version": "4.0",
        "data_quality": {"status": "degraded", "missing_modules": [], "anomalies": ["演示数据，不构成实时盘面证据"]},
        "sources_used": {
            "indices": "demo",
            "sectors": "demo",
            "klines": "demo",
            "intraday": "demo",
            "news": "demo",
            "lhb": "demo",
        },
        "warnings": [],
    }

    return {
        "meta": meta,
        "market": market,
        "ladders": ladders,
        "lhb": lhb,
        "klines": klines,
        "news": news,
    }
