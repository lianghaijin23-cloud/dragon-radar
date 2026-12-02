/**
 * Maps fine-grained A-share industry/concept names into 7 mainstream
 * upstream-downstream supply-chain themes (产业链上下游协同).
 */

export const THEME_SUBTITLES = {
  AI算力与芯片链: '上游设备材料 → 中游芯片/CPO/PCB/液冷 → 下游算力服务器',
  AI应用与鸿蒙信创: '上游基础软件/语料 → 中游鸿蒙/信创 → 下游AI应用/金融科技/传媒',
  机器人与智驾低空: '上游丝杠/减速器/传感器 → 中游执行器/智驾 → 下游整机/低空/商业航天',
  新能源与战略资源: '上游稀土/锂矿/小金属 → 中游电池/光伏/被动元件 → 下游储能/电网',
  大金融与地产化债: '券商/互联网金融/化债 ↔ 房地产/基建/顺周期权重',
  大消费与医药健康: '食品饮料/零售文旅 ↔ 创新药/中药/合成生物',
  其他独立题材: '军工/并购重组/独立催化',
};

const THEME_RULES = [
  {
    id: 'ai_compute_chip',
    name: 'AI算力与芯片链',
    keywords: [
      '算力',
      'cpo',
      '光模块',
      '光通信',
      '光纤',
      '光学',
      '光电',
      '半导体',
      '芯片',
      '集成电路',
      'pcb',
      '液冷',
      '服务器',
      'gpu',
      '昇腾',
      '存储',
      '封测',
      '光刻',
      '设备材料',
      '通信',
      '铜缆',
      'ai硬件',
    ],
  },
  {
    id: 'ai_app_harmony',
    name: 'AI应用与鸿蒙信创',
    keywords: [
      '鸿蒙',
      '信创',
      '软件',
      'ai应用',
      'ai智能体',
      '语料',
      '大模型',
      '人工智能',
      '金融科技',
      '传媒',
      '影视',
      '游戏',
      '短剧',
      '广告',
      '营销',
      '数据',
      '云',
      '计算机',
      '网络',
      '安全',
      '华为',
      '教育',
    ],
  },
  {
    id: 'robot_auto_lowalt',
    name: '机器人与智驾低空',
    keywords: [
      '机器人',
      '人形',
      '丝杠',
      '减速器',
      '传感器',
      '执行器',
      '轴承',
      '电机',
      '智驾',
      '无人驾驶',
      '智能驾驶',
      '汽车',
      '汽配',
      '低空',
      '飞行汽车',
      '无人机',
      '商业航天',
      '航天',
      '航空',
      '工业母机',
      '自动化',
      '机械',
    ],
  },
  {
    id: 'energy_resource',
    name: '新能源与战略资源',
    keywords: [
      '稀土',
      '永磁',
      '锂',
      '小金属',
      '有色',
      '金属',
      '黄金',
      '贵金属',
      '电池',
      '固态电池',
      '光伏',
      '风电',
      '储能',
      '电网',
      '特高压',
      '电力',
      '新能源',
      '被动元件',
      'mlcc',
      '元件',
      '煤炭',
      '石油',
      '油气',
      '化工',
      '钢铁',
      '矿',
    ],
  },
  {
    id: 'finance_property',
    name: '大金融与地产化债',
    keywords: [
      '券商',
      '证券',
      '互联网金融',
      '互金',
      '化债',
      '地产',
      '房产',
      '物业',
      '基建',
      '建筑',
      '建材',
      '水泥',
      '银行',
      '保险',
      '金融',
      '信托',
      '支付',
      '创投',
      '航运',
      '港口',
      '物流',
    ],
  },
  {
    id: 'consumer_health',
    name: '大消费与医药健康',
    keywords: [
      '消费',
      '食品',
      '饮料',
      '白酒',
      '酿酒',
      '零售',
      '商贸',
      '百货',
      '文旅',
      '旅游',
      '酒店',
      '餐饮',
      '家电',
      '家居',
      '纺织',
      '服装',
      '医药',
      '创新药',
      '中药',
      '制药',
      '医疗',
      '生物',
      '合成生物',
      '农业',
      '养殖',
      '宠物',
      '美容',
      '黑芝麻',
    ],
  },
];

const FALLBACK_THEME = {
  id: 'other',
  name: '其他独立题材',
  subtitle: THEME_SUBTITLES['其他独立题材'],
};

export function getThemeSubtitle(themeName) {
  return THEME_SUBTITLES[themeName] || '';
}

export function mapSectorToTheme(sectorName) {
  const raw = String(sectorName || '').trim();
  if (!raw) return FALLBACK_THEME;
  if (THEME_SUBTITLES[raw]) {
    return {
      id: raw === '其他独立题材' ? 'other' : raw,
      name: raw,
      subtitle: THEME_SUBTITLES[raw],
    };
  }
  const lower = raw.toLowerCase();

  for (let i = 0; i < THEME_RULES.length; i += 1) {
    const rule = THEME_RULES[i];
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return {
        id: rule.id,
        name: rule.name,
        subtitle: THEME_SUBTITLES[rule.name] || '',
      };
    }
  }
  return FALLBACK_THEME;
}
