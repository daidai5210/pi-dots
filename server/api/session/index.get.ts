// server/api/session/index.get.ts — 会话列表
import { listSessions } from "../../services/agent/session"

export default defineEventHandler(() => ({ sessions: listSessions() }))
