# pi_dots — 对话式浏览器 Agent 应用 · 设计文档

> 目标：Vue 3 + Nuxt 前端 / TypeScript + Pi Agent SDK 后端。
> 用户与 Agent 对话 → Agent 操作 kbox 沙箱（CDP + MCP）→ 前端实时看到浏览器画面 → 用户可随时人工接管。

---

## 1. 总体架构

```
┌─────────────────────────────  浏览器（用户）  ─────────────────────────────┐
│  Nuxt 3 (Vue 3 + TS)                                                     │
│  ┌────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────────────────┐  │
│  │ 对话面板     │ │ 沙箱/浏览器   │ │ 人工接管     │ │ Agent 执行轨迹      │  │
│  │ (chat)      │ │ 实时画面     │ │ (take over)  │ │ (tool-call 时间线) │  │
│  └─────┬───────┘ └──────┬───────┘ └──────┬───────┘ └─────────┬──────────┘  │
│        │ SSE/WS         │ noVNC iframe    │ 鼠标/键盘注入      │             │
└────────┼────────────────┼─────────────────┼─────────────────────┼──────────┘
         │                │                 │                     │
┌────────▼────────────────▼─────────────────▼─────────────────────▼──────────┐
│  后端 (Node + TS + Pi Agent SDK)                                            │
│  ┌──────────────┐  ┌──────────────────────────────────────────────────────┐  │
│  │ Nuxt server  │  │ Agent 运行时                                          │  │
│  │ routes/api/  │  │  Pi SDK loop: LLM ↔ tools                             │  │
│  │ /api/chat    │  │  tools = [ sandbox.*, browser.*, human.* ]            │  │
│  │ /api/sandbox │  │  - sandbox.create / list / destroy                    │  │
│  │ /api/stream  │  │  - browser.navigate / click / type / snapshot …       │  │
│  │ /api/frames  │  │    (经 MCP 或 CDP，见 §3)                              │  │
│  └──────────────┘  │  - human.confirm / human.input  (接管/审批)           │  │
│                    └──────────────────────────────────────────────────────┘  │
│  ┌──────────────────────────────────────────────────────────────────────┐    │
│  │ 沙箱管理器 SandboxManager                                              │    │
│  │  - kbox API: create/destroy/续期                                       │    │
│  │  - 每沙箱持有: sandboxID / envdAccessToken / ACCESS_KEY / 各端口 URL    │    │
│  │  - 生命周期: idle 回收、超时续期、崩溃重建                               │    │
│  └────────────────────────────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────────────────────────────┘
         │                                │
         ▔──(公网 HTTPS, 双 key)──→ kbox 沙箱 (Chromium + noVNC + CDP + MCP + envd)
```

## 2. 关键事实（来自实测，设计以此为准）

1. **双 key 鉴权**：外层 istio 网关要 `?access_token=<envdAccessToken>`（每沙箱唯一，创建时返回）；容器内 `cdp-auth.js`/`mcp-auth.js` 还要 `/<ACCESS_KEY>` 路径段。两者都要带。
2. **CDP WebSocket 直连是坏的**（镜像 bug）：`cdp-auth.js` 的 WS upgrade 分支不改写 Host，Chrome 返回 500。**HTTP 端点正常**（`/json/version`、`/json/list`）。
3. **MCP 通道完全可用**：`/<KEY>/mcp?access_token=<token>`，streamable HTTP + SSE，25 个工具（navigate/click/type/snapshot/screenshot 等）。
4. **noVNC 可用**：`/vnc.html?autoconnect=true&access_token=<token>`，WS 101 + RFB。**人工接管天然走这条路**——noVNC 本身就是"人看画面 + 人操作"的通道。
5. **envd 精简版**：只有 `/health` `/envs` `/metrics` `/files`，**没有命令执行 API**。
6. 沙箱默认 1h 超时，需管理续期。

## 3. Agent 操作浏览器的通道选择

| 通道 | 用途 | 状态 |
|---|---|---|
| **MCP (8931)** | Agent 的手和眼：navigate/click/type/snapshot | ✅ 实测可用 |
| **CDP HTTP (9222)** | 补充：`/json/list` 查 target、拿 wsDebuggerUrl | ✅ 可用 |
| **CDP WS** | 直连 DevTools 协议 | ❌ 镜像 bug，暂不用 |
| **noVNC (6080)** | 人看 + 人操作 | ✅ 实测可用 |

**结论：Agent 走 MCP，人走 noVNC。** 两者操作的是同一个 Chromium（MCP 配置 `--cdp-endpoint 127.0.0.1:9223`，noVNC 连 Xvnc 的 :99），所以 Agent 点了按钮，noVNC 画面同步变；人在 noVNC 里点，Agent 下一次 snapshot 也能看到。这就是"实时看到 + 人工接管"的物理基础，不需要我们写任何同步代码。

## 4. 后端设计

### 4.1 目录结构

