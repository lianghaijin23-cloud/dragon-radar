"""Seat matching and 现代龙头战法 3.0 strategy rules engine."""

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
    return "主板", True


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
        for entry in self.seats:
            keywords = entry.get("keywords") or entry.get("patterns") or []
            for kw in keywords:
                if kw and kw in raw:
                    camp = entry["camp"]
                    color = entry.get("color") or self.camps.get(camp, {}).get("color", "#94a3b8")
                    return {
                        "camp": camp,
                        "sub_camp": entry.get("sub_camp", camp),
                        "alias": entry["alias"],
                        "color": color,
                    }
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
        if pct_chg <= -9.0 and net_buy_wan < 0:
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
            "grade_reasons": grade_reasons,
            "quant_warning": quant_warning,
            "tags": tags,
            "buy_seats": buy_seats,
            "sell_seats": sell_seats,
        }
