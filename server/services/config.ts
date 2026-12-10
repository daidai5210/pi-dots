// server/services/config.ts — 运行时设置（env 优先，data/settings.json 兜底）
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs"
import { join } from "node:path"
import type { AppSettings } from "../../shared/types"

const DATA_DIR = join(process.cwd(), "data")
const SETTINGS_FILE = join(DATA_DIR, "settings.json")

export const DEFAULT_SETTINGS: AppSettings = {
  llm: {
    provider: "anthropic",
    baseUrl: "",
    apiKey: "",
    model: "claude-opus-5-5",
    maxTokens: 32000,
  },
  kbox: {
    apiBase: "https://mgr.cn-beijing-6.kbox.ksyun.com",
    apiKey: "",
    templateId: "",
    accessKey: "",
    timeoutSec: 3600,
  },
  agent: {
    maxTurns: 40,
    systemPromptExtra: "",
  },
}

function loadFile(): Partial<AppSettings> | null {
  try {
    if (!existsSync(SETTINGS_FILE)) return null
    return JSON.parse(readFileSync(SETTINGS_FILE, "utf-8"))
  } catch {
    return null
  }
}

function envOverrides(): Partial<AppSettings> {
  const e = process.env
  const out: Partial<AppSettings> = {}
  if (e.LLM_PROVIDER || e.LLM_API_KEY || e.LLM_MODEL || e.LLM_BASE_URL) {
    out.llm = {
      provider: (e.LLM_PROVIDER as AppSettings["llm"]["provider"]) || "anthropic",
      baseUrl: e.LLM_BASE_URL || "",
      apiKey: e.LLM_API_KEY || "",
      model: e.LLM_MODEL || "claude-opus-5-5",
      maxTokens: e.LLM_MAX_TOKENS ? Number(e.LLM_MAX_TOKENS) : 32000,
    }
  }
  if (e.KBOX_API_KEY || e.KBOX_TEMPLATE_ID || e.KBOX_ACCESS_KEY) {
    out.kbox = {
      apiBase: e.KBOX_API_BASE || DEFAULT_SETTINGS.kbox.apiBase,
      apiKey: e.KBOX_API_KEY || "",
      templateId: e.KBOX_TEMPLATE_ID || "",
      accessKey: e.KBOX_ACCESS_KEY || "",
      timeoutSec: e.KBOX_TIMEOUT_SEC ? Number(e.KBOX_TIMEOUT_SEC) : 3600,
    }
  }
  return out
}

function deepMerge<T>(base: T, patch: Partial<T>): T {
  const out = { ...base }
  for (const k of Object.keys(patch) as (keyof T)[]) {
    const v = patch[k]
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = deepMerge(base[k] as object, v as object) as T[keyof T]
    } else if (v !== undefined) {
      out[k] = v as T[keyof T]
    }
  }
  return out
}

let cached: AppSettings | null = null

/** key 脱敏：只显示前后 4 位 */
function mask(s: string): string {
  return !s ? "" : s.length <= 8 ? "****" : `${s.slice(0, 4)}…${s.slice(-4)}`
}

export function getSettings(): AppSettings {
  if (cached) return cached
  cached = deepMerge(deepMerge(DEFAULT_SETTINGS, loadFile() ?? {}), envOverrides())
  return cached
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const current = getSettings()
  // 脱敏值保护：前端表单回显的是 mask 后的 key，原样保存会覆盖真值。
  // 规则：传入的 key 若与当前 key 的脱敏形式一致（或含省略号），视为"未修改"。
  const isMaskedValue = (incoming: string | undefined, original: string) => {
    if (!incoming || !original) return false
    return incoming === mask(original) || incoming.includes("…")
  }
  const merged: Partial<AppSettings> = { ...patch }
  if (patch.llm && isMaskedValue(patch.llm.apiKey, current.llm.apiKey)) {
    merged.llm = { ...patch.llm, apiKey: current.llm.apiKey }
  }
  if (patch.kbox && isMaskedValue(patch.kbox.apiKey, current.kbox.apiKey)) {
    merged.kbox = { ...patch.kbox, apiKey: current.kbox.apiKey }
  }
  const next = deepMerge(current, merged)
  cached = next
  mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2))
  return next
}

/** 脱敏副本：apiKey 只显示前后 4 位 */
export function masked(settings: AppSettings): AppSettings {
  return {
    ...settings,
    llm: { ...settings.llm, apiKey: mask(settings.llm.apiKey) },
    kbox: { ...settings.kbox, apiKey: mask(settings.kbox.apiKey) },
  }
}

/** 判断设置是否完整可用 */
export function isConfigured(settings: AppSettings): { ok: boolean; missing: string[] } {
  const missing: string[] = []
  if (!settings.llm.apiKey) missing.push("llm.apiKey")
  if (!settings.llm.model) missing.push("llm.model")
  if (!settings.kbox.apiKey) missing.push("kbox.apiKey")
  if (!settings.kbox.templateId) missing.push("kbox.templateId")
  if (!settings.kbox.accessKey) missing.push("kbox.accessKey")
  return { ok: missing.length === 0, missing }
}
