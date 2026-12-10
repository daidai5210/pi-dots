// server/api/session/[id]/stop.post.ts — 中止当前回合
import { getSession } from "../../../services/agent/session"

export default defineEventHandler((event) => {
  const id = getRouterParam(event, "id")!
  const session = getSession(id)
  if (!session) throw createError({ statusCode: 404, message: "会话不存在" })
  session.stop()
  return { ok: true }
})
