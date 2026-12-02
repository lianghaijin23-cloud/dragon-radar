/**
 * 10 mainstream A-share Level-1 Themes + Level-2 上下游协同子链 (sub_chains).
 * Ordered 上游 → 中游 → 下游 for clean 2-level collapsible mainline browsing.
 */

export const MAIN_THEMES = [
  {
    id: 'ai_hardware',
    name: 'AI算力硬件',
    keywords: [
      '算力', 'cpo', '光模块', '光通信', '光纤', '光学', '光电', 'pcb',
      '液冷', '服务器', 'gpu', '昇腾', '铜缆', '电源', 'idc', 'ai硬件', '算力租赁',
    ],
    subChains: [
      {
        name: '上游·设备材料/光刻',
        keywords: ['设备', '材料', '光刻', '光芯片', '覆铜板', '树脂', '光纤', '晶体', '光学'],
      },
      {
        name: '中游·AI芯片/CPO/PCB',
        keywords: ['芯片', 'cpo', '光模块', 'pcb', '通信', '铜缆', '昇腾', 'gpu', '光通信'],
      },
      {
        name: '下游·服务器/液冷电源',
        keywords: ['服务器', '液冷', '电源', '算力', 'idc', '智算', '机柜'],
      },
    ],
  },
  {
    id: 'ai_app_harmony',
    name: 'AI应用与鸿蒙信创',
    keywords: [
      '鸿蒙', '信创', '软件', 'ai应用', '智能体', '语料', '大模型', '人工智能',
      '金融科技', '传媒', '影视', '游戏', '短剧', '数据', '云', '计算机', '华为', '安全',
    ],
    subChains: [
      {
        name: '上游·大模型/语料数据',
        keywords: ['大模型', '语料', '数据', '云', '安全', '基础软件'],
      },
      {
        name: '中游·华为鸿蒙/国产信创',
        keywords: ['鸿蒙', '信创', '华为', '操作系统', '数据库', '软件'],
      },
      {
        name: '下游·AI应用/金融科技/传媒',
        keywords: ['ai应用', '金融科技', '传媒', '影视', '游戏', '短剧', '广告', '教育', '营销'],
      },
    ],
  },
  {
    id: 'semi_electronics',
    name: '半导体与消费电子',
    keywords: [
      '半导体', '芯片', '集成电路', '晶圆', '封测', '存储', '光刻胶',
      '消费电子', '果链', 'mlcc', '元件', '被动元件', '面板', '显示', 'pcb',
    ],
    subChains: [
      {
        name: '上游·设备/光刻胶/材料',
        keywords: ['设备', '光刻', '光刻胶', '材料', '硅片', '电子特气'],
      },
      {
        name: '中游·晶圆/封测/存储',
        keywords: ['晶圆', '封测', '封装', '存储', '半导体', '芯片', '集成电路'],
      },
      {
        name: '下游·消费电子/MLCC元件',
        keywords: ['消费电子', 'mlcc', '元件', '被动元件', '果链', '面板', '显示', '耳机', '手机'],
      },
    ],
  },
  {
    id: 'embodied_lowalt',
    name: '具身智能与低空航天',
    keywords: [
      '机器人', '人形', '丝杠', '减速器', '传感器', '执行器', '轴承', '电机',
      '智驾', '无人驾驶', '低空', '飞行汽车', '无人机', '商业航天', '卫星', '航天', '工业母机',
    ],
    subChains: [
      {
        name: '上游·丝杠/减速器/传感器',
        keywords: ['丝杠', '减速器', '传感器', '轴承', '雷达', '复材', '碳纤维'],
      },
      {
        name: '中游·执行器/智驾芯片',
        keywords: ['执行器', '电机', '智驾', '无人驾驶', '飞控', '控制器', '自动化'],
      },
      {
        name: '下游·人形机器人/低空/商业航天',
        keywords: ['人形', '机器人', '低空', '飞行汽车', '无人机', '商业航天', '卫星', '航天', '整机', '工业母机'],
      },
    ],
  },
  {
    id: 'new_energy_grid',
    name: '新能源与电网储能',
    keywords: [
      '锂', '正极', '负极', '固态电池', '电池', '光伏', '风电', '储能',
      '特高压', '电网', '电力', '新能源', '汽车', '汽配', '充电桩',
    ],
    subChains: [
      {
        name: '上游·锂矿/正负极材料',
        keywords: ['锂', '正极', '负极', '电解液', '隔膜', '硅料'],
      },
      {
        name: '中游·固态电池/光伏风电',
        keywords: ['固态', '电池', '光伏', '风电', '逆变器', '新能源'],
      },
      {
        name: '下游·储能/特高压电网/汽配',
        keywords: ['储能', '特高压', '电网', '电力', '汽车', '汽配', '充电'],
      },
    ],
  },
  {
    id: 'resources_cycle',
    name: '战略资源与涨价周期',
    keywords: [
      '稀土', '永磁', '小金属', '有色', '黄金', '贵金属', '铜', '铝',
      '化工', '化学', '煤炭', '石油', '油气', '钢铁', '矿', '涨价', '锑', '钨',
    ],
    subChains: [
      {
        name: '上游·稀土永磁/小金属',
        keywords: ['稀土', '永磁', '小金属', '锑', '钨', '钼', '矿'],
      },
      {
        name: '中游·黄金/铜铝/化工',
        keywords: ['黄金', '贵金属', '铜', '铝', '有色', '化工', '化学', '钢铁'],
      },
      {
        name: '下游·磁材深加工/煤油',
        keywords: ['磁材', '煤', '石油', '油气', '燃气', '深加工'],
      },
    ],
  },
  {
    id: 'finance_ma',
    name: '大金融与并购重组',
    keywords: [
      '券商', '证券', '互联网金融', '互金', '化债', '多元金融', '银行',
      '保险', '信托', '支付', '创投', '并购', '重组', '国企改革', '央企',
    ],
    subChains: [
      {
        name: '券商/互联网金融',
        keywords: ['券商', '证券', '互联网金融', '互金', '支付', '银行', '保险'],
      },
      {
        name: '化债/多元金融',
        keywords: ['化债', '多元金融', '信托', '创投', '资管', 'amc'],
      },
      {
        name: '央国企并购重组',
        keywords: ['并购', '重组', '国企', '央企', '借壳'],
      },
    ],
  },
  {
    id: 'property_infra',
    name: '地产基建与交运',
    keywords: [
      '地产', '房产', '物业', '基建', '建筑', '建材', '水泥', '装修',
      '园林', '航运', '港口', '物流', '交运', '铁路', '公路',
    ],
    subChains: [
      {
        name: '房地产开发/物业',
        keywords: ['地产', '房产', '物业', '租售'],
      },
      {
        name: '基建/建材装修',
        keywords: ['基建', '建筑', '建材', '水泥', '装修', '装饰', '园林', '水利'],
      },
      {
        name: '航运港口/物流',
        keywords: ['航运', '港口', '物流', '交运', '快递', '铁路'],
      },
    ],
  },
  {
    id: 'consumer_health',
    name: '大消费与医药健康',
    keywords: [
      '消费', '食品', '饮料', '白酒', '酿酒', '零售', '商贸', '百货',
      '文旅', '旅游', '酒店', '餐饮', '家电', '家居', '谷子', '纺织', '服装',
      '医药', '创新药', '中药', '制药', '医疗', '生物', '合成生物', '农业', '养殖', '宠物', '黑芝麻',
    ],
    subChains: [
      {
        name: '食品饮料/零售文旅',
        keywords: ['食品', '饮料', '白酒', '酿酒', '零售', '商贸', '百货', '文旅', '旅游', '酒店', '餐饮', '黑芝麻', '农业'],
      },
      {
        name: '家电家居/谷子经济',
        keywords: ['家电', '家居', '谷子', 'IP', '纺织', '服装', '宠物', '美容', '消费'],
      },
      {
        name: '创新药/中药/合成生物',
        keywords: ['医药', '创新药', '中药', '制药', '医疗', '生物', '合成生物', '基因', '减肥药'],
      },
    ],
  },
  {
    id: 'defense_other',
    name: '国防军工与独立题材',
    keywords: ['军工', '国防', '航空', '舰船', '兵器', '雷达', '玄学', '字辈', '独立'],
    subChains: [
      {
        name: '军工电子/航空装备',
        keywords: ['军工', '国防', '航空', '舰船', '兵器', '导弹', '军工电子'],
      },
      {
        name: '独立催化/玄学字辈',
        keywords: ['玄学', '字辈', '独立', '其他'],
      },
    ],
  },
];

