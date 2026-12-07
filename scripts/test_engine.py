"""Unit tests for Dragon Radar data & strategy engine."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from unittest import mock

from data_sources import (
    fetch_index_hist_akshare,
    fetch_index_spot_akshare,
    parse_cls_telegraph,
    parse_em_breadth,
    parse_em_sectors,
    parse_lhb_datacenter_rows,
    parse_sina_kline,
    parse_sina_quotes,
    parse_sina_sectors,
    parse_sina_zhibo,
    parse_tencent_kline,
    parse_tencent_minute,
    parse_tencent_quotes,
    to_full_symbol,
    quote_anomalies,
)
from fetch_and_analyze import collect_target_symbols, enrich_abnormal_moves, fetch_live_market, run_pipeline
from news_classifier import classify_news_item
from role_tagger import DEFAULT_PROFILES_PATH, RoleTagger
from seat_matcher import (
    DEFAULT_SEATS_PATH,
    SeatMatcher,
    classify_board,
    evaluate_abnormal_risk,
    evaluate_sentiment,
    evaluate_market_state,
    calculate_promotion_tiers,
    calculate_prev_zt_perf,
    classify_limit_down_breakdown,
    calculate_abnormal_moves,
    limit_down_threshold,
)


class TestSeatMatcher(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.matcher = SeatMatcher(config_path=DEFAULT_SEATS_PATH)

    def test_longest_keyword_match_and_sub_camp_preserved(self) -> None:
        matcher = SeatMatcher(seats_config={"camps": [], "seats": [
            {"keywords": ["国泰海通"], "camp": "generic", "sub_camp": "generic", "alias": "短匹配"},
            {"keywords": ["国泰海通证券股份有限公司上海江苏路"], "camp": "specific", "sub_camp": "jingling", "alias": "长匹配"},
        ]})
        self.assertEqual(matcher.match_seat("国泰海通证券股份有限公司上海江苏路营业部")["alias"], "长匹配")
        self.assertEqual(matcher.enrich_seats([{"name": "国泰海通证券股份有限公司上海江苏路", "buy_wan": 1}])[0]["sub_camp"], "jingling")

    def test_board_aware_limit_down_grade_threshold(self) -> None:
        self.assertEqual(limit_down_threshold("300001"), -19.5)
        self.assertEqual(limit_down_threshold("600001", "*ST测试"), -4.8)
        regular = self.matcher.grade_lhb_item("600001", "普通股", -9.3, 10, 1, [], [], net_buy_wan_override=-1)
        growth_limit = self.matcher.grade_lhb_item("300001", "创业板股", -19.6, 10, 1, [], [], net_buy_wan_override=-1)
        self.assertEqual(regular["grade"], "A")
        self.assertEqual(growth_limit["grade"], "C")
        self.assertEqual(growth_limit["expectation_calibration"], "防核按钮/派发·降预期")
        self.assertTrue(growth_limit["stricter_open_gate"])

    def test_gtht_renaming_and_classic_seats(self) -> None:
        self.assertEqual(
            self.matcher.match_seat("国泰海通证券股份有限公司上海江苏路证券营业部")["alias"],
            "章盟主",
        )
        self.assertEqual(
            self.matcher.match_seat("国泰海通证券股份有限公司南京太平南路证券营业部")["alias"],
            "作手新一",
        )
        self.assertEqual(
            self.matcher.match_seat("国泰海通证券股份有限公司宜昌珍珠路证券营业部")["alias"],
            "消闲派",
        )
        self.assertEqual(
            self.matcher.match_seat("国泰海通证券股份有限公司总部")["alias"],
            "国泰海通总部",
        )
        self.assertEqual(
            self.matcher.match_seat("国泰君安证券股份有限公司上海江苏路证券营业部")["alias"],
            "章盟主",
        )

    def test_chaogu_yangjia_takes_precedence_over_huaxin_quant(self) -> None:
        yangjia = self.matcher.match_seat("华鑫证券有限责任公司上海宛平南路证券营业部")
        self.assertEqual(yangjia["alias"], "炒股养家")
        self.assertEqual(yangjia["camp"], "emotion")

        huaxin = self.matcher.match_seat("华鑫证券有限责任公司上海分公司")
        self.assertEqual(huaxin["alias"], "华鑫量化")
        self.assertEqual(huaxin["camp"], "quant")

    def test_institution_northbound_lhasa_internet_matching(self) -> None:
        self.assertEqual(self.matcher.match_seat("机构专用")["camp"], "institution")
        self.assertEqual(self.matcher.match_seat("深股通专用")["camp"], "institution")
        self.assertEqual(self.matcher.match_seat("深股通专用")["alias"], "北向资金")
        self.assertEqual(self.matcher.match_seat("沪股通专用")["alias"], "北向资金")
        self.assertEqual(
            self.matcher.match_seat("东方财富证券股份有限公司拉萨团结路第二证券营业部")["camp"],
            "retail",
        )
        self.assertEqual(
            self.matcher.match_seat("国信证券股份有限公司浙江互联网分公司")["camp"],
            "retail",
        )

    def test_688_tradable_false(self) -> None:
        self.assertEqual(classify_board("688256"), ("科创板", False))
        self.assertEqual(classify_board("688313"), ("科创板", False))
        self.assertEqual(classify_board("300308"), ("创业板", False))
        self.assertEqual(classify_board("301007"), ("创业板", False))
        self.assertEqual(classify_board("835185"), ("北交所", False))
        self.assertEqual(classify_board("920001"), ("北交所", False))
        self.assertEqual(classify_board("002261"), ("主板", True))
        self.assertEqual(classify_board("600111"), ("主板", True))
        self.assertEqual(classify_board("588000"), ("ETF", True))
        self.assertEqual(classify_board("510300"), ("ETF", True))
        self.assertEqual(classify_board("159915"), ("ETF", True))

    def test_s_grade_institution_north_youzi_resonance(self) -> None:
        item = self.matcher.grade_lhb_item(
            code="002281",
            name="光迅科技",
            pct_chg=10.0,
            close=54.12,
            turnover_yi=46.82,
            raw_buy_seats=[
                {"name": "机构专用", "buy_wan": 16800, "sell_wan": 1000},
                {"name": "机构专用", "buy_wan": 12400, "sell_wan": 500},
                {"name": "深股通专用", "buy_wan": 11200, "sell_wan": 4800},
                {"name": "国泰海通证券股份有限公司南京太平南路证券营业部", "buy_wan": 9300, "sell_wan": 0},
                {"name": "招商证券股份有限公司福州六一中路证券营业部", "buy_wan": 8100, "sell_wan": 0},
            ],
            raw_sell_seats=[
                {"name": "开源证券股份有限公司西安西大街证券营业部", "buy_wan": 500, "sell_wan": 7400},
                {"name": "深股通专用", "buy_wan": 0, "sell_wan": 4800},
                {"name": "机构专用", "buy_wan": 0, "sell_wan": 2600},
                {"name": "华泰证券股份有限公司总部", "buy_wan": 0, "sell_wan": 4100},
                {"name": "国盛证券有限责任公司宁波桑田路证券营业部", "buy_wan": 0, "sell_wan": 3200},
            ],
        )
        self.assertEqual(item["grade"], "S")
        self.assertFalse(item["quant_warning"])
        self.assertTrue(item["tradable"])

    def test_c_grade_institution_dump_and_lhasa_buy(self) -> None:
        item = self.matcher.grade_lhb_item(
            code="002242",
            name="九阳股份",
            pct_chg=-10.01,
            close=11.42,
            turnover_yi=14.28,
            raw_buy_seats=[
                {"name": "国信证券股份有限公司浙江互联网分公司", "buy_wan": 2840, "sell_wan": 410},
                {"name": "东方财富证券股份有限公司拉萨团结路第二证券营业部", "buy_wan": 2310, "sell_wan": 680},
                {"name": "东方财富证券股份有限公司拉萨东环路第一证券营业部", "buy_wan": 1950, "sell_wan": 520},
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 1420, "sell_wan": 890},
                {"name": "平安证券股份有限公司深圳分公司", "buy_wan": 1180, "sell_wan": 210},
            ],
            raw_sell_seats=[
                {"name": "机构专用", "buy_wan": 0, "sell_wan": 6820},
                {"name": "机构专用", "buy_wan": 0, "sell_wan": 4950},
                {"name": "机构专用", "buy_wan": 0, "sell_wan": 3130},
                {"name": "深股通专用", "buy_wan": 420, "sell_wan": 2640},
                {"name": "国泰海通证券股份有限公司总部", "buy_wan": 310, "sell_wan": 1820},
            ],
        )
        self.assertEqual(item["grade"], "C")
        self.assertIn("机构砸盘", item["tags"])
        self.assertIn("拉萨接盘", item["tags"])

    def test_c_grade_fast_youzi_solo_dominance(self) -> None:
        item = self.matcher.grade_lhb_item(
            code="000999",
            name="测试一日游",
            pct_chg=10.0,
            close=12.0,
            turnover_yi=8.0,
            raw_buy_seats=[
                {"name": "光大证券股份有限公司佛山绿景路证券营业部", "buy_wan": 9000, "sell_wan": 0},
                {"name": "招商证券股份有限公司深圳营业部", "buy_wan": 1800, "sell_wan": 0},
                {"name": "广发证券股份有限公司广州营业部", "buy_wan": 1500, "sell_wan": 0},
                {"name": "平安证券股份有限公司北京营业部", "buy_wan": 1200, "sell_wan": 0},
                {"name": "中信建投证券股份有限公司上海营业部", "buy_wan": 1000, "sell_wan": 0},
            ],
            raw_sell_seats=[
                {"name": "东方财富证券股份有限公司拉萨东环路营业部", "buy_wan": 0, "sell_wan": 2000},
            ],
        )
        self.assertEqual(item["grade"], "C")
        self.assertIn("一日游独食", item["tags"])

    def test_quant_warning_when_3_or_more_quant_in_buy5(self) -> None:
        item = self.matcher.grade_lhb_item(
            code="002413",
            name="雷科防务",
            pct_chg=10.04,
            close=7.89,
            turnover_yi=14.62,
            raw_buy_seats=[
                {"name": "华鑫证券有限责任公司上海分公司", "buy_wan": 4280, "sell_wan": 620},
                {"name": "开源证券股份有限公司西安西大街证券营业部", "buy_wan": 3650, "sell_wan": 480},
                {"name": "中国国际金融股份有限公司上海分公司", "buy_wan": 3120, "sell_wan": 540},
                {"name": "华泰证券股份有限公司总部", "buy_wan": 2840, "sell_wan": 310},
                {"name": "国泰海通证券股份有限公司宜昌珍珠路证券营业部", "buy_wan": 2410, "sell_wan": 0},
            ],
            raw_sell_seats=[
                {"name": "招商证券股份有限公司深圳深南东路证券营业部", "buy_wan": 180, "sell_wan": 2140},
            ],
        )
        self.assertTrue(item["quant_warning"])
        self.assertEqual(item["grade"], "A")
        self.assertIn("量化扎堆", item["tags"])

    def test_abnormal_risk_and_sentiment(self) -> None:
        self.assertEqual(evaluate_abnormal_risk(25.0, 2), "safe")
        self.assertEqual(evaluate_abnormal_risk(61.2, 5), "warning")
        self.assertEqual(evaluate_abnormal_risk(92.0, 6), "danger")

        phase, level, _ = evaluate_sentiment(
            breadth={
                "up": 1842,
                "down": 3295,
                "limit_up": 72,
                "limit_down": 18,
                "broken_boards": 38,
                "seal_rate": 65.5,
            },
            turnover_yi=18995.65,
            turnover_delta_yi=-4241.8,
            sh_pct_chg=-0.58,
        )
        self.assertEqual(phase, "冰点强分歧")
        self.assertEqual(level, "cold")


class TestNewsClassifier(unittest.TestCase):
    def test_international_bullish_high(self) -> None:
        res = classify_news_item(
            "英伟达新一代AI机柜光模块需求超预期，纳斯达克科技股大涨",
            "北美云厂商上调1.6T光模块订单指引",
        )
        self.assertEqual(res["region"], "international")
        self.assertEqual(res["importance"], "high")
        self.assertEqual(res["sentiment"], "bullish")
        self.assertIn("CPO/光模块", res["sectors"])

    def test_domestic_bearish_high(self) -> None:
        res = classify_news_item(
            "科蓝软件突发行政处罚告知书将被实施ST",
            "股票存在风险警示与跌停压力",
        )
        self.assertEqual(res["region"], "domestic")
        self.assertEqual(res["importance"], "high")
        self.assertEqual(res["sentiment"], "bearish")

    def test_international_tariff_bearish(self) -> None:
        res = classify_news_item(
            "美国拟对东南亚光伏组件加征关税，板块承压大跌",
            "海外贸易摩擦升温",
        )
        self.assertEqual(res["region"], "international")
        self.assertEqual(res["importance"], "high")
        self.assertEqual(res["sentiment"], "bearish")
        self.assertIn("新能源/光伏", res["sectors"])


class TestMultiSourceParsers(unittest.TestCase):
    def test_symbol_prefix(self) -> None:
        self.assertEqual(to_full_symbol("000001", is_index=True), "sh000001")
        self.assertEqual(to_full_symbol("899050", is_index=True), "bj899050")
        self.assertEqual(to_full_symbol("588000"), "sh588000")
        self.assertEqual(to_full_symbol("002261"), "sz002261")
        self.assertEqual(to_full_symbol("688256"), "sh688256")

    def test_parse_tencent_quotes(self) -> None:
        fields = ["0"] * 40
        fields[1] = "上证指数"
        fields[2] = "000001"
        fields[3] = "3653.22"
        fields[4] = "3674.53"
        fields[31] = "-21.31"
        fields[32] = "-0.58"
        fields[37] = "76842000"  # 万元 -> 7684.20亿
        raw = f'v_sh000001="{"~".join(fields)}";\n'
        parsed = parse_tencent_quotes(raw)
        self.assertIn("000001", parsed)
        self.assertAlmostEqual(parsed["000001"]["close"], 3653.22)
        self.assertAlmostEqual(parsed["000001"]["pct_chg"], -0.58)
        self.assertAlmostEqual(parsed["000001"]["turnover_yi"], 7684.20)

    def test_parse_sina_quotes(self) -> None:
        raw = 'var hq_str_sh000001="上证指数,3660.00,3674.53,3653.22,3670.00,3640.00,0,0,500000000,768420000000,0";\n'
        parsed = parse_sina_quotes(raw)
        self.assertIn("000001", parsed)
        self.assertAlmostEqual(parsed["000001"]["close"], 3653.22)
        self.assertAlmostEqual(parsed["000001"]["pct_chg"], -0.58)
        self.assertAlmostEqual(parsed["000001"]["turnover_yi"], 7684.20)

    def test_parse_tencent_and_sina_kline(self) -> None:
        tq_payload = {
            "data": {
                "sz002261": {
                    "qfqday": [
                        ["2026-11-28", "25.00", "26.07", "26.07", "24.80", "980000"],
                        ["2026-12-01", "26.50", "28.68", "28.68", "26.10", "1450000"],
                    ]
                }
            }
        }
        bars = parse_tencent_kline(tq_payload, "sz002261")
        self.assertEqual(len(bars), 2)
        self.assertEqual(bars[-1]["date"], "2026-12-01")
        self.assertAlmostEqual(bars[-1]["close"], 28.68)
        self.assertAlmostEqual(bars[-1]["pct_chg"], 10.01)

        sina_payload = [
            {"day": "2026-11-28", "open": "25.00", "high": "26.07", "low": "24.80", "close": "26.07", "volume": "980000"},
            {"day": "2026-12-01", "open": "26.50", "high": "28.68", "low": "26.10", "close": "28.68", "volume": "1450000"},
        ]
        sbars = parse_sina_kline(sina_payload)
        self.assertEqual(len(sbars), 2)
        self.assertAlmostEqual(sbars[-1]["pct_chg"], 10.01)

    def test_parse_tencent_minute(self) -> None:
        payload = {
            "data": {
                "sz002261": {
                    "qt": {"sz002261": ["51", "拓维信息", "002261", "28.68", "26.07"]},
                    "data": {
                        "data": [
                            "0930 26.50 10000 26500000",
                            "0931 27.10 25000 67150000",
                        ]
                    },
                }
            }
        }
        pre_close, pts = parse_tencent_minute(payload, "sz002261")
        self.assertAlmostEqual(pre_close, 26.07)
        self.assertEqual(len(pts), 2)
        self.assertEqual(pts[0]["time"], "09:30")
        self.assertEqual(pts[0]["volume"], 10000)
        self.assertEqual(pts[1]["volume"], 15000)
        self.assertAlmostEqual(pts[1]["avg"], 26.86)

    def test_parse_cls_and_sina_news(self) -> None:
        cls_payload = {
            "data": {
                "roll_data": [
                    {
                        "title": "工信部推进算力基建",
                        "content": "加速1.6T光模块部署",
                        "ctime": 1796119200,
                    }
                ]
            }
        }
        cls_items = parse_cls_telegraph(cls_payload)
        self.assertEqual(len(cls_items), 1)
        self.assertEqual(cls_items[0]["source"], "财联社")
        self.assertIn("工信部", cls_items[0]["title"])

        sina_payload = {
            "result": {
                "data": {
                    "feed": {
                        "list": [
                            {
                                "rich_text": "【美联储官员发声】维持谨慎降息路径",
                                "create_time": "2026-12-01 16:55:00",
                            }
                        ]
                    }
                }
            }
        }
        sina_items = parse_sina_zhibo(sina_payload)
        self.assertEqual(len(sina_items), 1)
        self.assertEqual(sina_items[0]["title"], "美联储官员发声")
        self.assertEqual(sina_items[0]["source"], "新浪财经")

    def test_fetch_index_spot_akshare_renaming(self) -> None:
        class AkNew:
            def index_zh_spot_em(self):
                return "new_em"

        class AkOld:
            def stock_zh_index_spot_em(self):
                return "old_em"

        self.assertEqual(fetch_index_spot_akshare(AkNew()), "new_em")
        self.assertEqual(fetch_index_spot_akshare(AkOld()), "old_em")
        self.assertIsNone(fetch_index_spot_akshare(None))

    def test_tencent_first_market_turnover_without_akshare(self) -> None:
        mock_quotes = {
            "000001": {"code": "000001", "name": "上证指数", "close": 3653.22, "pre_close": 3674.53, "chg": -21.31, "pct_chg": -0.58, "turnover_yi": 7684.20},
            "399001": {"code": "399001", "name": "深证成指", "close": 11842.65, "pre_close": 11942.97, "chg": -100.32, "pct_chg": -0.84, "turnover_yi": 11311.45},
            "399006": {"code": "399006", "name": "创业板指", "close": 2546.18, "pre_close": 2575.02, "chg": -28.84, "pct_chg": -1.12, "turnover_yi": 5218.90},
            "000688": {"code": "000688", "name": "科创50", "close": 1088.45, "pre_close": 1083.47, "chg": 4.98, "pct_chg": 0.46, "turnover_yi": 1492.30},
            "899050": {"code": "899050", "name": "北证50", "close": 1312.74, "pre_close": 1334.76, "chg": -22.02, "pct_chg": -1.65, "turnover_yi": 286.50},
            "588000": {"code": "588000", "name": "科创50ETF", "close": 1.124, "pre_close": 1.118, "chg": 0.006, "pct_chg": 0.54, "turnover_yi": 58.62},
            "510300": {"code": "510300", "name": "沪深300ETF", "close": 4.182, "pre_close": 4.200, "chg": -0.018, "pct_chg": -0.43, "turnover_yi": 64.15},
        }
        warnings = []
        mock_hot = [{"name": "电子器件", "pct_chg": 3.82, "tag": "领涨·光迅科技"}]
        mock_cold = [{"name": "家用电器", "pct_chg": -2.85, "tag": "领跌"}]
        with mock.patch("fetch_and_analyze.fetch_quotes_fallback", return_value=(mock_quotes, "tencent")), \
             mock.patch("fetch_and_analyze.fetch_sectors_em", return_value=([], [], {"hot": [], "cold": []}, "none")), \
             mock.patch("fetch_and_analyze.fetch_sectors_sina", return_value=(mock_hot, mock_cold, "sina")):
            market, src, sec_src = fetch_live_market(None, "20261201", "2026-12-01", warnings)
        self.assertEqual(src, "tencent")
        self.assertEqual(sec_src, "sina")
        self.assertIsNotNone(market)
        self.assertEqual(len(market["indices"]), 5)
        self.assertEqual(len(market["etf_radar"]), 2)
        self.assertEqual(market["hot_sectors"][0]["name"], "电子器件")
        self.assertEqual(market["cold_sectors"][0]["name"], "家用电器")
        self.assertAlmostEqual(market["turnover"]["total_yi"], 18995.65)

    def test_parse_sina_sectors(self) -> None:
        raw = (
            'var S_Finance_bankuai_sinaindustry = {'
            '"new_dzqj":"new_dzqj,电子器件,120,25.4,0.95,3.82,100000,500000000,sz002281,10.00,54.12,4.92,光迅科技",'
            '"new_jsj":"new_jsj,计算机,180,20.1,0.58,2.94,90000,420000000,sz002261,10.01,28.68,2.61,拓维信息",'
            '"new_jydq":"new_jydq,家用电器,60,18.2,-0.52,-2.85,50000,210000000,sz002242,-10.01,11.42,-1.27,九阳股份",'
            '"new_gf":"new_gf,光伏设备,45,14.5,-0.28,-1.96,40000,180000000,sh600481,-9.98,6.22,-0.69,双良节能"'
            '};'
        )
        hot, cold = parse_sina_sectors(raw, top_n=2)
        self.assertEqual(len(hot), 2)
        self.assertEqual(len(cold), 2)
        self.assertEqual(hot[0]["name"], "电子器件")
        self.assertAlmostEqual(hot[0]["pct_chg"], 3.82)
        self.assertEqual(hot[0]["tag"], "领涨·光迅科技")
        self.assertEqual(cold[0]["name"], "家用电器")
        self.assertAlmostEqual(cold[0]["pct_chg"], -2.85)
        self.assertEqual(cold[0]["tag"], "领跌")

    def test_fetch_index_hist_akshare_renaming_and_em_breadth(self) -> None:
        class AkNew:
            def index_zh_hist_em(self, **kwargs):
                return f"new_hist:{kwargs['symbol']}"

        class AkOld:
            def index_zh_a_hist(self, **kwargs):
                return f"old_hist:{kwargs['symbol']}"

        self.assertEqual(fetch_index_hist_akshare(AkNew(), "000001", "20261101", "20261201"), "new_hist:000001")
        self.assertEqual(fetch_index_hist_akshare(AkOld(), "399001", "20261101", "20261201"), "old_hist:399001")
        self.assertIsNone(fetch_index_hist_akshare(None, "000001", "20261101", "20261201"))

        up, down, flat = parse_em_breadth(
            {
                "data": {
                    "diff": [
                        {"f12": "000001", "f104": 910, "f105": 1240, "f106": 95},
                        {"f12": "399001", "f104": 932, "f105": 2055, "f106": 123},
                    ]
                }
            }
        )
        self.assertEqual((up, down, flat), (1842, 3295, 218))

    def test_prev_yi_fallback_from_cached_market(self) -> None:
        mock_quotes = {
            "000001": {"code": "000001", "name": "上证指数", "close": 3680.0, "pre_close": 3653.22, "chg": 26.78, "pct_chg": 0.73, "turnover_yi": 8500.0},
            "399001": {"code": "399001", "name": "深证成指", "close": 11950.0, "pre_close": 11842.65, "chg": 107.35, "pct_chg": 0.91, "turnover_yi": 12500.0},
        }
        prev_market = {"trade_date": "2026-12-01", "turnover": {"total_yi": 18995.65}}
        with mock.patch("fetch_and_analyze.fetch_quotes_fallback", return_value=(mock_quotes, "tencent")), \
             mock.patch("fetch_and_analyze.fetch_em_breadth", return_value=(3200, 1800, 120, "em_light")), \
             mock.patch("fetch_and_analyze.fetch_sectors_em", return_value=([], [], {"hot": [], "cold": []}, "none")), \
             mock.patch("fetch_and_analyze.fetch_sectors_sina", return_value=([], [], "none")):
            market, _, _ = fetch_live_market(None, "20261202", "2026-12-02", [], prev_market=prev_market)
        self.assertAlmostEqual(market["turnover"]["total_yi"], 21000.0)
        self.assertAlmostEqual(market["turnover"]["prev_yi"], 18995.65)
        self.assertAlmostEqual(market["turnover"]["delta_yi"], 2004.35)
        self.assertEqual(market["breadth"]["up"], 3200)

    def test_parse_em_sectors_and_concept_noise_filter(self) -> None:
        ind_payload = {
            "data": {
                "diff": [
                    {"f12": "BK0448", "f14": "通信设备", "f3": 4.12, "f128": "光迅科技", "f140": "002281"},
                    {"f12": "BK1036", "f14": "半导体", "f3": 3.25, "f128": "北方华创", "f140": "002371"},
                ]
            }
        }
        hot_ind = parse_em_sectors(ind_payload, board_kind="industry", top_n=5, is_cold=False)
        self.assertEqual(len(hot_ind), 2)
        self.assertEqual(hot_ind[0]["code"], "BK0448")
        self.assertEqual(hot_ind[0]["board_kind"], "industry")
        self.assertEqual(hot_ind[0]["tag"], "领涨·光迅科技")

        con_payload = {
            "data": {
                "diff": [
                    {"f12": "BK0815", "f14": "昨日连板", "f3": 6.50, "f128": "证通电子", "f140": "002197"},
                    {"f12": "BK0999", "f14": "沪股通", "f3": 5.10, "f128": "中国软件", "f140": "600536"},
                    {"f12": "BK1128", "f14": "CPO概念", "f3": 4.85, "f128": "中际旭创", "f140": "300308"},
                    {"f12": "BK1090", "f14": "人形机器人", "f3": 3.60, "f128": "三花智控", "f140": "002050"},
                ]
            }
        }
        hot_con = parse_em_sectors(con_payload, board_kind="concept", top_n=5, is_cold=False)
        self.assertEqual([x["name"] for x in hot_con], ["CPO概念", "人形机器人"])
        self.assertEqual(hot_con[0]["board_kind"], "concept")

    def test_parse_lhb_datacenter_rows(self) -> None:
        matcher = SeatMatcher(config_path=DEFAULT_SEATS_PATH)
        stock_rows = [
            {
                "SECURITY_CODE": "002281",
                "SECURITY_NAME_ABBR": "光迅科技",
                "CLOSE_PRICE": 54.12,
                "CHANGE_RATE": 10.0,
                "BILLBOARD_NET_AMT": 384205000,
                "BILLBOARD_BUY_AMT": 580200000,
                "BILLBOARD_SELL_AMT": 195995000,
                "ACCUM_AMOUNT": 4682000000,
                "EXPLANATION": "日涨幅偏离值达到7%的前五只证券",
            }
        ]
        buy_rows = [
            {"SECURITY_CODE": "002281", "OPERATEDEPT_NAME": "机构专用", "BUY": 168000000, "SELL": 11200000},
            {"SECURITY_CODE": "002281", "OPERATEDEPT_NAME": "深股通专用", "BUY": 112400000, "SELL": 48500000},
            {"SECURITY_CODE": "002281", "OPERATEDEPT_NAME": "国泰海通证券股份有限公司南京太平南路证券营业部", "BUY": 93800000, "SELL": 0},
        ]
        sell_rows = [
            {"SECURITY_CODE": "002281", "OPERATEDEPT_NAME": "开源证券股份有限公司西安西大街证券营业部", "BUY": 9200000, "SELL": 74200000},
        ]
        res = parse_lhb_datacenter_rows("2026-12-02", stock_rows, buy_rows, sell_rows, matcher)
        self.assertIsNotNone(res)
        self.assertEqual(res["trade_date"], "2026-12-02")
        self.assertEqual(res["summary"]["total"], 1)
        self.assertEqual(res["items"][0]["grade"], "S")
        self.assertEqual(res["items"][0]["buy_seats"][2]["alias"], "作手新一")


class TestRoleTagger(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.tagger = RoleTagger(config_path=DEFAULT_PROFILES_PATH)

    def test_stock_profiles_coverage_and_multi_attributes(self) -> None:
        self.assertGreaterEqual(len(self.tagger.stocks), 150)
        self.assertGreaterEqual(len(self.tagger.config.get("theme_taxonomy", [])), 8)
        sanhua = self.tagger.get_profile("002050")
        self.assertGreaterEqual(len(sanhua["concepts"]), 3)
        self.assertIn("机器人与智能驾驶", sanhua["themes"])
        runhe = self.tagger.get_profile("300339")
        self.assertIn("AI应用与鸿蒙信创", runhe["themes"])
        # Unknown cold stock resolves via keyword match without crashing
        unknown = self.tagger.resolver.resolve("009999", name="测试冷门股", sector="固态电池/锂矿")
        self.assertEqual(unknown["l1_theme"], "新能源与储能光伏")
        self.assertEqual(unknown["chain_position"], "上游")

    def test_assign_all_five_roles(self) -> None:
        # 情绪龙头 (highest board >= 3)
        self.assertIn(
            "情绪龙头",
            self.tagger.assign_roles("002197", boards=5, max_boards=5, theme_max_boards=5, turnover_yi=18.4),
        )
        # 板块龙头 (highest board in theme >= 2, not global max)
        self.assertIn(
            "板块龙头",
            self.tagger.assign_roles("002708", boards=3, max_boards=5, theme_max_boards=3, turnover_yi=19.8),
        )
        # 行业龙头 + 容量中军
        hc_roles = self.tagger.assign_roles("002371", boards=0, max_boards=5, theme_max_boards=5, turnover_yi=68.2, is_broken=True)
        self.assertIn("行业龙头", hc_roles)
        self.assertIn("容量中军", hc_roles)
        # 跟风 (1板 small-turnover non-leader)
        self.assertEqual(
            self.tagger.assign_roles("002585", boards=1, max_boards=5, theme_max_boards=5, turnover_yi=9.85),
            ["跟风"],
        )


class TestDemoAndSchema(unittest.TestCase):
    def test_demo_pipeline_and_json_schemas(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_dir = Path(tmp)
            rc = run_pipeline(mode="demo", out_dir=out_dir, seats_path=DEFAULT_SEATS_PATH)
            self.assertEqual(rc, 0)

            for fname in (
                "meta.json",
                "market.json",
                "ladders.json",
                "lhb.json",
                "seats.json",
                "stock_profiles.json",
                "klines.json",
                "news.json",
            ):
                self.assertTrue((out_dir / fname).exists(), f"Missing {fname}")

            meta = json.loads((out_dir / "meta.json").read_text(encoding="utf-8"))
            market = json.loads((out_dir / "market.json").read_text(encoding="utf-8"))
            ladders = json.loads((out_dir / "ladders.json").read_text(encoding="utf-8"))
            lhb = json.loads((out_dir / "lhb.json").read_text(encoding="utf-8"))
            seats = json.loads((out_dir / "seats.json").read_text(encoding="utf-8"))
            profiles = json.loads((out_dir / "stock_profiles.json").read_text(encoding="utf-8"))
            klines = json.loads((out_dir / "klines.json").read_text(encoding="utf-8"))
            news = json.loads((out_dir / "news.json").read_text(encoding="utf-8"))
            self.assertGreaterEqual(len(profiles["stocks"]), 80)

            # meta.json (including v3 sources_used)
            for key in ("updated_at", "trade_date", "mode", "source", "sources_used", "warnings"):
                self.assertIn(key, meta)
            self.assertEqual(meta["mode"], "demo")
            for sk in ("indices", "klines", "intraday", "news", "lhb"):
                self.assertIn(sk, meta["sources_used"])

            # market.json
            self.assertEqual(market["trade_date"], "2026-12-01")
            self.assertEqual(market["phase"], "冰点强分歧")
            self.assertEqual(len(market["indices"]), 5)
            self.assertAlmostEqual(market["indices"][0]["close"], 3653.22)
            self.assertAlmostEqual(market["turnover"]["total_yi"], 18995.65)
            self.assertEqual(market["breadth"]["limit_up"], 72)

            # ladders.json (v5: includes 首板 boards==1, concepts/themes/roles, broken_watch)
            self.assertEqual(ladders["max_boards"], 5)
            self.assertEqual(ladders["ladders"][0]["stocks"][0]["name"], "证通电子")
            self.assertIn("情绪龙头", ladders["ladders"][0]["stocks"][0]["roles"])
            boards_present = [g["boards"] for g in ladders["ladders"]]
            self.assertIn(1, boards_present, "首板 (boards==1) must be in ladders.json")
            first_board_grp = [g for g in ladders["ladders"] if g["boards"] == 1][0]
            self.assertGreaterEqual(len(first_board_grp["stocks"]), 8)
            for grp in ladders["ladders"]:
                for st in grp["stocks"]:
                    self.assertGreaterEqual(len(st["concepts"]), 1)
                    self.assertGreaterEqual(len(st["themes"]), 1)
                    self.assertGreaterEqual(len(st["roles"]), 1)
                    for k in ("l1_theme", "l2_theme", "chain_position", "board_text", "days_boards"):
                        self.assertIn(k, st)
                        self.assertTrue(st[k])
            for st in ladders["radar_688"]:
                self.assertFalse(st["tradable"])
            self.assertIn("broken_watch", ladders)
            self.assertGreaterEqual(len(ladders["broken_watch"]), 5)
            for bw in ladders["broken_watch"]:
                for k in ("code", "name", "prev_boards", "pct_chg", "close", "turnover_yi", "concepts", "themes", "roles", "watch_type", "note"):
                    self.assertIn(k, bw)

            # lhb.json
            by_name = {item["name"]: item for item in lhb["items"]}
            self.assertEqual(by_name["光迅科技"]["grade"], "S")
            self.assertGreaterEqual(len(by_name["光迅科技"]["concepts"]), 2)
            self.assertGreaterEqual(len(by_name["光迅科技"]["roles"]), 1)
            self.assertEqual(by_name["福晶科技"]["grade"], "S")
            self.assertEqual(by_name["超声电子"]["grade"], "S")
            self.assertEqual(by_name["拓维信息"]["grade"], "S")
            self.assertEqual(by_name["中国稀土"]["grade"], "C")
            self.assertEqual(by_name["九阳股份"]["grade"], "C")
            self.assertTrue(by_name["雷科防务"]["quant_warning"])
            self.assertFalse(by_name["仕佳光子"]["tradable"])

            # seats.json
            self.assertEqual(len(seats["camps"]), 6)
            self.assertEqual(len(seats["rules"]), 4)

            # klines.json (v3: 120 daily bars + 241 intraday points + pre_close)
            self.assertEqual(klines["trade_date"], "2026-12-01")
            expected_symbols = collect_target_symbols(market, ladders, lhb, max_symbols=100)
            for sym in expected_symbols:
                code = sym["code"]
                self.assertIn(code, klines["stocks"], f"Missing kline for {code}")
                entry = klines["stocks"][code]
                self.assertIn("pre_close", entry)
                self.assertGreater(entry["pre_close"], 0)

                bars = entry["bars"]
                self.assertEqual(len(bars), 120)
                dates = [b["date"] for b in bars]
                self.assertEqual(dates, sorted(dates))
                self.assertEqual(dates[-1], "2026-12-01")
                for b in bars:
                    self.assertLessEqual(b["low"], min(b["open"], b["close"]))
                    self.assertGreaterEqual(b["high"], max(b["open"], b["close"]))
                    self.assertGreater(b["volume"], 0)

                intraday = entry["intraday"]
                self.assertEqual(len(intraday), 241)
                self.assertEqual(intraday[0]["time"], "09:30")
                self.assertEqual(intraday[-1]["time"], "15:00")
                self.assertAlmostEqual(intraday[-1]["price"], bars[-1]["close"])
                for pt in intraday:
                    for k in ("time", "price", "avg", "volume"):
                        self.assertIn(k, pt)
                    self.assertGreater(pt["volume"], 0)

            self.assertAlmostEqual(klines["stocks"]["002261"]["bars"][-1]["close"], 28.68)
            self.assertAlmostEqual(klines["stocks"]["002242"]["bars"][-1]["close"], 11.42)
            self.assertAlmostEqual(klines["stocks"]["588000"]["bars"][-1]["close"], 1.124)

            # news.json
            self.assertGreaterEqual(len(news["items"]), 10)
            self.assertEqual({i["region"] for i in news["items"]}, {"domestic", "international"})


class TestStrategy40Modules(unittest.TestCase):
    def test_four_quadrants_and_missing_pool_unknown(self) -> None:
        indices = [{"code": "000001", "pct_chg": 1.0}]
        state = evaluate_market_state({"up": 4000, "down": 1000, "limit_up": 70, "limit_down": 3, "broken_boards": 10, "seal_rate": 80}, indices)
        self.assertEqual((state["index_axis"], state["sentiment_axis"], state["quadrant"]), ("强", "强", "双强共振"))
        for index_pct, breadth, expected in [
            (1.0, {"up": 1000, "down": 4000, "limit_up": 20, "limit_down": 20, "broken_boards": 30, "seal_rate": 40}, "指数涨情绪弱·权重托举"),
            (-1.0, {"up": 4000, "down": 1000, "limit_up": 70, "limit_down": 3, "broken_boards": 10, "seal_rate": 80}, "指数弱情绪强·题材抱团"),
            (-1.0, {"up": 1000, "down": 4000, "limit_up": 20, "limit_down": 20, "broken_boards": 30, "seal_rate": 40}, "双弱退潮"),
        ]:
            result = evaluate_market_state(breadth, [{"code": "000001", "pct_chg": index_pct}])
            self.assertEqual(result["quadrant"], expected)
        self.assertEqual(evaluate_market_state({}, [], pools_available=False)["temp_state"], "未知")

    def test_risk_gate_and_five_state(self) -> None:
        risk = evaluate_market_state({"up": 500, "down": 4500, "limit_up": 10, "limit_down": 35, "broken_boards": 50, "seal_rate": 30}, [{"code": "000001", "pct_chg": -2}])
        self.assertEqual(risk["temp_state"], "降温退潮")
        self.assertEqual(risk["risk_gate"]["posture"], "守势")
        self.assertIn("系统退潮", risk["risk_gate"]["triggers"])

    def test_remaining_temperature_states_and_reentry_evidence(self) -> None:
        base = {"up": 4000, "down": 800, "limit_up": 75, "limit_down": 3, "broken_boards": 15, "seal_rate": 83}
        indices = [{"code": "000001", "pct_chg": 1}]
        cases = [
            ({"limit_up": 30}, "低温试探", "试探"),
            ({}, "升温", "试探"),
            ({"limit_up": 110}, "高温加速", "试探"),
            ({"limit_down": 12}, "过热分歧", "减仓防分歧"),
        ]
        for changes, temperature, posture in cases:
            with self.subTest(temperature=temperature):
                state = evaluate_market_state({**base, **changes}, indices)
                self.assertEqual(state["temp_state"], temperature)
                self.assertEqual(state["risk_gate"]["posture"], posture)
        state = evaluate_market_state(
            base, indices, promotion_tiers={"overall": {"rate": 30}}, max_boards=4,
            prev_zt_perf={"coverage": 1, "avg_pct_chg": 2, "sample_count": 20},
        )
        self.assertEqual(state["risk_gate"]["posture"], "进攻")

    def test_pre_close_and_same_minute_quote_discrepancies(self) -> None:
        primary = {"code": "600001", "close": 10.2, "pre_close": 10, "pct_chg": 4,
                   "quote_date": "20261207", "quote_time": "101014"}
        secondary = {**primary, "pct_chg": 2, "quote_time": "101041"}
        anomalies = quote_anomalies(primary, secondary)
        self.assertEqual(len(anomalies), 2)
        self.assertIn("前收复算", anomalies[0])
        self.assertIn("双源", anomalies[1])
        self.assertEqual(len(quote_anomalies(primary, {**secondary, "quote_time": "101101"})), 1)

    def test_rolling_enrichment_excludes_future_and_marks_missing_bars(self) -> None:
        stock = {"code": "600001"}
        broken = {"code": "600002", "prev_boards": 3}
        bars = [{"date": f"2026-11-{i:02}", "close": 100 + i} for i in range(1, 22)]
        bars.append({"date": "2026-11-30", "close": 999})
        ladders = {"ladders": [{"boards": 2, "stocks": [stock]}], "broken_watch": [broken]}
        enrich_abnormal_moves(ladders, {"600001": {"bars": bars}}, "2026-11-21")
        self.assertEqual(stock["abnormal_10d_pct"], round((121 / 111 - 1) * 100, 1))
        self.assertIsNone(stock["abnormal_30d_pct"])
        self.assertEqual(broken["abnormal_basis"], "board_approx")

    def test_tiered_promotion_zero_denominator_is_null(self) -> None:
        result = calculate_promotion_tiers([{"代码": "000001", "昨日连板数": 1}, {"代码": "000002", "昨日连板数": 2}], {"000001": 2, "000002": 2})
        self.assertEqual(result["1to2"], {"hit": 1, "total": 1, "rate": 100.0})
        self.assertIsNone(result["3plus"]["rate"])
        self.assertEqual(result["overall"]["rate"], 50.0)

    def test_previous_limit_up_performance_and_down_breakdown(self) -> None:
        cohort = [{"代码": "600001", "名称": "甲", "昨日连板数": 1}, {"代码": "300001", "名称": "乙", "昨日连板数": 2}]
        perf = calculate_prev_zt_perf(cohort, {"600001": {"pct_chg": -6}, "300001": {"pct_chg": -19.8}})
        self.assertEqual(perf["sample_count"], 2)
        self.assertEqual(perf["big_loss_count"], 2)
        self.assertEqual(perf["limit_down_count"], 1)
        items = [{"code": "600001", "name": "甲"}, {"code": "600002", "name": "*ST乙"}, {"code": "600003", "name": "丙"}]
        self.assertEqual(classify_limit_down_breakdown(items, {"600001"}), {"core_retreat": 1, "st_or_event": 1, "independent": 1})
        self.assertEqual([x["down_source"] for x in items], ["高标退潮", "ST/事件", "独立补跌"])

    def test_real_rolling_abnormal_moves(self) -> None:
        closes = [100.0] * 31
        closes[-11] = 50
        closes[-31] = 25
        moves = calculate_abnormal_moves(closes, boards=3)
        self.assertEqual(moves["abnormal_basis"], "kline_real")
        self.assertEqual(moves["abnormal_10d_pct"], 100.0)
        self.assertEqual(moves["abnormal_30d_pct"], 300.0)
        self.assertEqual(moves["abnormal_10d_headroom"], 0.0)
        approx = calculate_abnormal_moves([], boards=3)
        self.assertEqual(approx["abnormal_basis"], "board_approx")

    def test_companion_role_for_restricted_theme_leader(self) -> None:
        tagger = RoleTagger()
        tagger.resolver.config["stocks"].update({
            "688001": {"name": "受限锚", "theme_l1": ["半导体与国产替代"], "theme_l2": ["芯片"], "concepts": ["芯片"]},
            "600001": {"name": "主板核心", "theme_l1": ["半导体与国产替代"], "theme_l2": ["芯片"], "concepts": ["芯片"]},
        })
        groups = [{"boards": 2, "stocks": [{"code": "600001", "name": "主板核心", "sector": "半导体", "turnover_yi": 30, "first_seal_time": "10:00:00", "open_count": 1}]}]
        anchors = [{"code": "688001", "name": "受限锚", "sector": "半导体", "boards": 3}]
        tagger.enrich_ladders(groups, anchors, [], [], enable_live_lookup=False)
        self.assertIn("主板伴生龙", groups[0]["stocks"][0]["roles"])
        self.assertIn("20cm受限", groups[0]["stocks"][0]["companion_reason"])


    def test_one_word_leader_marks_only_best_available_companion(self) -> None:
        tagger = RoleTagger()
        leader = {"code": "609991", "sector": "半导体", "first_seal_time": "09:26:00", "open_count": 0}
        weaker = {"code": "609992", "sector": "半导体", "first_seal_time": "09:28:00", "open_count": 0, "turnover_yi": 8}
        core = {"code": "609993", "sector": "半导体", "first_seal_time": "10:10:00", "open_count": 1, "turnover_yi": 30}
        tagger.enrich_ladders([{"boards": 5, "stocks": [leader]}, {"boards": 3, "stocks": [weaker, core]}], [], [], [])
        self.assertEqual(core["roles"][0], "主板伴生龙")
        self.assertIn("一字", core["companion_reason"])
        self.assertNotIn("companion_reason", leader)
        self.assertNotIn("companion_reason", weaker)


if __name__ == "__main__":
    unittest.main()
