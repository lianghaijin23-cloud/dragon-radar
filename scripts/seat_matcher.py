"""Seat matching and 现代龙头战法 4.0 strategy rules engine."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_SEATS_PATH = Path(__file__).resolve().parent.parent / "config" / "seats.json"


def classify_board(code: str) -> Tuple[str, bool]:
    """Classify A-share stock/ETF code into (board_type, tradable).

    User only has 沪深主板 (60/00) + ETF (51/58/15) trading permissions;
    科创板 (688/689), 创业板 (300/301), and 北交所 (8/4/92) return tradable=False
    and serve as 20cm/30cm sentiment anchors.
    """
    code_str = str(code).strip().zfill(6)
    if code_str.startswith(("688", "689")):
        return "科创板", False
    if code_str.startswith(("300", "301")):
        return "创业板", False
    if code_str.startswith(("8", "4", "92")):
        return "北交所", False
    if code_str.startswith(("51", "58", "15")):
        return "ETF", True
    return ("主板", True) if code_str.startswith(("60", "00")) else ("其他", False)


def evaluate_abnormal_risk(
    abnormal_10d_pct: float,
    boards: int = 1,
    abnormal_30d_pct: Optional[float] = None,
) -> str:
    """Evaluate 10d 100% / 30d 200% abnormal fluctuation red-line risk."""
    if abnormal_10d_pct >= 85.0 or boards >= 6:
        return "danger"
    if abnormal_30d_pct is not None and abnormal_30d_pct >= 180.0:
        return "danger"
    if abnormal_10d_pct >= 55.0 or boards >= 4:
        return "warning"
    return "safe"


def limit_down_threshold(code: str, name: str = "") -> float:
    """Return the board-aware daily limit-down threshold used for grading."""
    if str(name).lstrip().startswith(("ST", "*ST")):
        return -4.8
    c = str(code).strip().zfill(6)
    if c.startswith(("300", "301", "688", "689")):
        return -19.5
    if c.startswith(("8", "4", "92")):
        return -29.5
    return -9.5


def evaluate_market_state(
    breadth: Dict[str, Any],
    indices: List[Dict[str, Any]],
    pools_available: bool = True,
    promotion_tiers: Optional[Dict[str, Any]] = None,
    prev_zt_perf: Optional[Dict[str, Any]] = None,
    down_breakdown: Optional[Dict[str, int]] = None,
    max_boards: Optional[int] = None,
) -> Dict[str, Any]:
    """Evaluate market breadth, short-term continuation and core-stock stress."""
    index_pct = next((x.get("pct_chg") for x in indices if x.get("code") == "000001"), None)
    index_axis = "未知"
    if index_pct is not None:
        index_axis = "强" if index_pct > 0.3 else "弱" if index_pct < -0.3 else "震荡"
    result = {"index_axis": index_axis, "sentiment_axis": "未知", "quadrant": "未知", "temp_state": "未知"}
    required = ("up", "down", "limit_up", "limit_down", "broken_boards")
    if not pools_available or any(breadth.get(key) is None for key in required):
        return {**result, "risk_gate": {
            "posture": "未知", "headline": "关键情绪池缺失，保留观察", "triggers": ["关键情绪池缺失"],
        }}

    up, down, limit_up, limit_down, broken = (breadth[key] for key in required)
    seal_rate = breadth.get("seal_rate") or 0
    tiers = promotion_tiers or {}
    promotion = tiers.get("overall", {}).get("rate")
    high_tier = tiers.get("3plus", {})
    perf = prev_zt_perf or {}
    cohort_covered = (perf.get("coverage") or 0) >= 0.8
    premium = perf.get("avg_pct_chg") if cohort_covered else None
    core_down = (down_breakdown or {}).get("core_retreat", 0)
    system_ebb = limit_down >= 30 or (limit_down >= 20 and limit_up < 35)
    nuclear_spread = core_down >= 3 or (cohort_covered and perf.get("limit_down_count", 0) >= 3)
    high_collapse = high_tier.get("total", 0) >= 2 and high_tier.get("rate") == 0
    cohort_losses = cohort_covered and perf.get("big_loss_count", 0) >= max(3, perf["sample_count"] * 0.25)
    no_main_wave = max_boards is not None and max_boards < 2 and limit_up < 25
    defenses = [
        ("系统退潮", system_ebb), ("核按钮蔓延", nuclear_spread), ("高标晋级崩塌", high_collapse),
        ("昨涨停集体大面", cohort_losses), ("无主升", no_main_wave),
    ]
    triggers = [label for label, active in defenses if active]
    continuation = (promotion is None or promotion >= 20) and (premium is None or premium > 0)
    strong = up > down and limit_up >= 40 and seal_rate >= 65 and continuation
    weak = system_ebb or nuclear_spread or cohort_losses or limit_down >= 20 or (limit_down >= 10 and down > up)
    sentiment = "弱" if weak else "强" if strong else "分歧"
    quadrants = {
        ("强", "强"): "双强共振", ("强", "弱"): "指数涨情绪弱·权重托举",
        ("弱", "强"): "指数弱情绪强·题材抱团", ("弱", "弱"): "双弱退潮",
    }
    if system_ebb or nuclear_spread or cohort_losses:
        temperature = "降温退潮"
    elif limit_down >= 12 or (broken >= 35 and seal_rate < 65):
        temperature = "过热分歧"
    elif strong and limit_up >= 90 and seal_rate >= 75 and (max_boards is None or max_boards >= 3):
        temperature = "高温加速"
    elif strong and limit_up >= 45:
        temperature = "升温"
    else:
        temperature = "低温试探"
    if triggers:
        posture, headline = "守势", "暂停新增，等待核心止跌、亏钱收敛与板块修复"
    elif temperature == "过热分歧":
        posture, headline = "减仓防分歧", "收缩风险预算，验证开盘承接"
    elif temperature in ("升温", "高温加速") and promotion is not None and premium is not None and max_boards:
        posture, headline = "进攻", "接力与昨板溢价改善，继续验证主线和开盘承接"
    else:
        posture, headline = "试探", "控制风险预算，等待接力和核心承接确认"
    return {
        "index_axis": index_axis, "sentiment_axis": sentiment,
        "quadrant": quadrants.get((index_axis, sentiment), "未知"), "temp_state": temperature,
        "risk_gate": {"posture": posture, "headline": headline, "triggers": triggers},
    }


def cohort_by_code(rows: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    cohort = {}
    for row in rows:
        code = str(row.get("代码", row.get("code", ""))).strip()
        if code.isdigit() and len(code) <= 6:
            cohort[code.zfill(6)] = row
    return cohort


def calculate_promotion_tiers(previous_rows: List[Dict[str, Any]], today_heights: Dict[str, int]) -> Dict[str, Dict[str, Any]]:
    """Count yesterday's board-height cohorts that promoted into today's limit-up pool."""
    groups = {"1to2": [], "2to3": [], "3plus": [], "overall": []}
    for code, row in cohort_by_code(previous_rows).items():
        boards = int(row.get("昨日连板数", row.get("boards", 1)) or 1)
        hit = today_heights.get(code) == boards + 1
        groups["overall"].append(hit)
        groups["1to2" if boards == 1 else "2to3" if boards == 2 else "3plus"].append(hit)
    result = {}
    for key, outcomes in groups.items():
        total = len(outcomes)
        hit = sum(outcomes)
        result[key] = {"hit": hit, "total": total, "rate": round(hit / total * 100, 1) if total else None}
    return result


def calculate_prev_zt_perf(previous_rows: List[Dict[str, Any]], quotes: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """Summarize live quotes for yesterday's limit-up cohort with explicit coverage."""
    cohort = cohort_by_code(previous_rows)
    sample = len(cohort)
    observed = []
    first, multi = [], []
    limit_down_count = big_loss_count = 0
    for code, row in cohort.items():
        q = quotes.get(code)
        if not q or q.get("pct_chg") is None:
            continue
        pct = float(q["pct_chg"])
        name = str(q.get("name") or row.get("名称", ""))
        observed.append(pct)
        boards = int(row.get("昨日连板数", row.get("boards", 1)) or 1)
        (first if boards == 1 else multi).append(pct)
        big_loss_count += pct <= -5
        limit_down_count += pct <= limit_down_threshold(code, name)
    avg = lambda vals: round(sum(vals) / len(vals), 2) if vals else None
    return {"sample_count": sample, "coverage": round(len(observed) / sample, 3) if sample else None,
            "red_rate": round(sum(x > 0 for x in observed) / len(observed), 3) if observed else None,
            "avg_pct_chg": avg(observed), "first_board_avg_pct": avg(first), "multi_board_avg_pct": avg(multi),
            "big_loss_count": big_loss_count, "limit_down_count": limit_down_count}


