// server/api/health.get.ts
import { getSettings, isConfigured } from "../services/config"

export default defineEventHandler(() => {
  const s = getSettings()
  return {
    ok: true,
    configured: isConfigured(s),
    llmProvider: s.llm.provider,
    llmModel: s.llm.model,
  }
})
