"""Multi-attribute stock profile enrichment and dynamic role tagging engine."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from theme_resolver import DEFAULT_PROFILES_PATH, ThemeResolver, format_board_text

SECTOR_TO_THEME_RULES: Tuple[Tuple[str, Tuple[str, ...]], ...] = (
    (
        "AI算力与芯片链",
        (
            "算力",
            "CPO",
            "光模块",
            "光芯片",
            "光学",
            "半导体",
            "芯片",
            "PCB",
            "服务器",
            "液冷",
            "消费电子",
            "光刻",
            "封装",
        ),
    ),
    (
        "AI应用与鸿蒙信创",
        (
            "鸿蒙",
            "信创",
            "软件",
            "计算机",
            "AI应用",
            "大模型",
            "传媒",
            "游戏",
            "短剧",
            "营销",
            "金融科技",
            "数据库",
        ),
    ),
    (
        "机器人与智驾低空",
        (
            "机器人",
            "减速器",
            "轴承",
            "工业母机",
            "汽车",
            "汽配",
            "智能驾驶",
            "机械",
            "自动化",
            "低空",
            "飞行汽车",
            "eVTOL",
            "商业航天",
            "航天",
            "卫星",
            "雷达",
            "无人机",
        ),
    ),
    (
        "新能源与战略资源",
        (
            "稀土",
            "永磁",
            "锂",
            "固态电池",
            "光伏",
            "储能",
            "风电",
            "新能源",
            "黄金",
            "有色",
            "煤炭",
            "石油",
            "化工",
            "金属",
            "MLCC",
            "被动元件",
            "电网",
        ),
    ),
    (
        "大金融与地产化债",
        ("金融", "券商", "证券", "银行", "保险", "地产", "房地产", "建筑", "基建", "化债", "水泥"),
    ),
    (
        "大消费与医药健康",
        ("消费", "家电", "白酒", "食品", "饮料", "零售", "旅游", "医药", "医疗", "生物", "中药", "农业"),
    ),
)


def map_sector_to_themes(sector: str) -> List[str]:
    """Infer one or more canonical upstream-downstream supply-chain themes from a raw sector string."""
    s = str(sector or "").strip()
    if not s:
        return ["其他独立题材"]
    matched: List[str] = []
    for theme_name, keywords in SECTOR_TO_THEME_RULES:
        if any(kw in s for kw in keywords):
            matched.append(theme_name)
    return matched or ["其他独立题材"]


def _split_sector_concepts(sector: str) -> List[str]:
    raw = str(sector or "").strip()
    if not raw:
        return []
    parts = [p.strip() for p in raw.replace("、", "/").replace(",", "/").split("/") if p.strip()]
    return parts[:3]


def is_one_word_limit_up(stock: Dict[str, Any]) -> bool:
    seal = str(stock.get("first_seal_time") or "")
    return stock.get("open_count") == 0 and len(seal) == 8 and "09:15:00" <= seal <= "09:26:00"


class RoleTagger:
    """Enriches stocks with multi-attribute concepts/themes and dynamic roles."""

    def __init__(
        self,
        profiles_config: Optional[Dict[str, Any]] = None,
        config_path: Optional[Path] = None,
    ):
        self.resolver = ThemeResolver(
            profiles_path=Path(config_path) if config_path else DEFAULT_PROFILES_PATH
        )
        if profiles_config is not None:
            self.config = profiles_config
        else:
            self.config = self.resolver.config
        self.stocks: Dict[str, Dict[str, Any]] = self.config.get("stocks", {})

    def get_profile(self, code: str, sector: str = "") -> Dict[str, Any]:
        """Return multi-attribute concepts, themes, base_roles, and note for a stock."""
        c = str(code).strip().zfill(6)
        prof = self.stocks.get(c)
        if prof:
            return {
                "concepts": list(prof.get("concepts", [])),
                "themes": list(prof.get("themes", [])),
                "base_roles": list(prof.get("base_roles", [])),
                "note": str(prof.get("note", "")),
            }
        inferred_themes = map_sector_to_themes(sector)
        inferred_concepts = _split_sector_concepts(sector) or inferred_themes[:1]
        return {
            "concepts": inferred_concepts,
            "themes": inferred_themes,
            "base_roles": [],
            "note": "",
        }

    def assign_roles(
        self,
        code: str,
        boards: int = 0,
        max_boards: int = 1,
        theme_max_boards: int = 1,
        turnover_yi: float = 0.0,
        first_seal_time: str = "",
        is_earliest_top_in_theme: bool = False,
        is_broken: bool = False,
        sector: str = "",
    ) -> List[str]:
        """Assign 1–2 crisp roles from: 情绪龙头 / 板块龙头 / 行业龙头 / 容量中军 / 跟风."""
        prof = self.get_profile(code, sector=sector)
        base_roles = prof["base_roles"]
        roles: List[str] = []

        if not is_broken:
            if boards >= 3 and max_boards >= 3 and boards == max_boards:
                roles.append("情绪龙头")
            if (
                boards >= 2
                and theme_max_boards >= 2
                and (boards == theme_max_boards or is_earliest_top_in_theme)
                and "情绪龙头" not in roles
            ):
                roles.append("板块龙头")

        if "行业龙头" in base_roles:
            roles.append("行业龙头")

        if turnover_yi >= 25.0 or "容量中军" in base_roles:
            roles.append("容量中军")

        # Keep at most 2 highest-priority badges
        if roles:
            return roles[:2]

        # Follower fallback for lower-board / small-turnover non-leaders
        return ["跟风"]

    def enrich_ladders(
        self,
        ladders_groups: List[Dict[str, Any]],
        radar_688: List[Dict[str, Any]],
        limit_down_list: List[Dict[str, Any]],
        broken_watch: List[Dict[str, Any]],
        ak: Any = None,
        enable_live_lookup: bool = False,
    ) -> None:
        """Mutate ladder groups, 688 radar, limit-down, and broken_watch with L1/L2 themes, board_text, and roles."""
        max_boards = 1
        theme_max: Dict[str, int] = {}
        theme_earliest_seal: Dict[str, Tuple[int, str]] = {}

        for grp in ladders_groups:
            b = int(grp.get("boards", 1))
            max_boards = max(max_boards, b)
            for st in grp.get("stocks", []):
                res = self.resolver.resolve(
                    code=st["code"],
                    name=st.get("name", ""),
                    sector=st.get("sector", ""),
                    zt_reason=st.get("risk_note", ""),
                    ak=ak,
                    enable_live_lookup=enable_live_lookup,
                )
                st["concepts"] = res["concepts"]
                st["themes"] = res["themes"]
                st["l1_theme"] = res["l1_theme"]
                st["l2_theme"] = res["l2_theme"]
                st["chain_position"] = res["chain_position"]
                b_text = st.get("board_text") or format_board_text(b, st.get("days"))
                st["board_text"] = b_text
                st["days_boards"] = b_text
                seal = str(st.get("first_seal_time") or "15:00:00")
                for th in res["themes"]:
                    prev_b = theme_max.get(th, 0)
                    if b > prev_b:
                        theme_max[th] = b
                        theme_earliest_seal[th] = (b, seal)
                    elif b == prev_b:
                        cur_b, cur_seal = theme_earliest_seal.get(th, (b, "15:00:00"))
                        if seal < cur_seal:
                            theme_earliest_seal[th] = (cur_b, seal)

        by_theme: Dict[str, List[Tuple[int, Dict[str, Any]]]] = {}
        for grp in ladders_groups:
            for stock in grp.get("stocks", []):
                for theme in stock.get("themes", []):
                    by_theme.setdefault(theme, []).append((int(grp["boards"]), stock))

        for stock in radar_688:
            resolved = self.resolver.resolve(
                code=stock["code"], name=stock.get("name", ""), sector=stock.get("sector", ""),
            )
            for field in ("concepts", "themes", "l1_theme", "l2_theme", "chain_position"):
                stock[field] = resolved[field]
            board_count = int(stock.get("boards", 1))
            max_boards = max(max_boards, board_count)
            for theme in stock["themes"]:
                by_theme.setdefault(theme, []).append((board_count, stock))
                if board_count > theme_max.get(theme, 0):
                    theme_max[theme] = board_count
                    theme_earliest_seal[theme] = (board_count, stock.get("first_seal_time") or "15:00:00")

        companions = {}
        for theme, entries in by_theme.items():
            if theme in ("其他独立题材", "其他/独立题材"):
                continue
            ranked = sorted(entries, key=lambda entry: (
                -entry[0], entry[1].get("first_seal_time") or "15:00:00",
                -float(entry[1].get("turnover_yi") or 0),
            ))
            leader = ranked[0][1]
            code = str(leader["code"])
            restricted = code.startswith(("300", "301", "688", "689", "8", "4", "92"))
            if not restricted and not is_one_word_limit_up(leader):
                continue
            eligible = [
                (height, stock) for height, stock in ranked[1:]
                if str(stock["code"]).startswith(("60", "00"))
                and stock.get("tradable", True) and not is_one_word_limit_up(stock)
            ]
            if not eligible:
                continue
            _, stock = min(eligible, key=lambda entry: (
                -entry[0], -float(entry[1].get("turnover_yi") or 0),
                entry[1].get("first_seal_time") or "15:00:00",
            ))
            if restricted:
                board = "30cm" if code.startswith(("8", "4", "92")) else "20cm"
                reason = f"总龙在{board}受限，主板承接伴生"
            else:
                reason = "总龙一字买不进，主板换手伴生"
            companions.setdefault(stock["code"], reason)

        for grp in ladders_groups:
            b = int(grp.get("boards", 1))
            for st in grp.get("stocks", []):
                themes = st.get("themes") or ["其他独立题材"]
                th_max = max((theme_max.get(th, b) for th in themes), default=b)
                seal = str(st.get("first_seal_time") or "15:00:00")
                is_earliest = any(
                    theme_earliest_seal.get(th) == (b, seal) for th in themes
                )
                st["roles"] = self.assign_roles(
                    code=st["code"],
                    boards=b,
                    max_boards=max_boards,
                    theme_max_boards=th_max,
                    turnover_yi=float(st.get("turnover_yi", 0.0)),
                    first_seal_time=seal,
                    is_earliest_top_in_theme=is_earliest,
                    is_broken=False,
                    sector=st.get("sector", ""),
                )
                if st["code"] in companions:
                    st["roles"] = ["主板伴生龙"] + [role for role in st["roles"] if role != "跟风"][:1]
                    st["companion_reason"] = companions[st["code"]]

        for st in radar_688:
            boards = int(st.get("boards", 1 if float(st.get("pct_chg", 0)) >= 19.5 else 0))
            anchor = "30cm" if str(st["code"]).startswith(("8", "4", "92")) else "20cm"
            st["board_text"] = f"{anchor}{format_board_text(boards)}" if boards else "趋势"
            st["roles"] = self.assign_roles(
                code=st["code"], boards=boards, max_boards=max_boards,
                theme_max_boards=max((theme_max.get(theme, boards) for theme in st["themes"]), default=boards),
                turnover_yi=float(st.get("turnover_yi", 0.0)), sector=st.get("sector", ""),
            )

        for st in limit_down_list:
            res = self.resolver.resolve(code=st["code"], name=st.get("name", ""), sector=st.get("sector", ""))
            st["concepts"] = res["concepts"]
            st["themes"] = res["themes"]
            st["l1_theme"] = res["l1_theme"]
            st["l2_theme"] = res["l2_theme"]
            st["chain_position"] = res["chain_position"]
            st["roles"] = self.assign_roles(
                code=st["code"],
                boards=0,
                max_boards=max_boards,
                theme_max_boards=1,
                turnover_yi=float(st.get("turnover_yi", 0.0)),
                is_broken=True,
                sector=st.get("sector", ""),
            )

        for st in broken_watch:
            res = self.resolver.resolve(code=st["code"], name=st.get("name", ""), sector=st.get("sector", ""))
            if not st.get("concepts"):
                st["concepts"] = res["concepts"]
            if not st.get("themes"):
                st["themes"] = res["themes"]
            st["l1_theme"] = res["l1_theme"]
            st["l2_theme"] = res["l2_theme"]
            st["chain_position"] = res["chain_position"]
            prev_b = int(st.get("prev_boards", 1))
            st["board_text"] = f"昨{prev_b}板断板"
            if not st.get("roles"):
                st["roles"] = self.assign_roles(
                    code=st["code"],
                    boards=0,
                    max_boards=max_boards,
                    theme_max_boards=1,
                    turnover_yi=float(st.get("turnover_yi", 0.0)),
                    is_broken=True,
                    sector=st.get("sector", ""),
                )

        if enable_live_lookup:
            self.resolver.save_auto_cache()

    def enrich_lhb_items(
        self,
        lhb_items: List[Dict[str, Any]],
        ladder_roles_map: Optional[Dict[str, List[str]]] = None,
    ) -> None:
        """Attach multi-attribute concepts, L1/L2 themes, and roles to every LHB item."""
        for item in lhb_items:
            code = str(item["code"]).strip().zfill(6)
            res = self.resolver.resolve(code=code, name=item.get("name", ""))
            item["concepts"] = res["concepts"]
            item["themes"] = res["themes"]
            item["l1_theme"] = res["l1_theme"]
            item["l2_theme"] = res["l2_theme"]
            item["chain_position"] = res["chain_position"]
            if ladder_roles_map and code in ladder_roles_map:
                item["roles"] = list(ladder_roles_map[code])
            else:
                item["roles"] = self.assign_roles(
                    code=code,
                    boards=1 if float(item.get("pct_chg", 0.0)) >= 9.8 else 0,
                    max_boards=5,
                    theme_max_boards=2,
                    turnover_yi=float(item.get("turnover_yi", 0.0)),
                    is_broken=float(item.get("pct_chg", 0.0)) < 9.5,
                )
