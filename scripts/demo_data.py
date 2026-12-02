"""Realistic demo dataset modeled on the 2026-12-01 A-share trading session."""

from __future__ import annotations

from typing import Any, Dict, List

from seat_matcher import (
    SeatMatcher,
    classify_board,
    evaluate_abnormal_risk,
    evaluate_sentiment,
)


def build_demo_dataset(matcher: SeatMatcher) -> Dict[str, Any]:
    """Generate complete demo payloads for meta, market, ladders, and lhb."""
    trade_date = "2026-12-01"
    updated_at = "2026-12-01T15:30:00+08:00"

    # 1. Market data (2026-12-01: 上证 3653.22 -0.58%, 成交 18995.65亿 缩量4241.8亿, 涨停72/跌停18/炸板38)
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
        ],
        "hot_sectors": [
            {
                "name": "CPO/光模块",
                "pct_chg": 3.82,
                "tag": "9涨停 · 领涨 光迅科技",
            },
            {
                "name": "华为算力/信创",
                "pct_chg": 2.94,
                "tag": "11涨停 · 领涨 拓维信息",
            },
            {
                "name": "光学光电子/PCB",
                "pct_chg": 2.41,
                "tag": "7涨停 · 领涨 福晶科技",
            },
            {
                "name": "机器人/汽车零部件",
                "pct_chg": 1.76,
                "tag": "8涨停 · 领涨 光洋股份",
            },
        ],
        "cold_sectors": [
            {
                "name": "小家电/消费",
                "pct_chg": -2.85,
                "tag": "4跌停 · 领跌 九阳股份",
            },
            {
                "name": "稀土永磁",
                "pct_chg": -2.14,
                "tag": "机构派发 · 中国稀土",
            },
            {
                "name": "光伏设备",
                "pct_chg": -1.96,
                "tag": "3跌停 · 领跌 双良节能",
            },
            {
                "name": "白酒/食品饮料",
                "pct_chg": -1.68,
                "tag": "资金流出 · 弱势补跌",
            },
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
            "abnormal_risk": abnormal_risk,
            "risk_note": risk_note,
        }

    ladders_groups = [
        {
            "boards": 5,
            "stocks": [
                make_ladder_stock(
                    "002197",
                    "证通电子",
                    5,
                    10.02,
                    18.45,
                    "算力/金融科技",
                    "09:32:15",
                    1,
                    61.2,
                    "盘后公告澄清无华为昇腾合作，严防次日竞价核按钮",
                )
            ],
        },
        {
            "boards": 4,
            "stocks": [
                make_ladder_stock(
                    "002261",
                    "拓维信息",
                    4,
                    10.01,
                    68.40,
                    "华为算力/鸿蒙",
                    "10:18:42",
                    2,
                    48.5,
                    "容量核心换手板，卖一开源量化止盈，机构+北向承接强劲",
                ),
                make_ladder_stock(
                    "000158",
                    "常山北明",
                    4,
                    10.00,
                    74.12,
                    "华为信创/鸿蒙",
                    "10:42:09",
                    3,
                    56.8,
                    "4板高换手分歧晋级，需观察次日承接力度",
                ),
            ],
        },
        {
            "boards": 3,
            "stocks": [
                make_ladder_stock(
                    "000823",
                    "超声电子",
                    3,
                    10.03,
                    24.36,
                    "PCB/算力硬件",
                    "09:46:30",
                    1,
                    35.4,
                    "机构+北向+成都天府大道共振，筹码健康",
                ),
                make_ladder_stock(
                    "002708",
                    "光洋股份",
                    3,
                    10.05,
                    19.82,
                    "机器人/汽车轴承",
                    "10:05:18",
                    1,
                    34.8,
                    "板块前排换手身位龙",
                ),
                make_ladder_stock(
                    "603005",
                    "晶方科技",
                    3,
                    10.01,
                    31.25,
                    "半导体封装",
                    "13:21:05",
                    2,
                    36.2,
                    "午后回封，封单偏弱需防次日分歧",
                ),
            ],
        },
        {
            "boards": 2,
            "stocks": [
                make_ladder_stock(
                    "002281",
                    "光迅科技",
                    2,
                    10.00,
                    46.82,
                    "CPO/光模块",
                    "10:11:24",
                    0,
                    24.6,
                    "机构净买2.66亿+北向+格局游资共振，S级中军",
                ),
                make_ladder_stock(
                    "002222",
                    "福晶科技",
                    2,
                    10.01,
                    39.54,
                    "光学晶体/CPO",
                    "09:54:12",
                    0,
                    25.1,
                    "机构净买4.83亿主导，趋势主升形态",
                ),
                make_ladder_stock(
                    "300308",
                    "中际旭创",
                    2,
                    20.00,
                    112.40,
                    "CPO/光模块",
                    "13:45:00",
                    1,
                    42.3,
                    "20cm权重中军放量涨停，引领算力硬件回流",
                ),
                make_ladder_stock(
                    "002413",
                    "雷科防务",
                    2,
                    10.04,
                    14.62,
                    "商业航天/雷达",
                    "14:18:33",
                    2,
                    23.5,
                    "尾盘偷袭封板，量化扎堆注意次日兑现",
                ),
            ],
        },
    ]

    for grp in ladders_groups:
        grp["count"] = len(grp["stocks"])

    radar_688 = [
        {
            "code": "688313",
            "name": "仕佳光子",
            "board_type": "科创板",
            "tradable": False,
            "pct_chg": 20.00,
            "turnover_yi": 21.85,
            "sector": "CPO/光芯片",
            "note": "20cm涨停带动主板光迅科技/福晶科技走强（无688权限仅观察）",
        },
        {
            "code": "688256",
            "name": "寒武纪",
            "board_type": "科创板",
            "tradable": False,
            "pct_chg": 12.45,
            "turnover_yi": 84.20,
            "sector": "AI芯片/算力",
            "note": "AI算力方向情绪风向标（无688权限仅观察）",
        },
        {
            "code": "688041",
            "name": "海光信息",
            "board_type": "科创板",
            "tradable": False,
            "pct_chg": 8.62,
            "turnover_yi": 62.10,
            "sector": "国产CPU/信创",
            "note": "映射主板信创与算力中军情绪（无688权限仅观察）",
        },
    ]

    limit_down_list = [
        {
            "code": "002242",
            "name": "九阳股份",
            "board_type": "主板",
            "tradable": True,
            "pct_chg": -10.01,
            "turnover_yi": 14.28,
            "sector": "小家电/消费",
            "reason": "机构净卖1.49亿，国信浙江互联网+拉萨系抄底接盘，C级避坑",
        },
        {
            "code": "300663",
            "name": "科蓝软件",
            "board_type": "创业板",
            "tradable": True,
            "pct_chg": -20.00,
            "turnover_yi": 9.65,
            "sector": "金融科技",
            "reason": "突发行政处罚拟实施ST，一字跌停排雷警示",
        },
        {
            "code": "600481",
            "name": "双良节能",
            "board_type": "主板",
            "tradable": True,
            "pct_chg": -9.98,
            "turnover_yi": 11.42,
            "sector": "光伏设备",
            "reason": "高位补跌放量封死跌停，严禁盲目抄底",
        },
    ]

    ladders = {
        "trade_date": trade_date,
        "max_boards": 5,
        "total_limit_up": breadth["limit_up"],
        "ladders": ladders_groups,
        "radar_688": radar_688,
        "limit_down_list": limit_down_list,
    }

    # 3. LHB data — all items graded dynamically through SeatMatcher
    raw_lhb_cases: List[Dict[str, Any]] = [
        {
            "code": "002222",
            "name": "福晶科技",
            "pct_chg": 10.01,
            "close": 41.88,
            "turnover_yi": 39.54,
            "extra_tags": ["光学晶体", "2连板"],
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
            "code": "002281",
            "name": "光迅科技",
            "pct_chg": 10.00,
            "close": 54.12,
            "turnover_yi": 46.82,
            "extra_tags": ["光模块中军", "2连板"],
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
            "code": "002261",
            "name": "拓维信息",
            "pct_chg": 10.01,
            "close": 28.68,
            "turnover_yi": 68.40,
            "extra_tags": ["华为算力", "4连板"],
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
            "code": "000823",
            "name": "超声电子",
            "pct_chg": 10.03,
            "close": 14.59,
            "turnover_yi": 24.36,
            "extra_tags": ["PCB硬件", "3连板"],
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
            "code": "000158",
            "name": "常山北明",
            "pct_chg": 10.00,
            "close": 26.40,
            "turnover_yi": 74.12,
            "extra_tags": ["华为信创", "4连板"],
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
            "code": "002413",
            "name": "雷科防务",
            "pct_chg": 10.04,
            "close": 7.89,
            "turnover_yi": 14.62,
            "extra_tags": ["商业航天", "尾盘板"],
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
            "code": "000831",
            "name": "中国稀土",
            "pct_chg": 3.42,
            "close": 34.18,
            "turnover_yi": 41.25,
            "extra_tags": ["稀土永磁", "游资机构博弈"],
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
            "code": "002242",
            "name": "九阳股份",
            "pct_chg": -10.01,
            "close": 11.42,
            "turnover_yi": 14.28,
            "extra_tags": ["跌停板", "小家电"],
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
            "code": "688313",
            "name": "仕佳光子",
            "pct_chg": 20.00,
            "close": 24.72,
            "turnover_yi": 21.85,
            "extra_tags": ["光芯片", "20cm首板"],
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

    meta = {
        "updated_at": updated_at,
        "trade_date": trade_date,
        "mode": "demo",
        "source": "demo_2026_12_01",
        "warnings": [],
    }

    return {
        "meta": meta,
        "market": market,
        "ladders": ladders,
        "lhb": lhb,
    }
