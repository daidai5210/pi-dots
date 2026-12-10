// server/services/agent/tools.ts — MCP 工具 → pi AgentTool 桥接
//
// pi-ai 的 AgentTool 形状（嵌套 0.9.x）：
//   { name, description, parameters: JSON-Schema, label,
//     execute(toolCallId, params, signal) => Promise<{ content: (Text|Image)[], details }> }
// MCP 的 inputSchema 本身就是 JSON Schema，可直接作为 parameters（AJV 校验兼容）。
import type { McpBrowserClient, McpCallResult } from "../mcp/client"

/** 结构化兼容类型（避免跨 pi-ai 版本的类型冲突，边界处收敛为 any） */
export interface AgentToolLike {
  name: string
  description: string
  parameters: unknown
  label: string
  execute: (
    toolCallId: string,
    params: Record<string, unknown>,
    signal?: AbortSignal,
  ) => Promise<{ content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>; details: unknown }>
}

export function mcpResultToContent(res: McpCallResult) {
  const content: Array<{ type: string; text?: string; data?: string; mimeType?: string }> = []
  if (res.text) content.push({ type: "text", text: res.text })
  for (const u of res.images) {
    const m = u.match(/^data:([^;]+);base64,(.*)$/s)
    if (m) content.push({ type: "image", mimeType: m[1], data: m[2] })
  }
  return content
}

/**
 * 把 MCP 的全部 browser_* 工具桥接为 pi AgentTool。
 * 每个工具的 execute 直接转发到沙箱 MCP。
 */
export async function buildAgentTools(mcp: McpBrowserClient): Promise<AgentToolLike[]> {
  const defs = await mcp.listTools()
  return defs.map((t) => ({
    name: t.name,
    label: t.name.replace(/^browser_/, ""),
    description: t.description,
    parameters: t.inputSchema as never,
    execute: async (_toolCallId: string, params: Record<string, unknown>) => {
      const res = await mcp.callTool(t.name, params ?? {})
      return { content: mcpResultToContent(res), details: { isError: res.isError } }
    },
  }))
}
