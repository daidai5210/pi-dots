// server/services/mcp/client.ts — Playwright MCP 客户端（streamable HTTP / JSON-RPC）
//
// 直接用 fetch 实现：沙箱 MCP 的 tools/list 返回的 inputSchema 只有 $schema
// （缺 type: "object"），MCP SDK 的 Zod 严格校验会拒绝，故自实现并在读取后规范化。
export interface McpToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface McpCallResult {
  text: string
  images: string[] // data URLs
  isError: boolean
}

/** 规范化 inputSchema：确保 type=object / properties 存在（OpenAI function 与 AJV 都要求） */
function normalizeSchema(s: Record<string, unknown> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(s ?? {}) }
  // 新版 Playwright MCP 会带 draft 2020-12 的 $schema 声明，pi-ai 内部 AJV
  // （draft-07 实例）无法解析该 $ref → 工具校验抛错、agent 静默中止。剥掉即可。
  delete out.$schema
  if (!out.type) out.type = "object"
  if (!out.properties) out.properties = {}
  return out
}

export class McpBrowserClient {
  private sessionId: string | null = null
  private initialized = false
  private tools: McpToolDef[] = []

  constructor(private mcpUrl: string) {}

  private async rpc(method: string, params: unknown, notify = false): Promise<{ result?: unknown; error?: unknown } | null> {
    const body: Record<string, unknown> = { jsonrpc: "2.0", method, params }
    if (!notify) body.id = Math.floor(Math.random() * 1e9)
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    }
    if (this.sessionId) headers["Mcp-Session-Id"] = this.sessionId

    const res = await fetch(this.mcpUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    })
    const sid = res.headers.get("Mcp-Session-Id")
    if (sid) this.sessionId = sid

    if (notify) return null
    const raw = await res.text()
    if (!res.ok) throw new Error(`MCP HTTP ${res.status}: ${raw.slice(0, 300)}`)

    // 响应可能是 SSE 流或纯 JSON
    let payload = raw.trim()
    if (payload.startsWith("event:") || payload.startsWith("data:")) {
      const line = payload.split("\n").find((l) => l.startsWith("data:"))
      payload = line ? line.slice(5).trim() : ""
    }
    if (!payload) return null
    return JSON.parse(payload) as { result?: unknown; error?: unknown }
  }

  private async ensure(): Promise<void> {
    if (this.initialized) return
    await this.rpc("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "pi-dots", version: "0.1.0" },
    })
    await this.rpc("notifications/initialized", {}, true).catch(() => {})

    const res = await this.rpc("tools/list", {})
    const tools = ((res?.result as { tools?: Array<Record<string, unknown>> })?.tools ?? []) as Array<{
      name: string
      description?: string
      inputSchema?: Record<string, unknown>
    }>
    this.tools = tools.map((t) => ({
      name: t.name,
      description: t.description ?? "",
      inputSchema: normalizeSchema(t.inputSchema),
    }))
    this.initialized = true
  }

  async listTools(): Promise<McpToolDef[]> {
    await this.ensure()
    return this.tools
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult> {
    try {
      await this.ensure()
      const res = await this.rpc("tools/call", { name, arguments: args ?? {} })
      const result = res?.result as
        | { content?: Array<Record<string, unknown>>; isError?: boolean }
        | undefined
      const content = result?.content ?? []
      const textParts: string[] = []
      const images: string[] = []
      for (const block of content) {
        if (block.type === "text") textParts.push(String(block.text ?? ""))
        else if (block.type === "image") {
          const mime = String(block.mimeType ?? "image/png")
          images.push(`data:${mime};base64,${String(block.data ?? "")}`)
        }
      }
      return {
        text: textParts.join("\n").slice(0, 20_000),
        images,
        isError: Boolean(result?.isError),
      }
    } catch (e) {
      return { text: `MCP 调用失败: ${e instanceof Error ? e.message : String(e)}`, images: [], isError: true }
    }
  }

  async close(): Promise<void> {
    this.initialized = false
    this.sessionId = null
    this.tools = []
  }
}

const pool = new Map<string, McpBrowserClient>()

export function getMcpClient(sandboxID: string, mcpUrl: string): McpBrowserClient {
  let c = pool.get(sandboxID)
  if (!c) {
    c = new McpBrowserClient(mcpUrl)
    pool.set(sandboxID, c)
  }
  return c
}

export async function dropMcpClient(sandboxID: string): Promise<void> {
  const c = pool.get(sandboxID)
  if (c) {
    pool.delete(sandboxID)
    await c.close()
  }
}
