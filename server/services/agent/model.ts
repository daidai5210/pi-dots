// server/services/agent/model.ts — 从设置构造 pi-ai Model（支持自定义 OpenAI 兼容端点）
import type { AppSettings } from "../../../shared/types"

/** pi-ai Model 的最小形状（嵌套 pi-ai 0.9.x） */
export interface PiModel {
  id: string
  name: string
  api: "openai-completions" | "openai-responses" | "anthropic-messages" | "google-generative-ai"
  provider: string
  baseUrl: string
  reasoning: boolean
  input: ("text" | "image")[]
  cost: { input: number; output: number; cacheRead: number; cacheWrite: number }
  contextWindow: number
  maxTokens: number
  headers?: Record<string, string>
}

const API_BY_PROVIDER: Record<AppSettings["llm"]["provider"], PiModel["api"]> = {
  anthropic: "anthropic-messages",
  google: "google-generative-ai",
  openai: "openai-completions",
  "openai-compatible": "openai-completions",
}

const DEFAULT_BASE: Record<AppSettings["llm"]["provider"], string> = {
  anthropic: "https://api.anthropic.com/v1",
  google: "https://generativelanguage.googleapis.com/v1beta",
  openai: "https://api.openai.com/v1",
  "openai-compatible": "",
}

/**
 * 构造 Model。
 * sessionId 会进入 x-session-id / x-opencode-session 头（网关路由要求）。
 */
export function buildModel(s: AppSettings, sessionId: string): PiModel {
  const { provider, model, baseUrl, apiKey } = s.llm
  const resolvedBase = (baseUrl || DEFAULT_BASE[provider]).replace(/\/$/, "")

  // OpenAI 兼容网关路径形如 <base>/v1；pi-ai 直接以 model.baseUrl 作为 OpenAI client baseURL
  const api = API_BY_PROVIDER[provider]
  const headers: Record<string, string> = {}
  if (api === "openai-completions") {
    headers["x-session-id"] = sessionId
    headers["x-opencode-session"] = sessionId
  }

  return {
    id: model,
    name: model,
    api,
    provider: api === "anthropic-messages" ? "anthropic" : api === "google-generative-ai" ? "google" : "openai",
    baseUrl: resolvedBase,
    // 关闭 provider 的 reasoning 特殊路径（developer 角色/reasoning_effort），
    // 网关模型自带 reasoning_content，pi-ai 仍会将其捕获为 thinking 块
    reasoning: false,
    input: ["text", "image"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 200_000,
    maxTokens: s.llm.maxTokens,
    headers,
  }
}

/** ProviderTransport 的 getApiKey 回调 */
export function apiKeyGetter(s: AppSettings) {
  return (_provider: string) => s.llm.apiKey
}
