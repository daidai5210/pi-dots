// server/api/session/[id]/index.delete.ts — 销毁会话 + 沙箱
import { getSession, removeSession } from "../../../services/agent/session"
import { sandboxes } from "../../../services/sandbox/manager"
import { dropMcpClient } from "../../../services/mcp/client"

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id")!
  const session = getSession(id)
  if (!session) throw createError({ statusCode: 404, message: "会话不存在" })
  const sandboxID = session.state.sandboxID
  removeSession(id)
  await dropMcpClient(sandboxID)
  await sandboxes.destroy(sandboxID)
  return { ok: true }
})
