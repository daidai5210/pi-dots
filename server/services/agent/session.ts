// server/services/agent/session.ts — 会话即 Agent：Pi Agent 封装 + 事件翻译 + 人工接管
import { Agent } from "@mariozechner/pi-agent"
import type { AppMessage, AgentEvent } from "@mariozechner/pi-agent"
import type { ChatMessage, SessionState, StreamEvent, TakeoverMode, ToolCallRecord } from "../../../shared/types"
import { getSettings } from "../config"
import { publish } from "../events"
import { getMcpClient } from "../mcp/client"
import { sandboxes, toPublic } from "../sandbox/manager"
import { buildModel, apiKeyGetter } from "./model"
import { GatewayTransport } from "./transport"
import { buildAgentTools, mcpResultToContent, type AgentToolLike } from "./tools"
import { SYSTEM_PROMPT } from "./prompts"

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

/**
 * 一个聊天会话 = 一个沙箱 + 一个 Agent。
 * Agent 的 messages 是真相源；ChatMessage[] 是给 UI 的展示投影。
 */
export class ChatSession {
  readonly id: string
  readonly state: SessionState
  private agent: Agent | null = null
  private tools: AgentToolLike[] = []
  private running = false
  private abort: AbortController | null = null
  private partialText = ""
  private toolArgs = new Map<string, unknown>()
  // 人工接管期间的 DOM 变化观测
  private humanPoll: ReturnType<typeof setInterval> | null = null
  private lastSnapshotHash = ""
  private humanActions: string[] = []

  constructor(sandboxID: string, title: string) {
    this.id = uid()
    this.state = {
      id: this.id,
      title,
      sandboxID,
      mode: "shared",
      agentState: "idle",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
    }
  }

  // ---------- Agent 构建 ----------

  private async ensureAgent(): Promise<Agent> {
    const sb = sandboxes.get(this.state.sandboxID)
    if (!sb) throw new Error("沙箱不存在或已销毁")
    const mcp = getMcpClient(sb.sandboxID, sb.mcpUrl)
    const s = getSettings()

    if (!this.agent) {
      this.tools = await buildAgentTools(mcp)
      const model = buildModel(s, this.id) as never
      this.agent = new Agent({
        transport: new GatewayTransport(apiKeyGetter(s)) as never,
        initialState: {
          systemPrompt: SYSTEM_PROMPT + "\n" + s.agent.systemPromptExtra,
          model,
          tools: this.tools as never,
          thinkingLevel: "off",
          messages: [],
        },
        queueMode: "one-at-a-time",
      })
      this.agent.subscribe((e) => this.onAgentEvent(e))
    }
    // 模型/提示词变更即时生效
    this.agent.setSystemPrompt(SYSTEM_PROMPT + "\n" + s.agent.systemPromptExtra)
    this.agent.setModel(buildModel(s, this.id) as never)
    return this.agent
  }

  // ---------- Agent 事件 → StreamEvent ----------

