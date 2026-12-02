# 龙头雷达 · 现代龙头战法 3.0（方案B：全免费云端手机看盘）

> 基于 **GitHub Actions + GitHub Pages + 移动端 PWA** 打造的零成本、全自动 A 股情绪与龙虎榜复盘终端。无需购买服务器，手机浏览器一键添加到主屏幕，即可像原生 App 一样单手看盘。

---

## 核心功能一览

- **情绪周期看板（情绪）**：五大指数（上证 / 深成 / 创业板 / 科创50 / 北证50）、两市成交额与放缩量变化、涨跌家数 / 涨停 / 跌停 / 炸板 / 封板率 / 连板晋级率、情绪阶段判定与仓位建议、ETF 资金风向与冷热板块。
- **连板梯队与异动监控（梯队）**：按连板高度自动分层展示，标注首封时间、炸板次数与 10 日异动风险；自动隔离无权限的科创板（`688xxx`）标的至独立雷达区。
- **龙虎榜 S/A/C 评级（龙虎榜）**：自动匹配 2026 主流游资 / 量化 / 机构 / 北向 / 拉萨系席位（含国泰海通更名映射），自动触发量化席位集中预警（买五出现 ≥3 家量化席位），展开即可查看买卖前五席位明细。
- **席位图谱速查（席位库）**：内置一线游资、量化基金、机构与散户大本营席位库，支持关键词实时搜索与阵营筛选。
- **全自动云端更新**：每个交易日（周一至周五）盘中 6 次定时快照 + 盘后 18:10 龙虎榜更新，更新完成后**自动触发 GitHub Pages 重新构建与发布**。

---

## 5 分钟全免费云端部署指南

### 第 1 步：在浏览器新建 GitHub 仓库