const LEGACY_THEME_MAP = {
  AI算力与芯片链: 'AI算力硬件',
  AI算力与硬件: 'AI算力硬件',
  半导体与国产替代: '半导体与消费电子',
  机器人与智驾低空: '具身智能与低空航天',
  人形机器人与高端制造: '具身智能与低空航天',
  低空经济与商业航天: '具身智能与低空航天',
  新能源与战略资源: '新能源与电网储能',
  大金融与地产化债: '大金融与并购重组',
  地产基建与顺周期: '地产基建与交运',
  其他独立题材: '国防军工与独立题材',
};

const THEME_BY_NAME = new Map(MAIN_THEMES.map((t) => [t.name, t]));

export function normalizeThemeName(rawName) {
  const clean = String(rawName || '').trim();
  if (!clean) return '国防军工与独立题材';
  if (THEME_BY_NAME.has(clean)) return clean;
  if (LEGACY_THEME_MAP[clean]) return LEGACY_THEME_MAP[clean];
  return mapSectorToTheme(clean).name;
}

export function mapSectorToTheme(sectorName) {
  const raw = String(sectorName || '').trim();
  if (!raw) return { id: 'defense_other', name: '国防军工与独立题材' };
  if (THEME_BY_NAME.has(raw)) {
    const t = THEME_BY_NAME.get(raw);
    return { id: t.id, name: t.name };
  }
  if (LEGACY_THEME_MAP[raw]) {
    const mapped = THEME_BY_NAME.get(LEGACY_THEME_MAP[raw]);
    return { id: mapped.id, name: mapped.name };
  }
  const lower = raw.toLowerCase();
  for (let i = 0; i < MAIN_THEMES.length; i += 1) {
    const t = MAIN_THEMES[i];
    if (t.keywords.some((kw) => lower.includes(kw))) {
      return { id: t.id, name: t.name };
    }
  }
  return { id: 'defense_other', name: '国防军工与独立题材' };
}