  private onAgentEvent(e: AgentEvent): void {
    const ch = (x: StreamEvent) => publish(this.id, x)
    switch (e.type) {
      case "message_update": {
        const ev = e.assistantMessageEvent
        if (ev.type === "text_delta") {
          this.partialText += ev.delta
          ch({ type: "assistant_delta", text: ev.delta })
        } else if (ev.type === "thinking_delta") {
          ch({ type: "thinking_delta", text: ev.delta })
        }
        break
      }
      case "message_end": {
        // 记录最终 assistant 文本（text_delta 不一定触发，message_end 是可靠来源）
        const m = e.message as { role: string; content?: Array<{ type: string; text?: string; thinking?: string }> }
        if (m.role === "assistant" && Array.isArray(m.content)) {
          const text = m.content
            .filter((c) => c.type === "text")
            .map((c) => c.text ?? "")
            .join("\n")
            .trim()
          const thinking = m.content
            .filter((c) => c.type === "thinking")
            .map((c) => c.thinking ?? "")
            .join("\n")
            .trim()
          const final = text || thinking
          if (final) this.partialText = final
          if (!final) {
            console.error("[pi-dots] assistant message_end 无文本，blocks:",
              JSON.stringify(m.content.map((c) => c.type)))
          }
        }
        break
      }
      case "tool_execution_start": {
        this.toolArgs.set(e.toolCallId, e.args)
        ch({ type: "tool_call", callId: e.toolCallId, name: e.toolName, args: e.args })
        break
      }
      case "tool_execution_end": {
        const result = e.result as
          | { content?: Array<{ type: string; text?: string; data?: string; mimeType?: string }>; details?: unknown }
          | string
        let text = ""
        const images: string[] = []
        if (typeof result === "string") {
          text = result
        } else if (result?.content) {
          const conv = mcpResultToContent({
            text: result.content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n"),
            images: result.content
              .filter((c) => c.type === "image")
              .map((c) => `data:${c.mimeType ?? "image/png"};base64,${c.data ?? ""}`),
            isError: e.isError,
          })
          for (const c of conv) {
            if (c.type === "text") text += (c.text ?? "") + "\n"
            else if (c.type === "image" && c.data) images.push(`data:${c.mimeType ?? "image/png"};base64,${c.data}`)
          }
        }
        ch({
          type: "tool_result",
          callId: e.toolCallId,
          name: e.toolName,
          ok: !e.isError,
          text: text.trim().slice(0, 4000),
          images,
          durationMs: 0,
        })
        // 同步到展示投影
        this.state.messages.push({
          id: uid(),
          role: "tool",
          text: text.trim().slice(0, 4000),
          ts: Date.now(),
          tool: {
            name: e.toolName,
            args: this.toolArgs.get(e.toolCallId),
            ok: !e.isError,
            text: text.trim().slice(0, 4000),
            images,
            durationMs: 0,
            ts: Date.now(),
          } satisfies ToolCallRecord,
        })
        sandboxes.touch(this.state.sandboxID)
        break
      }
      default:
        break
    }
    this.state.updatedAt = Date.now()
  }

  // ---------- 对话回合 ----------

  async send(userText: string): Promise<void> {
    if (this.state.mode === "human") {
      publish(this.id, {
        type: "error",
        message: "当前为人工接管模式，点击「交还 Agent」后再发送消息",
      })
      return
    }
    if (this.running) {
      publish(this.id, { type: "error", message: "上一轮尚未结束，请先停止" })
      return
    }

    this.state.messages.push({ id: uid(), role: "user", text: userText, ts: Date.now() })
    this.state.agentState = "running"
    this.partialText = ""
    publish(this.id, { type: "agent_state", state: "running" })

    try {
      const agent = await this.ensureAgent()
      // 人工操作摘要注入
      const humanNote = this.consumeHumanNote()
      const finalText = humanNote ? `${humanNote}\n\n${userText}` : userText

      this.running = true
      this.abort = new AbortController()
      await agent.prompt(finalText)
      await agent.waitForIdle()

      // 文本以 Agent 终态消息为准（部分网关不走 text_delta 流式）
      const text = this.extractFinalText(agent) || this.partialText.trim() || "(无文本回复)"
      const stateError = (agent.state as { error?: string }).error
      if (stateError) console.error("[pi-dots] agent state.error:", stateError)
      this.state.messages.push({ id: uid(), role: "assistant", text, ts: Date.now() })
      publish(this.id, { type: "agent_end", reason: "completed" })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.state.messages.push({ id: uid(), role: "system", text: `执行出错: ${msg}`, ts: Date.now() })
      publish(this.id, { type: "agent_end", reason: "error", error: msg })
    } finally {
      this.running = false
      this.state.agentState = "idle"
      publish(this.id, { type: "agent_state", state: "idle" })
    }
  }