```
pi_dots/
├── app/                        # Nuxt 3 前端
│   ├── pages/index.vue         # 主界面（对话 + 画面 + 轨迹）
│   ├── components/
│   │   ├── ChatPanel.vue       # 对话流
│   │   ├── SandboxView.vue     # noVNC iframe + 接管开关
│   │   ├── ToolTimeline.vue    # Agent 工具调用时间线
│   │   └── TakeoverBar.vue     # 接管状态条
│   └── composables/useChat.ts  # SSE 消费
├── server/                     # Nuxt server routes（或独立 Node 服务）
│   ├── api/chat.post.ts        # 对话入口（SSE 流式）
│   ├── api/sandbox.post.ts     # 创建/销毁沙箱
│   ├── api/sandbox/[id].get.ts # 沙箱状态
│   └── api/health.get.ts
├── src/                        # 核心 TS 库（与 UI 解耦）
│   ├── agent/
│   │   ├── loop.ts             # Pi SDK agent loop
│   │   ├── tools.ts            # 工具定义（桥接 MCP）
│   │   └── prompts.ts          # system prompt
│   ├── sandbox/
│   │   ├── manager.ts          # 生命周期管理
│   │   ├── kbox.ts             # kbox API client
│   │   └── urls.ts              # 双 key URL 拼接（唯一真相源）
│   ├── mcp/
│   │   └── client.ts           # MCP streamable-HTTP client
│   └── types.ts
└── docker/                     # （可选）自部署
```

### 4.2 核心流程：一次对话回合

```
用户输入 ──→ POST /api/chat ──→ Agent loop (Pi SDK)
                                   │
                                   ├─ LLM 决定调用 browser_navigate
                                   │    └─ tools.ts → MCP client → 沙箱 Chromium
                                   │         │
                                   │         └─ 事件流回前端（tool_call/结果）
                                   │
                                   ├─ LLM 决定调用 browser_take_screenshot
                                   │    └─ 截图 base64 → SSE → 前端展示
                                   │
                                   └─ 最终回复文本 → SSE → 前端
前端同时: noVNC iframe 一直在放实时画面（与 Agent 无关，独立通道）
```

### 4.3 工具层设计（Pi SDK ↔ MCP 桥接）

Pi SDK 的工具是本地函数；MCP 工具在沙箱里。桥接方式：

```ts
// src/agent/tools.ts（示意）
import type { ToolDefinition } from "pi-agent-sdk";
import { mcpCall } from "../mcp/client";

const BROWSER_TOOLS = [
  "browser_navigate", "browser_click", "browser_type",
  "browser_snapshot", "browser_take_screenshot",
  "browser_press_key", "browser_select_option",
  "browser_tab_list", "browser_tab_new", "browser_tab_select",
  "browser_wait_for", "browser_network_requests",
] as const;

export function browserTools(sb: SandboxHandle): ToolDefinition[] {
  return BROWSER_TOOLS.map((name) => ({
    name,
    description: MCP_TOOL_DESCRIPTIONS[name],
    parameters: MCP_TOOL_SCHEMAS[name],     // 从 tools/list 拉取
    execute: async (args) => {
      const res = await mcpCall(sb.mcpUrl, name, args);
      return res;                            // 文本/图片直接给 LLM
    },
  }));
}
```

**要点：**
- 启动时先 `tools/list` 拉一遍 schema，动态生成 Pi 工具定义，镜像升级加工具不用改代码。
- `browser_take_screenshot` 的图片内容：转发给 LLM（视觉）的同时经 SSE 转发给前端展示。
- `browser_snapshot`（a11y 树）是 Agent 的"眼睛"，比截图便宜，优先用。

### 4.4 人工接管（takeover）设计

三种模式，一个状态机：

```
agent  ──┐
         ├──→  shared  ──→  human  ──→  agent
human  ──┘   (默认)      (人接管)      (交还)
```

- **shared（默认）**：Agent 和人都能操作。noVNC 画面实时可见，人随时可以点。Agent 感知人的操作：下一次 snapshot 就能看到 DOM 变化。
- **human（接管）**：前端把"接管"开关打开 → 后端给 Agent loop 发 `pause`（挂起当前回合，不取消）→ noVNC 里人操作 → 人点"交还" → Agent 收到 `human.input` 工具结果（人做了什么的摘要）→ 继续回合。
- **实现要点**：接管不是"锁"，是**协调**。物理上 noVNC 一直在，人随时能点；接管开关的作用是 (a) 暂停 Agent 避免抢操作 (b) 把人的操作记录进对话上下文（通过对比 snapshot 前后差异，或让 LLM 自己看 snapshot 变化）。

**人的操作如何进入 Agent 上下文**（关键设计）：
1. 接管期间后端每 2s 轮询 `browser_snapshot`（MCP）。
2. 检测到 DOM 变化（hash 对比）→ 记录"human action: URL 从 A 变到 B / 出现了输入内容"。
3. 交还时把这些记录作为 `human.input` 消息注入对话 → LLM 知道人干了什么，接着干。

### 4.5 沙箱生命周期管理