def classify_limit_down_breakdown(items: List[Dict[str, Any]], previous_codes: set[str]) -> Dict[str, int]:
    counts = {"core_retreat": 0, "st_or_event": 0, "independent": 0}
    for item in items:
        name = str(item.get("name", "")).lstrip()
        if name.startswith(("ST", "*ST")):
            item["down_source"] = "ST/事件"
            counts["st_or_event"] += 1
        elif str(item.get("code", "")).zfill(6) in previous_codes or item.get("high_profile_leader"):
            item["down_source"] = "高标退潮"
            counts["core_retreat"] += 1
        else:
            item["down_source"] = "独立补跌"
            counts["independent"] += 1
    return counts


def calculate_abnormal_moves(closes: List[float], boards: int = 1, board_type: str = "主板") -> Dict[str, Any]:
    """Compute rolling 10/30-session gains from close history with explicit approximation fallback."""
    valid = [float(value) for value in closes if value is not None and float(value) > 0]
    result: Dict[str, Any] = {"abnormal_basis": "kline_real" if len(valid) >= 11 else "board_approx", "abnormal_30d_pct": None, "abnormal_30d_headroom": None}
    if len(valid) >= 11:
        result["abnormal_10d_pct"] = round((valid[-1] / valid[-11] - 1) * 100, 1)
        result["abnormal_10d_headroom"] = round(100 - result["abnormal_10d_pct"], 1)
    else:
        approx = round(min(boards * (20 if board_type in ("创业板", "科创板") else 10.5), 160), 1)
        result["abnormal_10d_pct"] = approx
        result["abnormal_10d_headroom"] = round(100 - approx, 1)
    if len(valid) >= 31:
        result["abnormal_30d_pct"] = round((valid[-1] / valid[-31] - 1) * 100, 1)
        result["abnormal_30d_headroom"] = round(200 - result["abnormal_30d_pct"], 1)
    return result


