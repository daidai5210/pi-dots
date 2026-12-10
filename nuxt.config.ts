export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  devtools: { enabled: true },
  typescript: { strict: true },

  runtimeConfig: {
    // server-only secrets; can be overridden by env (NUXT_*)
    kboxApiBase: "https://mgr.cn-beijing-6.kbox.ksyun.com",
    kboxApiKey: "",
    kboxTemplateId: "",
    kboxAccessKey: "",
    kboxTimeout: "3600",
    llmProvider: "anthropic",
    llmApiKey: "",
    llmModel: "claude-sonnet-4-5",
    llmBaseUrl: "",
  },

  nitro: {
    experimental: { websocket: true },
  },
})