```ts
// src/sandbox/manager.ts（示意）
class SandboxManager {
  private boxes = new Map<string, SandboxHandle>();

  async create(): Promise<SandboxHandle> {
    const r = await kboxCreate(API_KEY, TEMPLATE_ID, 3600);
    return {
      sandboxID: r.sandboxID,
      envdAccessToken: r.envdAccessToken,
      accessKey: ACCESS_KEY,           // 镜像内置，固定
      mcpUrl: mcpUrl(r), cdpUrl: cdpUrl(r), novncUrl: novncUrl(r),
      endAt: new Date(r.endAt),
    };
  }

  // 每 5 分钟巡检：续期（重新 POST 或调续期接口）、健康检查、空闲回收
  startSweeper() { /* setInterval 巡检 */ }
}
```

- **续期**：`endAt` 临近时重新创建或续期（kbox API 若无续期接口，就提前新建 + 迁移会话状态，URL 变了要通知前端换 iframe src）。
- **空闲回收**：30 分钟无 MCP 调用 → 销毁。
- **崩溃重建**：MCP 调用连续失败 → 销毁重建 → Agent 收到 `sandbox_restarted` 事件。

## 5. 前端设计

### 5.1 主界面布局

```
┌──────────────────────────────────────────────────────────────┐
│ 顶栏: 沙箱状态灯 (● running / ○ creating / ✕ dead)  [新建沙箱]  │
├───────────────────────┬────────────────────────────────────────┤
│                       │  浏览器实时画面 (noVNC iframe)            │
│   对话面板             │  ┌────────────────────────────────────┐  │
│   ┌─────────────────┐ │  │                                    │  │
│   │ user: 帮我打开…  │ │  │        Chromium 1920x1080         │  │
│   │ agent: 好的，我  │ │  │                                    │  │
│   │ 正在导航到…      │ │  │                                    │  │
│   │ [tool: navigate]│ │  └────────────────────────────────────┘  │
│   │ [tool: snapshot]│ │  ┌────────────────────────────────────┐  │
│   │ [tool: click]   │ │  │ 接管条: [👁 观看] [✋ 接管] [🤖 交还]   │  │
│   │ agent: 已完成    │ │  └────────────────────────────────────┘  │
│   └─────────────────┘ │  Agent 轨迹时间线（最近 N 步）              │
│   [输入框]             │                                          │
└───────────────────────┴────────────────────────────────────────┤
```

### 5.2 noVNC 集成

```vue
<!-- components/SandboxView.vue（示意） -->
<template>
  <div class="sandbox-view">
    <iframe
      v-if="novncUrl"
      :src="novncUrl"
      allow="clipboard-read; clipboard-write"
      class="novnc-frame"
    />
    <div v-else class="placeholder">沙箱未启动</div>
  </div>
</template>
```

- iframe src = `https://6080-<id>.…/vnc.html?autoconnect=true&path=websockify&access_token=<token>`（实测 302 自动连接可用）。
- **注意**：token 在 iframe URL 里对用户可见。生产环境应加后端代理（见 §7 安全）。
- 画面比例：沙箱是 1920×1080，iframe 用 CSS 缩放适配容器。

### 5.3 SSE 消息协议

```
event: message
data: {"type":"chat","role":"assistant","text":"…"}          // 文本增量
data: {"type":"tool_call","name":"browser_navigate","args":{…}}
data: {"turn_end","usage":{"input":…,"output":…}}
data: {"type":"human_input","summary":"用户接管期间导航到 X 页面"}
data: {"type":"sandbox","state":"restarting","newUrl":"…"}   // 沙箱重建换地址
```

## 6. 实现里程碑

| 阶段 | 内容 | 验收 |
|---|---|---|
| M0 骨架 | Nuxt 3 + TS 项目、目录结构、kbox client + URL 拼接、SandboxManager | 能创建/销毁沙箱，状态灯亮 |
| M1 看见 | noVNC iframe 集成、沙箱状态、双 key URL | 打开页面即见沙箱桌面 |
| M2 对话 | Pi SDK loop + MCP 桥接工具、SSE 流式对话 | 对话能驱动浏览器（Agent 操作可见） |
| M3 接管 | 接管状态机、snapshot 轮询、human.input 注入 | 人能接管操作并交还，Agent 知道人干了什么 |
| M4 生产化 | token 代理、沙箱续期/回收、多沙箱、错误恢复 | 长时间运行稳定 |

## 7. 安全与风险

1. **token 暴露在 iframe URL**：开发期可接受；生产应经后端反代（`/proxy/6080-<id>/…` 注入 access_token），用户只见自家域名。
2. **CDP WS bug**：镜像 `cdp-auth.js` 不改写 Host。短期全走 MCP；长期给镜像提 issue/自建镜像修复（一行改动）。
3. **沙箱 1h 超时**：必须做续期巡检，否则用户正看着画面突然断了。
4. **MCP 无并发锁**：Agent 和人同时操作会互相干扰——这正是"接管"要解决的问题，见 §4.4。
4. **成本**：每次 snapshot 是一次 LLM 调用，轮询频率要克制（2s 一次 DOM hash 对比，变化才 snapshot）。
5. **沙箱内 Chromium 无沙箱**（`--no-sandbox`）：只用于受控任务，别让它碰敏感账号。
