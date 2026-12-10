// server/services/agent/transport.ts — 网关兼容的 AgentTransport
//
// 该 LLM 网关的上游拒绝历史中的 role:tool / tool_calls 消息（上游为 input/output 对格式）。
// 实测可用组合：tools 声明 + 纯文本历史。因此在每次 LLM 调用前（agentLoop 的 preprocessor）
// 把历史重写为文本形态；模型当前回合仍用原生 function calling 发起工具调用。
import { agentLoop } from "@mariozechner/pi-ai"

type AnyMsg = {
  role: string
  content?: unknown
  toolCallId?: string
  toolName?: string
  timestamp?: number
  [k: string]: unknown
}

/** 把 pi 消息历史重写为网关可接受的纯文本形态（幂等） */
export function rewriteForGateway(messages: AnyMsg[]): AnyMsg[] {
  const out: AnyMsg[] = []
  for (const m of messages) {
    if (m.role === "toolResult") {
      const blocks = (Array.isArray(m.content) ? m.content : []) as Array<{
        type: string
        text?: string
        data?: string
        mimeType?: string
      }>
      const text = blocks
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("\n")
      const images = blocks.filter((c) => c.type === "image")
      const content: unknown[] = [
        { type: "text", text: `<tool_result name="${m.toolName ?? ""}">\n${text}\n</tool_result>` },
        ...images.map((i) => ({ type: "image", data: i.data, mimeType: i.mimeType })),
      ]
      out.push({ role: "user", content, timestamp: m.timestamp })
    } else if (m.role === "assistant") {
      const blocks = (Array.isArray(m.content) ? m.content : []) as Array<{
        type: string
        text?: string
        name?: string
        arguments?: unknown
      }>
      const parts: unknown[] = []
      for (const b of blocks) {
        if (b.type === "text") parts.push({ type: "text", text: b.text ?? "" })
        else if (b.type === "toolCall")
          parts.push({ type: "text", text: `[tool_call ${b.name}(${JSON.stringify(b.arguments ?? {})})]` })
        // thinking 块丢弃：该网关的 reasoning_content 不需要回传
      }
      if (parts.length === 0) continue
      out.push({ role: "assistant", content: parts, timestamp: m.timestamp })
    } else if (m.role === "user") {
      out.push(m)
    }
  }
  return out
}

/**
 * ProviderTransport 的替代品：行为一致，额外在每轮 LLM 调用前重写消息历史。
 */
export class GatewayTransport {
  constructor(private getApiKey: (provider: string) => string | undefined) {}

  async *run(
    messages: AnyMsg[],
    userMessage: AnyMsg,
    config: {
      systemPrompt: string
      tools: unknown[]
      model: { provider: string; [k: string]: unknown }
      reasoning?: string
      getQueuedMessages?: <T>() => Promise<T[]>
    },
    signal?: AbortSignal,
  ): AsyncGenerator<unknown, void, unknown> {
    const apiKey = this.getApiKey(String(config.model.provider))
    if (!apiKey) throw new Error(`No API key found for provider: ${String(config.model.provider)}`)

    const context = {
      systemPrompt: config.systemPrompt,
      messages,
      tools: config.tools,
    }
    const pc = {
      model: config.model,
      reasoning: config.reasoning,
      apiKey,
      getQueuedMessages: config.getQueuedMessages,
      // 核心：每轮调用前把累积历史（含中途 toolResult）重写为文本
      preprocessor: async (msgs: AnyMsg[]) => rewriteForGateway(msgs),
    }
    for await (const ev of agentLoop(userMessage as never, context as never, pc as never, signal)) {
      yield ev
    }
  }
}