  /** 从 Agent 消息历史提取最后一条 assistant 文本（文本块优先，退化到 thinking 块） */
  private extractFinalText(agent: Agent): string {
    try {
      const msgs = agent.state.messages as Array<{
        role: string
        content?: Array<{ type: string; text?: string; thinking?: string }>
      }>
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i]
        if (!m || m.role !== "assistant" || !m.content) continue
        const text = m.content
          .filter((c) => c.type === "text")
          .map((c) => c.text ?? "")
          .join("\n")
          .trim()
        if (text) return text
        // 网关模型可能把答案放在 reasoning_content（thinking 块）里
        const thinking = m.content
          .filter((c) => c.type === "thinking")
          .map((c) => c.thinking ?? "")
          .join("\n")
          .trim()
        if (thinking) return thinking
      }
    } catch {
      /* 提取失败则回退到流式文本 */
    }
    return ""
  }

  stop(): void {
    if (this.abort) {
      this.abort.abort()
      this.abort = null
    }
    try {
      this.agent?.abort()
    } catch {
      /* ignore */
    }
  }

  // ---------- 人工接管 ----------

  /**
   * 接管不是锁：noVNC 一直开着，人随时能点。
   * 开关的作用是 (1) 暂停 Agent 的新回合 (2) 记录人的操作注入上下文。
   */
  setMode(mode: TakeoverMode): void {
    if (this.state.mode === mode) return
    this.state.mode = mode
    publish(this.id, { type: "takeover", mode })

    if (mode === "human") {
      this.stop() // 挂起当前回合
      this.startHumanObserver()
    } else {
      this.stopHumanObserver()
    }
    this.state.updatedAt = Date.now()
  }

  private startHumanObserver(): void {
    this.lastSnapshotHash = ""
    this.humanActions = []
    // 低频轮询 CDP HTTP 页面列表（便宜）：URL/标题变了就记一条
    this.humanPoll = setInterval(() => {
      void this.pollPageState()
    }, 3000)
  }

  private stopHumanObserver(): void {
    if (this.humanPoll) {
      clearInterval(this.humanPoll)
      this.humanPoll = null
    }
  }

  private async pollPageState(): Promise<void> {
    const sb = sandboxes.get(this.state.sandboxID)
    if (!sb) return
    try {
      const listUrl = sb.cdpHttpUrl.replace("/json/version", "/json/list")
      const res = await fetch(listUrl, { signal: AbortSignal.timeout(5000) })
      const targets = (await res.json()) as Array<{ type?: string; url?: string; title?: string }>
      const page = targets.find((t) => t.type === "page")
      const sig = `${page?.url ?? ""}|${page?.title ?? ""}`
      if (sig !== this.lastSnapshotHash) {
        this.lastSnapshotHash = sig
        if (page?.url) {
          const entry = `${new Date().toLocaleTimeString("zh-CN")} 打开了 ${page.url}${page.title ? `（${page.title}）` : ""}`
          this.humanActions.push(entry)
          publish(this.id, { type: "human_input", summary: entry })
          sandboxes.touch(this.state.sandboxID)
        }
      }
    } catch {
      /* CDP 暂不可达时静默 */
    }
  }

  /** 消费人工操作记录，生成 <human_input> 注入 */
  private consumeHumanNote(): string {
    if (this.humanActions.length === 0) return ""
    const lines = this.humanActions.splice(0, this.humanActions.length)
    return [
      "<human_input>",
      "用户在人工接管期间手动操作了浏览器，页面状态可能已改变：",
      ...lines.map((l) => `- ${l}`),
      "请先用 browser_snapshot 确认当前页面状态再继续。",
      "</human_input>",
    ].join("\n")
  }

  // ---------- 快照（供前端恢复/调试） ----------

  snapshot(): SessionState {
    return { ...this.state, messages: [...this.state.messages] }
  }
}

// ---------- 注册表 ----------

const sessions = new Map<string, ChatSession>()

export function createSession(sandboxID: string, title: string): ChatSession {
  const s = new ChatSession(sandboxID, title)
  sessions.set(s.id, s)
  return s
}

export function getSession(id: string): ChatSession | undefined {
  return sessions.get(id)
}

export function listSessions(): SessionState[] {
  return [...sessions.values()].map((s) => s.snapshot())
}

export function removeSession(id: string): void {
  const s = sessions.get(id)
  if (s) {
    s.stop()
    sessions.delete(id)
  }
}