export function inferSubChain(themeName, stock, concepts = []) {
  const explicit =
    stock?.sub_chain || stock?.chain_tier || stock?.l2_theme || '';
  if (explicit) return String(explicit).trim();

  const theme = THEME_BY_NAME.get(normalizeThemeName(themeName));
  if (!theme || !Array.isArray(theme.subChains) || theme.subChains.length === 0) {
    return '核心标的';
  }

  const haystack = [
    stock?.sector,
    stock?.name,
    ...(Array.isArray(concepts) ? concepts : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  for (let i = 0; i < theme.subChains.length; i += 1) {
    const sc = theme.subChains[i];
    if (sc.keywords.some((kw) => haystack.includes(kw.toLowerCase()))) {
      return sc.name;
    }
  }

  return theme.subChains[theme.subChains.length - 1].name;
}

export function getSubChainOrder(themeName, subChainName) {
  const theme = THEME_BY_NAME.get(normalizeThemeName(themeName));
  if (!theme) return 99;
  const idx = theme.subChains.findIndex((sc) => sc.name === subChainName);
  if (idx >= 0) return idx;
  if (String(subChainName).includes('上游')) return 0;
  if (String(subChainName).includes('中游')) return 1;
  if (String(subChainName).includes('下游')) return 2;
  return 50;
}

export function isFallbackTheme(themeName) {
  return normalizeThemeName(themeName) === '国防军工与独立题材';
}
