// server/api/sandbox.post.ts — 创建沙箱并绑定会话
import { sandboxes } from "../services/sandbox/manager"
import { createSession } from "../services/agent/session"
import { getSettings, isConfigured } from "../services/config"

export default defineEventHandler(async (event) => {
  const s = getSettings()
  const cfg = isConfigured(s)
  if (!cfg.ok) {
    throw createError({ statusCode: 400, message: `配置不完整: ${cfg.missing.join(", ")}` })
  }

  const body = await readBody<{ title?: string }>(event).catch(() => ({}) as { title?: string })
  const handle = await sandboxes.create("pending")
  const session = createSession(handle.sandboxID, body.title || `会话 ${new Date().toLocaleString("zh-CN")}`)
  handle.sessionId = session.id

  return {
    session: session.snapshot(),
    sandbox: {
      sandboxID: handle.sandboxID,
      state: handle.state,
      novncUrl: handle.novncUrl,
      endAt: handle.endAt,
    },
  }
})
