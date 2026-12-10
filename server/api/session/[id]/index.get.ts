// server/api/session/[id]/index.get.ts — 会话详情
import { getSession } from "../../../services/agent/session"
import { sandboxes, toPublic } from "../../../services/sandbox/manager"

export default defineEventHandler((event) => {
  const id = getRouterParam(event, "id")!
  const session = getSession(id)
  if (!session) throw createError({ statusCode: 404, message: "会话不存在" })
  const sb = sandboxes.get(session.state.sandboxID)
  return { session: session.snapshot(), sandbox: sb ? toPublic(sb) : null }
})
