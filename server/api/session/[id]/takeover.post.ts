// server/api/session/[id]/takeover.post.ts — 人工接管 / 交还
import { getSession } from "../../../services/agent/session"
import type { TakeoverMode } from "../../../../shared/types"

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!
  const session = getSession(id)
  if (!session) throw createError({ statusCode: 404, message: "会话不存在" })

  const body = await readBody<{ mode: TakeoverMode }>(event)
  if (body?.mode !== "human" && body?.mode !== "shared") {
    throw createError({ statusCode: 400, message: "mode 须为 human | shared" })
  }
  session.setMode(body.mode)
  return { session: session.snapshot() }
})