def evaluate_sentiment(
    breadth: Dict[str, Any],
    turnover_yi: float,
    turnover_delta_yi: float,
    sh_pct_chg: float = 0.0,
) -> Tuple[str, str, str]:
    """Classify market sentiment phase, phase_level, and position advice.

    Returns:
        (phase, phase_level, position_advice)
        phase in: 普涨高潮 / 强分歧 / 冰点强分歧 / 退潮期 / 修复回暖
        phase_level in: hot / warm / neutral / cold / freeze
    """
    up = int(breadth.get("up", 0))
    down = int(breadth.get("down", 0))
    limit_up = int(breadth.get("limit_up", 0))
    limit_down = int(breadth.get("limit_down", 0))
    broken_boards = int(breadth.get("broken_boards", 0))
    seal_rate = float(breadth.get("seal_rate", 0.0))

    if up >= 3500 and limit_up >= 90 and seal_rate >= 75.0 and limit_down <= 10:
        return (
            "普涨高潮",
            "hot",
            "6～8成仓位持有主线核心，谨防次日一致转分歧，高位只卖不追、去弱留强。",
        )

    if limit_down >= 30 or (limit_up <= 35 and seal_rate < 55.0) or (sh_pct_chg <= -2.0 and limit_down >= 20):
        return (
            "退潮期",
            "freeze",
            "空仓或1成试错，严禁抄底中位补跌股与核按钮高危席位独食板，等待冰点信号。",
        )

    if limit_down >= 15 and (seal_rate < 70.0 or turnover_delta_yi <= -2500.0 or down >= 3000):
        return (
            "冰点强分歧",
            "cold",
            "2～4成仓位防守反击，只低吸S级机构/北向/格局游资共振主线核心，严禁追高跟风与缩量一致板。",
        )

    if broken_boards >= 30 or seal_rate < 70.0 or down > up:
        return (
            "强分歧",
            "neutral",
            "3～5成仓位聚焦前排换手承接，剔除量化扎堆与高标异动雷区，分歧水下低吸为主。",
        )

    return (
        "修复回暖",
        "warm",
        "4～6成仓位顺势参与主线弱转强与二波趋势中军，优先选择S级/A级良性换手标的。",
    )