1. 登录 [GitHub](https://github.com)，点击右上角 **`+`** -> **`New repository`**。
2. 仓库名填写 `dragon-radar`（或任意你喜欢的英文名）。
3. 权限建议选择 **Public（公开）** —— GitHub 对公开仓库提供**免费的 GitHub Pages** 以及**不限量的免费 Actions 运行时长**。
4. 不要勾选 README / `.gitignore`，直接点击 **`Create repository`**。

### 第 2 步：推送本地代码到 GitHub

在本地终端进入本项目目录，将 `<你的用户名>` 替换为你的 GitHub 用户名后执行：

```bash
cd /Users/shuhan/.gemini/antigravity/scratch/dragon-radar
git init
git add .
git commit -m "init: dragon radar 3.0"
git branch -M main
git remote add origin https://github.com/<你的用户名>/dragon-radar.git
git push -u origin main
```

### 第 3 步：开启 GitHub Pages（选择 GitHub Actions）

1. 打开你的 GitHub 仓库页面，点击顶部 **`Settings`**。
2. 在左侧菜单栏点击 **`Pages`**。
3. 在 **`Build and deployment`** -> **`Source`** 下拉菜单中，选择 **`GitHub Actions`**。

### 第 4 步：开启 Actions 写入权限

为了允许定时任务把抓取到的最新行情 JSON 提交回仓库：

1. 在仓库页面点击 **`Settings`** -> 左侧 **`Actions`** -> **`General`**。
2. 滚动到页面底部的 **`Workflow permissions`**。
3. 勾选 **`Read and write permissions`**，然后点击 **`Save`** 保存。

### 第 5 步：手动运行一次「Update Data」完成首次上线

1. 点击仓库顶部的 **`Actions`** 标签。
2. 在左侧工作流列表中点击 **`Update Data`**。
3. 点击右侧的 **`Run workflow`** 下拉按钮：
   - 模式（`mode`）保持默认 **`auto`**（如需先看 2026-12-01 演示样本可选 `demo`）。
   - 点击绿色 **`Run workflow`** 按钮。
4. 等待约 1~2 分钟，当 **`Update Data`**（包含 `Fetch & Analyze A-Share Data` 和 `Rebuild & Deploy GitHub Pages` 两个任务）全部变为绿色对勾后，点开部署任务即可看到你的专属访问网址：
   ```text
   https://<你的用户名>.github.io/dragon-radar/
   ```

---

## 设置可选访问口令（无需改代码）

如果你不希望公开的网页被陌生人随意浏览，可以通过 GitHub Repository Variables 配置一个轻量级访问口令：

1. 打开仓库 **`Settings`** -> 左侧 **`Secrets and variables`** -> **`Actions`**。
2. 切换到 **`Variables`**（注意不是 Secrets）标签页，点击 **`New repository variable`**。
3. 填写：
   - **Name**：`ACCESS_CODE`
   - **Value**：自定义口令（例如 `8888` 或任意字母数字）
4. 点击 **`Add variable`** 保存。
5. 前往 **`Actions`** -> **`Deploy to GitHub Pages`** -> 点击 **`Run workflow`** 重新构建一次（或等待下次定时任务自动部署），口令锁即刻生效。

> 提示：该口令用于在前端打包时注入 `VITE_ACCESS_CODE`，适合个人私密看盘防误入，请勿将其视为银行级服务端加密。

---

## 手机添加到主屏幕（PWA 类原生 App 体验）

打开你的 GitHub Pages 专属网址后，按以下方式添加到手机桌面，可实现**全屏无地址栏、图标一键直达**：

### iPhone（Safari）
1. 必须使用系统自带的 **Safari** 浏览器打开网址。
2. 点击屏幕底部中间的 **「分享」** 按钮（方框带向上箭头）。
3. 向上滑动菜单，点击 **「添加到主屏幕」**。
4. 确认名称为「龙头雷达」，点击右上角 **「添加」** 即可。

### Android（Chrome / Edge）
1. 使用 **Chrome** 或 **Edge** 浏览器打开网址。
2. 点击右上角 **「⋮」** 更多菜单。
3. 点击 **「添加到主屏幕」** 或 **「安装应用」** 并确认即可。

---

## 定时任务与运行说明

### 1. 自动更新时间表（北京时间，周一至周五）

工作流 [`.github/workflows/update-data.yml`](.github/workflows/update-data.yml) 会在以下时间点自动抓取数据，并直接调用 [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) 完成 Pages 重建发布：

| 北京时间 (CST) | UTC Cron | 说明 |
| :--- | :--- | :--- |
| 09:35 | `35 1 * * 1-5` | 开盘首波快照 |
| 10:30 | `30 2 * * 1-5` | 上午中段 |
| 11:35 | `35 3 * * 1-5` | 午盘休市 |
| 13:30 | `30 5 * * 1-5` | 午后开盘 |
| 14:45 | `45 6 * * 1-5` | 尾盘博弈 |
| 15:05 | `5 7 * * 1-5` | 收盘总览 |
| 18:10 | `10 10 * * 1-5` | 盘后龙虎榜与席位评级 |

### 2. 关于 GitHub Actions 定时延迟（Cron Jitter）

GitHub Actions 免费版定时任务受云端公共队列调度影响，实际触发时间通常会比设定时间**延迟 3~15 分钟**，尤其在整点/半点高峰期更明显。如果你希望立刻获取最新数据，可以随时在手机浏览器或 GitHub App 中手动点击 **`Actions` -> `Update Data` -> `Run workflow`**。

### 3. 关于海外节点抓取与容错兜底

GitHub Actions 运行在海外机房，访问国内行情数据源（AkShare / 东方财富等）时偶尔可能出现偶发超时或限流：
- 默认的 `--mode auto` 具备**分模块异常捕获与自动重试**能力，单个接口波动不会中断整套流程；
- 如果某一时段所有实时接口均不可用，脚本会**自动保留上一次有效数据（或演示数据）**，并在页面顶部展示明确的状态警告，绝不会导致页面白屏或数据清空。

---

## 本地调试（可选）

```bash
# 1. 安装 Python 依赖并生成演示数据
pip install -r requirements.txt
python3 scripts/fetch_and_analyze.py --mode demo --out web/public/data

# 2. 运行数据引擎单元测试
python3 -m unittest scripts/test_engine.py

# 3. 启动前端本地预览
cd web
npm install
npm run dev
```

> 免责声明：本项目仅作为个人量化复盘与数据可视化工具，不构成任何投资建议。股市有风险，入市需谨慎。
