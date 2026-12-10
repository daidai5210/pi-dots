// server/api/session/[id]/chat.post.ts — 对话回合（SSE 流式）
import { getSession } from "../../../services/agent/session"
import { getChannel } from "../../../services/events"
import type { StreamEvent } from "../../../../shared/types"

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!
  const session = getSession(id)
  if (!session) throw createError({ statusCode: 404, message: "会话不存在" })

  const body = await readBody<{ message: string }>(event)
  if (!body?.message?.trim()) throw createError({ statusCode: 400, message: "message 不能为空" })

  const stream = createEventStream(event)
  const ch = getChannel(id)

  // 订阅事件 → SSE
  const unsub = ch.subscribe((e: StreamEvent) => {
    void stream.push(JSON.stringify(e)).catch(() => {})
    if (e.type === "agent_end") {
      void stream.close().catch(() => {})
    }
  })

  // 并发启动回合（事件流独立推送）
  void session.send(body.message.trim()).catch((err) => {
    void stream.push(JSON.stringify({ type: "error", message: String(err) } satisfies StreamEvent)).catch(() => {})
    void stream.close().catch(() => {})
  })

  stream.onClosed(() => {
    unsub()
  })

  return stream.send()
})
