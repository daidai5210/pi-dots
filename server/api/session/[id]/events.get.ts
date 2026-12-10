// server/api/session/[id]/events.get.ts — SSE 事件订阅（页面重载后可重连）
import { getSession } from "../../../services/agent/session"
import { getChannel } from "../../../services/events"
import type { StreamEvent } from "../../../../shared/types"

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!
  if (!getSession(id)) throw createError({ statusCode: 404, message: "会话不存在" })

  const stream = createEventStream(event)
  const ch = getChannel(id)
  const unsub = ch.subscribe((e: StreamEvent) => {
    void stream.push(JSON.stringify(e)).catch(() => {})
  })

  stream.onClosed(() => unsub())
  return stream.send()
})
