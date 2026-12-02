"""Two-level mainstream theme resolver with profile lookup, live fallback, and auto-caching."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

DEFAULT_PROFILES_PATH = Path(__file__).resolve().parent.parent / "config" / "stock_profiles.json"
DEFAULT_AUTO_CACHE_PATH = Path(__file__).resolve().parent.parent / "config" / "stock_profiles_auto.json"

FALLBACK_L1 = "其他独立题材"
FALLBACK_L2 = "独立催化"
FALLBACK_POS = "应用"


def format_board_text(boards: int, days: Optional[int] = None) -> str:
    """Format human-readable board text like '首板', '3连板', or '5天4板'."""
    b = max(int(boards), 0)
    if b <= 0:
        return "断板"
    if b == 1:
        return "首板"
    if days is not None and int(days) > b:
        return f"{int(days)}天{b}板"
    return f"{b}天{b}板"


class ThemeResolver:
    """Resolves A-share stocks into (l1_theme, l2_theme, chain_position, themes, concepts).

    Resolution order:
      (a) Static profile in config/stock_profiles.json or cached config/stock_profiles_auto.json
      (b) Optional live lookup (akshare stock_individual_info_em / industry)
      (c) Keyword match against theme_taxonomy L2 keywords on sector/concepts/reason/name
      (d) Fallback: 其他独立题材 / 独立催化 (应用)
    """

    def __init__(
        self,
        profiles_path: Path = DEFAULT_PROFILES_PATH,
        auto_cache_path: Path = DEFAULT_AUTO_CACHE_PATH,
    ):
        self.profiles_path = Path(profiles_path)
        self.auto_cache_path = Path(auto_cache_path)

        with self.profiles_path.open("r", encoding="utf-8") as f:
            self.config: Dict[str, Any] = json.load(f)

        self.taxonomy: List[Dict[str, Any]] = self.config.get("theme_taxonomy", [])
        self.stocks: Dict[str, Dict[str, Any]] = self.config.get("stocks", {})
        self.auto_cache: Dict[str, Dict[str, Any]] = {}
        if self.auto_cache_path.exists():
            try:
                self.auto_cache = json.loads(self.auto_cache_path.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                self.auto_cache = {}
        self._dirty = False

        # Build fast L2 -> (l1_name, chain_position) lookup
        self._l2_index: Dict[str, Tuple[str, str]] = {}
        for l1 in self.taxonomy:
            l1_name = l1["name"]
            for sub in l1.get("sub_themes", []):
                self._l2_index[sub["name"]] = (l1_name, sub.get("chain_position", "中游"))

    def _match_taxonomy_keywords(self, text: str) -> List[Tuple[str, str, str]]:
        """Return list of (l1_name, l2_name, chain_position) matching keywords in text."""
        hits: List[Tuple[str, str, str]] = []
        seen_l1 = set()
        upper = text.upper()
        for l1 in self.taxonomy:
            l1_name = l1["name"]
            for sub in l1.get("sub_themes", []):
                kws = sub.get("keywords", [])
                if any(kw.upper() in upper for kw in kws if kw):
                    if l1_name not in seen_l1:
                        hits.append((l1_name, sub["name"], sub.get("chain_position", "中游")))
                        seen_l1.add(l1_name)
                    break
        return hits

    def _live_industry_lookup(self, code: str, ak: Any) -> str:
        """Best-effort live industry lookup via akshare when stock is unknown."""
        if ak is None:
            return ""
        try:
            df = ak.stock_individual_info_em(symbol=code)
            if df is not None and not df.empty:
                row = df[df["item"] == "行业"]
                if not row.empty:
                    return str(row.iloc[0]["value"] or "").strip()
        except Exception:  # noqa: BLE001
            pass
        return ""

    def resolve(
        self,
        code: str,
        name: str = "",
        sector: str = "",
        zt_reason: str = "",
        ak: Any = None,
        enable_live_lookup: bool = False,
    ) -> Dict[str, Any]:
        """Resolve a stock to its full two-level theme & multi-attribute metadata."""
        c = str(code).strip().zfill(6)

        # (a) Profile hit (static or auto-cache)
        prof = self.stocks.get(c) or self.auto_cache.get(c)
        if prof:
            l1_list = list(prof.get("theme_l1") or prof.get("themes") or [FALLBACK_L1])
            l2_list = list(prof.get("theme_l2") or [])
            l1_primary = l1_list[0] if l1_list else FALLBACK_L1
            if l2_list:
                l2_primary = l2_list[0]
                _, pos = self._l2_index.get(l2_primary, (l1_primary, FALLBACK_POS))
            else:
                l2_primary, pos = self._first_l2_for_l1(l1_primary)
            return {
                "l1_theme": l1_primary,
                "l2_theme": l2_primary,
                "chain_position": pos,
                "theme_l1": l1_list,
                "theme_l2": l2_list or [l2_primary],
                "themes": l1_list,
                "concepts": list(prof.get("concepts") or [l2_primary]),
                "base_roles": list(prof.get("base_roles") or []),
            }

        # (b) Optional live Eastmoney/akshare industry lookup
        live_ind = self._live_industry_lookup(c, ak) if enable_live_lookup else ""

        # (c) Keyword match against theme_taxonomy
        combined = " ".join(x for x in (sector, zt_reason, live_ind, name) if x)
        hits = self._match_taxonomy_keywords(combined)

        if hits:
            l1_list = [h[0] for h in hits]
            l2_list = [h[1] for h in hits]
            l1_primary, l2_primary, pos = hits[0]
        else:
            # (d) Fallback
            l1_primary, l2_primary, pos = FALLBACK_L1, FALLBACK_L2, FALLBACK_POS
            l1_list, l2_list = [FALLBACK_L1], [FALLBACK_L2]

        raw_concepts = [
            p.strip()
            for p in (sector or live_ind or "").replace("、", "/").replace(",", "/").split("/")
            if p.strip()
        ]
        concepts = raw_concepts[:3] or [l2_primary]

        resolved_entry = {
            "name": name,
            "concepts": concepts,
            "themes": l1_list,
            "theme_l1": l1_list,
            "theme_l2": l2_list,
            "base_roles": [],
            "source": "auto_resolver",
        }
        self.auto_cache[c] = resolved_entry
        self._dirty = True

        return {
            "l1_theme": l1_primary,
            "l2_theme": l2_primary,
            "chain_position": pos,
            "theme_l1": l1_list,
            "theme_l2": l2_list,
            "themes": l1_list,
            "concepts": concepts,
            "base_roles": [],
        }

    def _first_l2_for_l1(self, l1_name: str) -> Tuple[str, str]:
        for l1 in self.taxonomy:
            if l1["name"] == l1_name and l1.get("sub_themes"):
                sub = l1["sub_themes"][0]
                return sub["name"], sub.get("chain_position", "中游")
        return FALLBACK_L2, FALLBACK_POS

    def save_auto_cache(self) -> None:
        """Persist newly resolved unknown stocks to config/stock_profiles_auto.json."""
        if not self._dirty:
            return
        self.auto_cache_path.parent.mkdir(parents=True, exist_ok=True)
        self.auto_cache_path.write_text(
            json.dumps(self.auto_cache, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        self._dirty = False
