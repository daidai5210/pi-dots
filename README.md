# 金山云 Agentkit自定义沙箱镜像实战演练

> 基于 **金山云 Agentkit** 云端沙箱的对话式浏览器 Agent 实战项目：Vue 3 + Nuxt 前端，TypeScript + Pi Agent SDK 后端，通过自然语言驱动沙箱内的 Chromium 浏览器，实时观看画面并可随时人工接管。

---

## 一、项目简介

本项目是基于金山云 Agentkit 部署的云端沙箱环境、面向 **Agent 操作浏览器** 场景的完整实战。通过对话，AI Agent 可以自动化操作浏览器完成网页导航、元素交互、数据抓取等任务；用户可以在应用面板中实时观看浏览器画面，也可以随时直接点按操作浏览器（人工接管）。所有浏览器操作记录为可折叠的执行轨迹，便于调试与复盘。

项目代码运行在金山云提供的云端沙箱中，浏览器操作完全隔离在沙箱内，本地不接触任何浏览器实例。

## 二、资源链接

| 资源 | 地址 |
|---|---|
| 源沙箱镜像地址 | [https://github.com/hunter-xue/ksyun_sandbox_browser-use_template](https://github.com/hunter-xue/ksyun_sandbox_browser-use_template) |
| 金山云 Agentkit 产品地址 | [https://www.ksyun.com/nv/product/StarOrigin.html](https://www.ksyun.com/nv/product/StarOrigin.html) |

## 三、分支说明

| 分支 | 说明 |
|---|---|
| **`master`** | **默认主分支**，包含完整可运行代码与文档 |
| `feature/slim-browser-use-only` | 精简浏览器操作链路（browser-use only）开发分支，与 `master` 保持同步 |

`feature/slim-browser-use-only` 聚焦「对话 → Agent → 浏览器操作 → 实时画面」这条最小闭环，是一个轻量级、高效率的浏览器自动化操作模板。

```bash
git clone https://github.com/daidai5210/pi-dots.git
cd pi-dots
# 默认即 master；如需开发分支：
git checkout feature/slim-browser-use-only
```

## 四、演示效果

![演示截图：Agent 对话 + 沙箱实时浏览器 + 执行轨迹](docs/images/demo.png)

> 左侧是 **Agent 对话与执行过程**——用户让助手打开金山云官网查看产品，助手说明可执行的网页导航、页面读取、点击填表等操作，并汇总了金山云产品分类；右侧是 **沙箱内实时浏览器画面**——当前打开金山云文档中心，可随时人工点按接管；下方是 **Agent 执行轨迹**——`browser_snapshot` / `browser_navigate` 等每一步操作及耗时清晰留痕。三者联动，完整展示「自然语言 → Agent → 浏览器操作 → 结果返回」的实战闭环。

## 五、架构总览

```
┌────────────────────────  Nuxt 4 (Vue 3 + TS)  ────────────────────────┐
│  对话面板（markdown 渲染 / 思考过程动画 / 工具折叠卡）                      │
│  浏览器面板（@novnc/novnc 自绘 RFB，非 iframe）                          │
│  调用轨迹 / 设置                                                          │
└──────────────┬─────────────────────────────────────────────────────────┘
               │ SSE（流式事件）   WS /api/session/:id/vnc（同源反代）
┌──────────────▼─────────────────────────────────────────────────────────┐
│  后端服务 (Nitro)                                                        │
│   ├─ Pi Agent SDK 会话（LLM 循环 + 工具调用 + 思考流）                    │
│   ├─ MCP 桥接（browser_navigate / snapshot / click / type …）           │
│   ├─ WS 反代（access_token 仅服务端拼接）                                │
│   └─ 沙箱管理（创建 / 巡检 / 空闲回收 / 到期重建）                        │
└──────────────┬─────────────────────────────────────────────────────────┘
               │ 双 key 鉴权（网关 access_token + 镜像 ACCESS_KEY）
┌──────────────▼─────────────────────────────────────────────────────────┐
│  金山云 Agentkit 沙箱（Chromium + noVNC + CDP + Playwright MCP + envd）   │
└────────────────────────────────────────────────────────────────────────┘
```

**关键设计决策**（详见 [docs/DESIGN.md](docs/DESIGN.md)）：

- **Agent 走 MCP，人走 noVNC 面板**——两者操作同一个 Chromium，画面天然同步，无需同步代码；
- **实时画面是自绘 RFB 面板而非 iframe**——iframe 嵌沙箱 noVNC 页面会因第三方 cookie 被浏览器拦截而连接失败；面板经同源 WS 反代连接沙箱 websockify，`access_token` 全程不出服务端；
- **双 key 鉴权**——外层网关要 `?access_token=<envdAccessToken>`（每沙箱唯一），容器内代理要 `/<ACCESS_KEY>` 路径段，两者同时带；
- **网关兼容层**——所用 LLM 网关的上游拒绝历史中的 `role:tool` / `tool_calls` 消息，自定义 Transport 在每轮调用前把工具历史重写为纯文本形态，模型当前回合仍用原生 function calling。

## 六、主要功能

- ✅ 远程云端沙箱的创建与管理（含超时巡检、空闲回收、到期重建）
- ✅ 浏览器页面导航与 URL 控制（`browser_navigate`）
- ✅ 页面元素读取——文本、按钮、表单等可访问性快照（`browser_snapshot`）
- ✅ 自动化交互操作——点击、输入、下拉选择、按键、标签页管理、滚动等
- ✅ 页面截图与状态快照（`browser_take_screenshot`）
- ✅ Agent 执行轨迹记录——工具调用默认折叠为图标行，点按展开详情与截图，便于调试复盘
- ✅ 模型思考过程流式展示（含脉冲动画与流式光标）
- ✅ 对话消息 markdown 渲染（加粗 / 列表 / 代码块等）
- ✅ 浏览器画面实时观看 + 人工直接接管（点按画面即可操作沙箱浏览器）
- ✅ 多轮对话上下文（工具历史跨回合保留，网关兼容层自动重写）

## 七、环境要求

| 项目 | 要求 |
|---|---|
| 运行时 | Node.js ≥ 20（建议 22+） |
| 包管理 | npm ≥ 10 |
| 前端 | Nuxt 4 / Vue 3 / TypeScript |
| 后端 | Nitro 服务端路由 + Pi Agent SDK |
| 沙箱 | 金山云 Agentkit 沙箱实例（模板来源见「资源链接」） |
| LLM | 任意 OpenAI 兼容网关 / Anthropic（在设置中配置） |

## 八、快速开始

### 1. 克隆项目并切换分支

```bash
git clone https://github.com/daidai5210/pi-dots.git
cd pi-dots
git checkout feature/slim-browser-use-only   # 可选：开发分支
```

### 2. 安装项目依赖

```bash
npm install
```

### 3. 配置沙箱与 LLM

复制环境变量样例并填写：

```bash
cp .env.example .env
```

| 变量 | 说明 |
|---|---|
| `LLM_PROVIDER` | `anthropic` / `openai` / `google` / `openai-compatible` |
| `LLM_BASE_URL` | OpenAI 兼容网关地址（形如 `http://host:port/v1`） |
| `LLM_API_KEY` | LLM 服务密钥 |
| `LLM_MODEL` | 模型 ID |
| `KBOX_API_BASE` | Agentkit 管理 API 地址 |
| `KBOX_API_KEY` | 管理 API 密钥（`X-API-Key`） |
| `KBOX_TEMPLATE_ID` | 沙箱镜像模板 ID |
| `KBOX_ACCESS_KEY` | 镜像内置 ACCESS_KEY（沙箱内 CDP/MCP 鉴权） |

也可以启动后在页面右上角「⚙ 设置」中可视化配置（密钥脱敏显示，未修改时不会覆盖）。

### 4. 启动

```bash
npm run dev        # 开发模式 → http://localhost:3000
npm run build      # 生产构建
npm run typecheck  # 类型检查
```

## 九、使用示例

打开 `http://localhost:3000`，点击「＋ 新建沙箱」，然后在对话框输入任务，例如：

> **任务：打开金山云官网产品页，获取产品分类信息。**

Agent 将自动执行以下步骤：

1. 调用 `browser_navigate` 打开指定 URL；
2. 使用 `browser_snapshot` 获取页面结构；
3. 解析页面内容并以 markdown 形式返回结果。

右侧浏览器面板全程实时显示沙箱桌面；任何时候直接点按画面即可人工操作（Agent 与人共享同一个浏览器实例）。

## 十、项目结构说明

```
├── app/                        # Nuxt 前端（Vue 3）
│   ├── pages/                  #   页面入口
│   ├── components/             #   ChatPanel / SandboxView / ToolTimeline / SettingsDialog / StatusDot
│   ├── composables/            #   useMarkdown（markdown 安全渲染）
│   └── types/                  #   第三方模块类型声明
├── server/                     # Nitro 服务端
│   ├── api/                    #   REST + SSE + WS 路由
│   └── services/
│       ├── config.ts           #   设置（env > data/settings.json）
│       ├── events.ts           #   每会话 SSE 事件总线
│       ├── sandbox/            #   kbox 客户端 / 双 key URL / 生命周期管理
│       ├── mcp/client.ts       #   Playwright MCP 客户端
│       └── agent/              #   Pi Agent 桥接（model / transport / tools / session）
├── shared/types.ts             # 前后端共享类型
├── docs/DESIGN.md              # 架构设计文档
├── scripts/kbox-probe/         # 平台探测脚本（鉴权矩阵 / Playwright 实连）
├── .env.example                # 环境变量样例
├── data/                       # 运行时数据（settings / sessions，已 gitignore）
└── README.md
```

## 十一、API 一览

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/health` | 健康检查 + 配置完整性 |
| GET/PUT | `/api/settings` | 读取/保存设置（密钥脱敏） |
| POST | `/api/sandbox` | 创建沙箱并绑定会话 |
| GET | `/api/session` | 会话列表 |
| GET | `/api/session/:id` | 会话 + 沙箱状态 |
| POST | `/api/session/:id/chat` | 对话回合（SSE 流式事件） |
| GET | `/api/session/:id/events` | SSE 事件订阅 |
| POST | `/api/session/:id/takeover` | 人工接管模式切换 |
| POST | `/api/session/:id/stop` | 中止当前回合 |
| GET(WS) | `/api/session/:id/vnc` | noVNC WebSocket 同源反代 |
| DELETE | `/api/session/:id` | 销毁会话 + 沙箱 |

**SSE 事件**：`assistant_delta` / `thinking_delta` / `tool_call` / `tool_result` / `human_input` / `agent_state` / `takeover` / `sandbox_status` / `agent_end` / `error`

## 十二、已知限制

- CDP WebSocket 直连暂不可用（沙箱镜像 `cdp-auth.js` 的 Host 改写缺陷，HTTP 端点正常），Agent 全部经 MCP 操作浏览器，不影响功能闭环；
- 沙箱 envd 未开放命令执行 API，Agent 只能通过浏览器工具操作；
- 沙箱有硬超时（默认 1 小时），管理器会在到期前巡检并重建，画面地址随之更新。

## 十三、贡献指南

欢迎提交 Issue 或 Pull Request 参与项目改进。请确保在 `feature/slim-browser-use-only` 分支上进行开发，并遵循以下约定：

- 提交前运行 `npm run typecheck` 与 `npm run build` 确保通过；
- 新增配置项同步更新 `.env.example` 与 README；
- 涉及鉴权 / URL 拼接的改动集中在 `server/services/sandbox/urls.ts`，避免多处散落。

## 十四、许可证

本项目采用 [MIT 许可证](LICENSE)。