class SeatMatcher:
    """Matches LHB seat names against config/seats.json and grades LHB entries."""

    def __init__(self, seats_config: Optional[Dict[str, Any]] = None, config_path: Optional[Path] = None):
        if seats_config is not None:
            self.config = seats_config
        else:
            path = Path(config_path) if config_path else DEFAULT_SEATS_PATH
            with path.open("r", encoding="utf-8") as f:
                self.config = json.load(f)

        camps_raw = self.config.get("camps", [])
        if isinstance(camps_raw, list):
            self.camps: Dict[str, Dict[str, Any]] = {c["id"]: c for c in camps_raw if "id" in c}
        else:
            self.camps = camps_raw
        self.seats: List[Dict[str, Any]] = self.config.get("seats", [])

    def match_seat(self, seat_name: str) -> Dict[str, str]:
        """Match a raw broker seat name to (camp, alias, color, sub_camp)."""
        raw = str(seat_name or "").strip()
        matches = []
        for entry in self.seats:
            keywords = entry.get("keywords") or entry.get("patterns") or []
            matches.extend((len(kw), entry) for kw in keywords if kw and kw in raw)
        if matches:
            entry = max(matches, key=lambda match: match[0])[1]
            camp = entry["camp"]
            color = entry.get("color") or self.camps.get(camp, {}).get("color", "#94a3b8")
            return {"camp": camp, "sub_camp": entry.get("sub_camp", camp), "alias": entry["alias"], "color": color}
        return {
            "camp": "retail",
            "sub_camp": "other",
            "alias": "普通营业部",
            "color": "#64748b",
        }

    def enrich_seats(self, raw_seats: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Attach camp, alias, color and normalized numeric fields to each seat record."""
        enriched: List[Dict[str, Any]] = []
        for s in raw_seats:
            name = str(s.get("name", "")).strip()
            buy_wan = round(float(s.get("buy_wan", 0.0)), 2)
            sell_wan = round(float(s.get("sell_wan", 0.0)), 2)
            net_wan = round(float(s.get("net_wan", buy_wan - sell_wan)), 2)
            matched = self.match_seat(name)
            enriched.append(
                {
                    "name": name,
                    "buy_wan": buy_wan,
                    "sell_wan": sell_wan,
                    "net_wan": net_wan,
                    "camp": matched["camp"],
                    "sub_camp": matched["sub_camp"],
                    "alias": matched["alias"],
                    "color": matched["color"],
                }
            )
        return enriched

    def grade_lhb_item(
        self,
        code: str,
        name: str,
        pct_chg: float,
        close: float,
        turnover_yi: float,
        raw_buy_seats: List[Dict[str, Any]],
        raw_sell_seats: List[Dict[str, Any]],
        extra_tags: Optional[List[str]] = None,
        net_buy_wan_override: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Enrich seats and compute S/A/C grade, quant_warning, reasons, and tags."""
        board_type, tradable = classify_board(code)
        buy_seats = self.enrich_seats(raw_buy_seats)
        sell_seats = self.enrich_seats(raw_sell_seats)

        total_buy5_wan = sum(s["buy_wan"] for s in buy_seats)
        total_sell5_wan = sum(s["sell_wan"] for s in sell_seats)
        if net_buy_wan_override is not None:
            net_buy_wan = round(float(net_buy_wan_override), 2)
        else:
            net_buy_wan = round(total_buy5_wan - total_sell5_wan, 2)

        turnover_wan = max(float(turnover_yi) * 10000.0, 1.0)
        net_buy_ratio = round((net_buy_wan / turnover_wan) * 100.0, 2)

        # Quant warning: >= 3 quant seats in buy5
        quant_buy_count = sum(1 for s in buy_seats if s["camp"] == "quant")
        quant_sell_count = sum(1 for s in sell_seats if s["camp"] == "quant")
        quant_warning = quant_buy_count >= 3

        # Separate pure 机构专用 vs 北向资金 (both have camp="institution")
        inst_buy_wan = sum(s["buy_wan"] for s in buy_seats if s["alias"] == "机构专用")
        inst_sell_wan = sum(s["sell_wan"] for s in sell_seats if s["alias"] == "机构专用")
        inst_net_wan = round(inst_buy_wan - inst_sell_wan, 2)
        inst_buy_count = sum(1 for s in buy_seats if s["alias"] == "机构专用")
        inst_sell_count = sum(1 for s in sell_seats if s["alias"] == "机构专用")

        north_buy_wan = sum(s["buy_wan"] for s in buy_seats if s["alias"] == "北向资金")
        north_sell_wan = sum(s["sell_wan"] for s in sell_seats if s["alias"] == "北向资金")
        north_net_wan = round(north_buy_wan - north_sell_wan, 2)

        pattern_buy_seats = [s for s in buy_seats if s["camp"] == "pattern"]
        emotion_buy_seats = [s for s in buy_seats if s["camp"] == "emotion"]
        lhasa_buy_count = sum(1 for s in buy_seats if s["alias"] == "拉萨天团")
        internet_buy_count = sum(1 for s in buy_seats if s["alias"] == "国信浙江互联网")

        buy1 = buy_seats[0] if buy_seats else None
        buy1_dominance = (
            (buy1["buy_wan"] / total_buy5_wan) if (buy1 and total_buy5_wan > 0) else 0.0
        )
        buy1_turnover_ratio = (
            (buy1["buy_wan"] / turnover_wan) * 100.0 if buy1 else 0.0
        )

        # Build tags
        tags: List[str] = []
        if not tradable:
            tags.append("科创观察")
        if inst_net_wan >= 5000:
            tags.append("机构大买")
        elif inst_net_wan <= -5000:
            tags.append("机构砸盘")
        if north_net_wan >= 2000:
            tags.append("北向共振")
        elif north_net_wan <= -2000:
            tags.append("北向流出")
        if pattern_buy_seats:
            tags.append("格局游资")
        if emotion_buy_seats:
            tags.append("情绪游资")
        if quant_warning:
            tags.append("量化扎堆")
        elif quant_sell_count >= 1 and net_buy_wan > 0:
            tags.append("量化止盈承接")
        if lhasa_buy_count >= 2:
            tags.append("拉萨接盘")
        if buy1 and buy1["camp"] == "hit_and_run" and buy1_dominance >= 0.45:
            tags.append("一日游独食")
        if extra_tags:
            for t in extra_tags:
                if t not in tags:
                    tags.append(t)

        # Grading logic (四步过滤口诀)
        grade_reasons: List[str] = []
        c_reasons: List[str] = []

        if inst_net_wan <= -5000 or (inst_sell_count >= 2 and inst_net_wan <= -2000):
            c_reasons.append(
                f"机构集体净卖出 {abs(inst_net_wan) / 10000:.2f} 亿元（借拉升/高位大甩卖）"
            )
        if (lhasa_buy_count + internet_buy_count) >= 2 and (
            inst_sell_count >= 1 or pct_chg <= -5.0
        ):
            c_reasons.append("买榜由拉萨散户或互联网抄底通道接管，卖榜为主力机构派发")
        if (
            buy1 is not None
            and buy1["camp"] == "hit_and_run"
            and buy1_dominance >= 0.45
            and inst_net_wan <= 0
            and north_net_wan <= 0
        ):
            c_reasons.append(
                f"短平快/核按钮席位（{buy1['alias']}）一家独大占买五 {buy1_dominance * 100:.0f}%，次日兑现风险极高"
            )
        if pct_chg <= limit_down_threshold(code, name) and net_buy_wan < 0:
            c_reasons.append("跌停板且龙虎榜整体净卖出，承接乏力")

        if c_reasons:
            grade = "C"
            grade_reasons.extend(c_reasons)
        else:
            s_reasons: List[str] = []
            has_inst_support = inst_net_wan >= 5000 or (inst_buy_count >= 2 and inst_net_wan > 0)
            has_north_support = north_net_wan >= 1500
            has_youzi_support = len(pattern_buy_seats) >= 1 or len(emotion_buy_seats) >= 1
            balanced_buying = buy1_dominance < 0.55 and buy1_turnover_ratio <= 25.0

            if (
                not quant_warning
                and net_buy_wan > 0
                and balanced_buying
                and (
                    (has_inst_support and (has_north_support or has_youzi_support))
                    or inst_net_wan >= 15000
                )
            ):
                grade = "S"
                forces: List[str] = []
                if inst_net_wan > 0:
                    forces.append(f"机构净买{inst_net_wan / 10000:.2f}亿")
                if north_net_wan > 0:
                    forces.append(f"北向净买{north_net_wan / 10000:.2f}亿")
                if pattern_buy_seats:
                    aliases = "、".join(dict.fromkeys(s["alias"] for s in pattern_buy_seats))
                    forces.append(f"格局游资({aliases})")
                elif emotion_buy_seats:
                    aliases = "、".join(dict.fromkeys(s["alias"] for s in emotion_buy_seats))
                    forces.append(f"活跃游资({aliases})")
                s_reasons.append("多方合力净买：" + " + ".join(forces))
                s_reasons.append(
                    f"买榜结构均匀（买一占买五{buy1_dominance * 100:.0f}%），净买占成交{net_buy_ratio:.1f}%"
                )
                if quant_sell_count >= 1:
                    s_reasons.append("卖榜主要为获利量化止盈兑现，筹码良性换手")
                grade_reasons.extend(s_reasons)
            else:
                grade = "A"
                if quant_warning:
                    grade_reasons.append(
                        f"买五含 {quant_buy_count} 席量化通道，降级观察：只做分歧水下低吸，绝不追一致加速板"
                    )
                if net_buy_wan > 0:
                    grade_reasons.append(
                        f"主力净买入 {net_buy_wan / 10000:.2f} 亿元（占成交 {net_buy_ratio:.1f}%），次日看竞价承接定去留"
                    )
                else:
                    grade_reasons.append("游资与资金换手博弈，等待盘中分歧转强确认")
                if pattern_buy_seats or emotion_buy_seats:
                    aliases = "、".join(
                        dict.fromkeys(
                            s["alias"] for s in (pattern_buy_seats + emotion_buy_seats)
                        )
                    )
                    grade_reasons.append(f"一线游资现身接力（{aliases}）")

        if quant_warning and grade != "A":
            grade_reasons.append(
                f"量化警告：买五出现 {quant_buy_count} 个量化席位，次日盘中冲高回落概率大"
            )

        expectation = {
            "S": "高溢价预期·防一致过热",
            "A": "换手分歧预期·看开盘承接",
            "C": "防核按钮/派发·降预期",
        }[grade]
        return {
            "code": str(code).strip().zfill(6),
            "name": name,
            "board_type": board_type,
            "tradable": tradable,
            "pct_chg": round(float(pct_chg), 2),
            "close": round(float(close), 2),
            "turnover_yi": round(float(turnover_yi), 2),
            "net_buy_wan": net_buy_wan,
            "net_buy_ratio": net_buy_ratio,
            "grade": grade,
            "expectation_calibration": expectation,
            "stricter_open_gate": bool(quant_warning or grade == "C" or buy1_dominance >= 0.45),
            "grade_reasons": grade_reasons,
            "quant_warning": quant_warning,
            "tags": tags,
            "buy_seats": buy_seats,
            "sell_seats": sell_seats,
        }
