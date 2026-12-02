"""News classification utilities for domestic vs international breaking news."""

from __future__ import annotations

from typing import Dict, List, Tuple

INTERNATIONAL_KEYWORDS: Tuple[str, ...] = (
    "美联储",
    "美股",
    "纳斯达克",
    "纳指",
    "道指",
    "标普",
    "英伟达",
    "NVIDIA",
    "欧盟",
    "欧洲央行",
    "欧元区",
    "原油",
    "布伦特",
    "WTI",
    "黄金",
    "COMEX",
    "美元",
    "美债",
    "地缘",
    "关税",
    "特朗普",
    "美国",
    "日本",
    "日央行",
    "日元",
    "韩国",
    "三星",
    "海力士",
    "苹果",
    "微软",
    "谷歌",
    "OpenAI",
    "台积电",
    "ASML",
    "中东",
    "华尔街",
    "海外",
    "IMF",
    "OPEC",
)

HIGH_IMPORTANCE_KEYWORDS: Tuple[str, ...] = (
    "央行",
    "人民银行",
    "国务院",
    "证监会",
    "发改委",
    "工信部",
    "财政部",
    "美联储",
    "重磅",
    "突发",
    "立案",
    "处罚",
    "ST",
    "降息",
    "降准",
    "关税",
    "制裁",
    "英伟达",
    "华为",
    "昇腾",
    "千亿",
    "万亿",
    "紧急",
    "澄清",
    "非农",
    "CPI",
)

BULLISH_KEYWORDS: Tuple[str, ...] = (
    "利好",
    "突破",
    "大涨",
    "创新高",
    "净买",
    "加码",
    "增持",
    "扶持",
    "支持",
    "降息",
    "降准",
    "放量",
    "超预期",
    "大单",
    "订单",
    "量产",
    "回购",
    "翻倍",
    "加速",
    "上调",
    "景气",
    "提振",
    "鸽派",
)

BEARISH_KEYWORDS: Tuple[str, ...] = (
    "利空",
    "大跌",
    "暴跌",
    "立案",
    "处罚",
    "实施ST",
    "戴帽",
    "澄清",
    "无合作",
    "减持",
    "下调",
    "制裁",
    "加征关税",
    "不及预期",
    "亏损",
    "跳水",
    "萎缩",
    "鹰派",
    "风险警示",
    "抛售",
    "跌停",
)

SECTOR_KEYWORD_MAP: Dict[str, Tuple[str, ...]] = {
    "CPO/光模块": ("光模块", "CPO", "光芯片", "800G", "1.6T", "光学"),
    "华为算力": ("华为", "昇腾", "鸿蒙", "算力", "智算", "液冷"),
    "半导体/AI芯片": ("半导体", "芯片", "英伟达", "台积电", "GPU", "存储", "HBM", "ASML", "光刻"),
    "信创/金融科技": ("信创", "国产软件", "金融科技", "鸿蒙"),
    "机器人": ("机器人", "人形机器人", "减速器", "汽车零部件"),
    "商业航天": ("商业航天", "卫星", "火箭", "低空"),
    "稀土永磁": ("稀土", "永磁", "小金属", "钨", "镓"),
    "新能源/光伏": ("光伏", "锂电", "新能源", "储能", "风电"),
    "消费/家电": ("消费", "家电", "白酒", "零售", "小家电"),
    "宏观/汇率": ("美联储", "央行", "降息", "降准", "利率", "美元", "人民币", "非农", "CPI", "关税"),
    "贵金属/原油": ("黄金", "原油", "OPEC", "布伦特", "WTI", "有色"),
}


def classify_news_item(title: str, summary: str = "") -> Dict[str, object]:
    """Classify a news headline + summary into region, importance, sentiment, and sectors."""
    text = f"{title} {summary}"
    text_upper = text.upper()

    is_intl = any(kw.upper() in text_upper for kw in INTERNATIONAL_KEYWORDS)
    region = "international" if is_intl else "domestic"

    is_high = any(kw.upper() in text_upper for kw in HIGH_IMPORTANCE_KEYWORDS)
    importance = "high" if is_high else "normal"

    bull_hits = sum(1 for kw in BULLISH_KEYWORDS if kw in text)
    bear_hits = sum(1 for kw in BEARISH_KEYWORDS if kw in text)
    if bear_hits > bull_hits:
        sentiment = "bearish"
    elif bull_hits > bear_hits:
        sentiment = "bullish"
    else:
        sentiment = "neutral"

    sectors: List[str] = []
    for sector_name, kws in SECTOR_KEYWORD_MAP.items():
        if any(kw.upper() in text_upper for kw in kws):
            sectors.append(sector_name)
    if not sectors:
        sectors = ["海外宏观"] if region == "international" else ["A股综合"]

    return {
        "region": region,
        "importance": importance,
        "sentiment": sentiment,
        "sectors": sectors[:3],
    }
