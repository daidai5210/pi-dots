// server/api/settings.get.ts / settings.put.ts
import { getSettings, updateSettings, masked, isConfigured } from "../services/config"
import type { AppSettings } from "../../shared/types"

export default defineEventHandler((event) => {
  if (event.method === "PUT" || event.method === "POST") {
    return readBody(event).then((patch: Partial<AppSettings>) => {
      const next = updateSettings(patch)
      return { ok: true, settings: masked(next), configured: isConfigured(next) }
    })
  }
  const s = getSettings()
  return { settings: masked(s), configured: isConfigured(s) }
})
